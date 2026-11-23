import { BLUE_HALF, CHROMATIC, CHROMATIC_COLORS, type ChromaticColor, ChromaticColors } from '#data/chromatic.js';
import { CurrenciesTypes } from '#data/currencies.js';
import { RealmTypes } from '#data/realms.js';
import { chromaticManager } from '#helpers/managers/ChromaticManager.svelte.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import type { RunState } from './snapshots.js';

/** Photon realm geometry, mirrored from PhotonRealm.svelte: circles spawn on a timer, live a while, and cap out on screen. */
const PHOTON_BASE_LIFETIME_MS = 5000;
const PHOTON_MAX_CIRCLES = 100;
const PHOTON_MAX_VALUE = 10;
const PHOTON_MIN_VALUE = 1;
const PHOTON_AVERAGE_VALUE = (PHOTON_MIN_VALUE + PHOTON_MAX_VALUE) / 2;

interface PhotonRealmEffects {
	excitedLifetimeMultiplier: number;
	excitedValue: number;
	lifetimeMs: number;
	normalValue: number;
}

/** The Photon realm as the bot plays it: expected counts of circles and colored photons on screen, collected by the bot's clicks. */
export class PhotonRealmSim {
	/** HP of the colored photons on screen per color, as expected amounts like the circle pools. */
	private readonly chromaticHp: Record<ChromaticColor, number> = { blue: 0, green: 0, red: 0 };
	private effects: PhotonRealmEffects | null = null;
	private effectsSources: unknown = null;
	private effectsStability = 0;
	/** Uncollected circles on screen, as expected counts: the realm is a spawn-and-expire queue, not one payout per click. */
	private poolExcited = 0;
	private poolNormal = 0;

	/**
	 * The realm pays per circle collected, not per click: circles spawn on `photonSpawnInterval`, expire after their
	 * lifetime, and cap at 100 on screen. Clicking faster than circles spawn earns nothing extra.
	 */
	tick(deltaSeconds: number, manualClicks: number, state: RunState) {
		if (!gameManager.realms[RealmTypes.PHOTONS]?.unlocked) return;

		const effects = this.realmEffects();
		const spawns = (deltaSeconds * 1000) / Math.max(1, gameManager.photonSpawnInterval);
		const excitedChance = gameManager.excitedPhotonChance;

		/** Circles die of old age: with spawn times spread evenly, the share reaching the cutoff over a tick is delta/lifetime. */
		const normalLifetime = Math.max(1, effects.lifetimeMs) / 1000;
		const excitedLifetime = normalLifetime * effects.excitedLifetimeMultiplier;
		const expiredNormal = this.poolNormal * Math.min(1, deltaSeconds / normalLifetime);
		const expiredExcited = this.poolExcited * Math.min(1, deltaSeconds / excitedLifetime);
		this.poolNormal -= expiredNormal;
		this.poolExcited -= expiredExcited;
		state.photonsExpired += expiredNormal + expiredExcited;
		this.poolNormal += spawns * (1 - excitedChance);
		this.poolExcited += spawns * excitedChance;

		const onScreen = this.poolNormal + this.poolExcited;
		if (onScreen > PHOTON_MAX_CIRCLES) {
			const scale = PHOTON_MAX_CIRCLES / onScreen;
			this.poolNormal *= scale;
			this.poolExcited *= scale;
			state.photonsExpired += onScreen - PHOTON_MAX_CIRCLES;
		}

		/** The auto-clicker picks uniformly among circles it may target, so excited ones stay put until it is upgraded. */
		const autoTargetsExcited = (gameManager.photonUpgrades['excited_auto_click'] ?? 0) > 0;
		const collected = { excited: 0, normal: 0 };
		const collect = (clicks: number, includeExcited: boolean) => {
			const reachable = this.poolNormal + (includeExcited ? this.poolExcited : 0);
			if (clicks <= 0 || reachable <= 0) return;
			const taken = Math.min(clicks, reachable);
			const normal = (taken * this.poolNormal) / reachable;
			this.poolNormal -= normal;
			this.poolExcited -= taken - normal;
			collected.normal += normal;
			collected.excited += taken - normal;
		};
		const { autoLeft, manualLeft } = this.simulateChromatic(deltaSeconds, (gameManager.photonAutoClicksPer5Seconds / 5) * deltaSeconds, manualClicks);
		collect(autoLeft, autoTargetsExcited);
		collect(manualLeft, true);

		if (collected.normal > 0) {
			const boost = gameManager.getCurrencyBoostMultiplier(CurrenciesTypes.PHOTONS);
			currenciesManager.add(CurrenciesTypes.PHOTONS, collected.normal * effects.normalValue * boost);
		}
		if (collected.excited > 0) {
			const boost = gameManager.getCurrencyBoostMultiplier(CurrenciesTypes.EXCITED_PHOTONS);
			currenciesManager.add(CurrenciesTypes.EXCITED_PHOTONS, collected.excited * effects.excitedValue * boost);
		}
	}

	/**
	 * Colored photons are a pool of HP per color that spawns and expires like the circles, a Blue photon counting its two halves.
	 * The auto-clicker gives them half its clicks and the player taps them first, they pay far more than circles.
	 * Prism Excitation and Resonance are left out, they only trigger off Excited Photons. Returns the clicks left for circles.
	 */
	private simulateChromatic(deltaSeconds: number, autoClicks: number, manualClicks: number) {
		if (gameManager.totalIonizesAllTime === 0) return { autoLeft: autoClicks, manualLeft: manualClicks };

		const spawns = (deltaSeconds * 1000) / chromaticManager.spawnInterval / CHROMATIC_COLORS.length;
		const autoPerColor = autoClicks / 2 / CHROMATIC_COLORS.length;
		const kills = { ...chromaticManager.kills };
		let manualLeft = manualClicks;
		CHROMATIC_COLORS.forEach((color, index) => {
			const blue = color === ChromaticColors.BLUE;
			const hp = chromaticManager.maxHp(color) * (blue ? 1 + 2 * BLUE_HALF.hp : 1);
			const lifetime = CHROMATIC[color].lifetime + (blue ? BLUE_HALF.lifetime : 0) + chromaticManager.lifetimeBonus;
			const aged = this.chromaticHp[color] * (1 - Math.min(1, (deltaSeconds * 1000) / lifetime));
			const pool = Math.min(aged + spawns * hp, (chromaticManager.maxOnScreen / CHROMATIC_COLORS.length) * hp);

			const autoDamage = autoPerColor * chromaticManager.tapDamage(color, true, gameManager);
			const tap = chromaticManager.tapDamage(color, false, gameManager);
			const manualUsed = Math.min(manualLeft / (CHROMATIC_COLORS.length - index), Math.max(0, pool - autoDamage) / tap);
			manualLeft -= manualUsed;
			const damage = Math.min(pool, autoDamage + manualUsed * tap);
			this.chromaticHp[color] = pool - damage;

			const breaks = damage / hp;
			currenciesManager.add(CHROMATIC[color].currency, breaks * chromaticManager.lightFor(color, blue ? 2 * BLUE_HALF.drop : CHROMATIC[color].drop, gameManager));
			kills[color] += breaks;
			gameManager.countChromaticBreak(color, breaks);
		});
		chromaticManager.kills = kills;
		return { autoLeft: autoClicks / 2, manualLeft };
	}

	/**
	 * Everything a circle is worth and how long it lives, memoized on the effect table identity, which only changes on a
	 * purchase, plus the stability field that the two stability upgrades read live.
	 */
	private realmEffects(): PhotonRealmEffects {
		const sources = gameManager.effects;
		const stability = gameManager.stabilityMultiplier;
		if (this.effects && this.effectsSources === sources && this.effectsStability === stability) return this.effects;

		const photonValueBonus = gameManager.photonValueBonus;
		this.effects = {
			excitedLifetimeMultiplier: sources.value('excited_photon_duration', 1, gameManager),
			excitedValue:
				(1 + gameManager.excitedPhotonDoubleChance + (PHOTON_MAX_VALUE + photonValueBonus) * gameManager.excitedPhotonFromMaxBonus) *
				sources.value('excited_photon_stability', 1, gameManager),
			lifetimeMs: PHOTON_BASE_LIFETIME_MS + sources.value('photon_duration', 0, gameManager),
			normalValue:
				(PHOTON_AVERAGE_VALUE + photonValueBonus) *
				(1 + gameManager.photonDoubleChance) *
				sources.value('photon_stability', 1, gameManager),
		};
		this.effectsSources = sources;
		this.effectsStability = stability;
		return this.effects;
	}
}
