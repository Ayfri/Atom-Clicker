import { ACHIEVEMENTS } from '#data/achievements.js';
import { BLUE_HALF, CHROMATIC, CHROMATIC_COLORS, CHROMATIC_UPGRADES, type ChromaticColor, ChromaticColors, getChromaticUpgradeCost, WHITE_RECIPE } from '#data/chromatic.js';
import { studyCost } from '#data/cosmos.js';
import { CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
import { bestTuning, decayCost, ELEMENTS } from '#data/elements.js';
import { FeatureTypes } from '#data/features.js';
import { GENERATOR_TYPES, type GeneratorType } from '#data/generators.js';
import { POWER_UPS } from '#data/powerUp.js';
import { QUARK_ACHIEVEMENT_REWARD } from '#data/quarks.js';
import { RealmTypes } from '#data/realms.js';
import { DECAY_EVENTS_PER_SECOND, DECAY_SITES, MAX_UNREAD, siteStudyCost, type SiteId } from '#data/sites.js';
import { chromaticManager } from '#helpers/managers/ChromaticManager.svelte.js';
import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
import { createRandom } from '#helpers/random.js';
import { OVERDRIVE_COST, OVERDRIVE_PERIOD_MS } from '#lib/constants.js';
import { connectDeriveds } from './connectDeriveds.svelte.js';
import { CosmosTracker } from './cosmos.js';
import { GalaxyBot } from './galaxy.js';
import { MilestoneTracker } from './milestones.js';
import { PurchasePlanner } from './purchases.js';
import { QuestTracker } from './quests.js';
import { DEFAULT_SEED } from './random.js';
import { createSnapshotData, type RunState } from './snapshots.js';
import {
	DETAILED_ACTION_TYPES,
	HOUR_MS,
	PRESTIGE_LAYERS,
	type BenchmarkConfig,
	type IdleGap,
	type MilestoneHit,
	type PrestigeEvent,
	type SimulationAction,
	type SimulationActionType,
	type SimulationProgress,
	type SimulationResult,
	type SimulationSnapshot,
	type SpikeEvent,
} from './types.js';
import { flushSync } from 'svelte';

const BOOST_PRIORITY: CurrencyName[] = [CurrenciesTypes.ATOMS, CurrenciesTypes.PROTONS, CurrenciesTypes.ELECTRONS, CurrenciesTypes.PHOTONS, CurrenciesTypes.STARLIGHT];
const IDLE_GAP_MIN_MS = 60_000;
const PROGRESS_CHECK_TICKS = 500;
const PROGRESS_INTERVAL_MS = 100;

/** Photon realm geometry, mirrored from PhotonRealm.svelte: circles spawn on a timer, live a while, and cap out on screen. */
const PHOTON_BASE_LIFETIME_MS = 5000;
const PHOTON_MAX_CIRCLES = 100;
const PHOTON_MAX_VALUE = 10;
const PHOTON_MIN_VALUE = 1;
const PHOTON_AVERAGE_VALUE = (PHOTON_MIN_VALUE + PHOTON_MAX_VALUE) / 2;

/** Prestige budgets are a pacing limit per play session, not a lifetime cap. */
const PRESTIGE_WINDOW_MS = HOUR_MS;
/** A reset gain that grew less than PLATEAU_GROWTH over PLATEAU_MS has stalled, a player takes it rather than wait for the ratio target. */
const PLATEAU_GROWTH = 1.1;
const PLATEAU_MS = HOUR_MS;

const SPIKE_WINDOW_MS = 60_000;
const SPIKE_MIN_HISTORY = 5;
const SPIKE_MULTIPLIER = 4;
const SPIKE_MIN_RATE = 50;
/** Active time a discovery takes in the Cosmos: flying to the eyepiece, finding the signal, holding it and the discovery card. */
const COSMOS_OBSERVE_MS = 45_000;

interface PhotonRealmEffects {
	excitedLifetimeMultiplier: number;
	excitedValue: number;
	lifetimeMs: number;
	normalValue: number;
}

/**
 * Drives the real game managers with a bot on a simulated clock. Single-use: build one engine per run.
 * The loop never yields, a worker host stops it by terminating the worker.
 */
export class SimulationEngine {
	private activeMs = 0;
	private autoBuyNext: Partial<Record<GeneratorType, number>> = {};
	private autoClickCarry = 0;
	private autoUpgradeInterval = 0;
	private autoUpgradeNext = 0;
	private readonly config: BenchmarkConfig;
	private readonly cosmos = new CosmosTracker();
	private readonly galaxy = new GalaxyBot();
	/** Last time each reset gain grew past PLATEAU_GROWTH, and the gain it grew to. */
	private readonly gainPlateaus = { electronize: { gain: 0, since: 0 }, protonise: { gain: 0, since: 0 } };
	private readonly idleGaps: IdleGap[] = [];
	private idleMs = 0;
	private idleStart = 0;
	private lastElectronizeGain = 0;
	private lastProtoniseGain = 0;
	private readonly lastResetAt: Record<PrestigeEvent['type'], number> = { electronize: 0, ionize: 0, protonise: 0 };
	private lastWasActive = false;
	private manualClickCarry = 0;
	private readonly milestones: MilestoneHit[] = [];
	private readonly milestoneTracker = new MilestoneTracker();
	private nextPowerUpTime = 0;
	/** Active time spent on the current Cosmos signal, reset when it is discovered. */
	private observedMs = 0;
	private pendingAchievements = Object.entries(ACHIEVEMENTS);
	private photonEffects: PhotonRealmEffects | null = null;
	private photonEffectsSources: unknown = null;
	private photonEffectsStability = 0;
	/** Uncollected circles on screen, as expected counts: the realm is a spawn-and-expire queue, not one payout per click. */
	private photonPoolExcited = 0;
	private photonPoolNormal = 0;
	/** HP of the colored photons on screen per color, as expected amounts like the circle pools. */
	private readonly chromaticHp: Record<ChromaticColor, number> = { blue: 0, green: 0, red: 0 };
	private readonly planner = new PurchasePlanner();
	private powerUpCounter = 0;
	private readonly prestiges: PrestigeEvent[] = [];
	private prestigesThisActiveWindow = 0;
	private prestigeWindowStart = 0;
	private readonly quests: QuestTracker;
	private readonly random: () => number;
	private readonly snapshots: SimulationSnapshot[] = [];
	private readonly spikeRateHistory: number[] = [];
	private readonly spikes: SpikeEvent[] = [];
	private spikeWindowActions: SimulationAction[] = [];
	private spikeWindowAps = 0;
	private spikeWindowStart = 0;
	private readonly state: RunState;

	constructor(config: BenchmarkConfig) {
		this.config = config;
		this.quests = new QuestTracker(config.botBehavior.questBehavior);
		this.random = createRandom(config.seed ?? DEFAULT_SEED);
		this.state = {
			actionCounts: {},
			actions: [],
			everPurchasedGenerators: new Set(),
			peakAtomsPerSecond: 0,
			photonsExpired: 0,
			quarksFromAchievements: 0,
			quests: this.quests,
		};
	}

	/** Mutates the global game managers for the duration of the run, then restores the state they started with. */
	run(onProgress?: (progress: SimulationProgress) => void): SimulationResult {
		const started = performance.now();
		const disconnect = connectDeriveds([gameManager, currenciesManager, radiationManager, chromaticManager, cosmosManager, periodicManager, galaxyManager]);
		const savedState = JSON.stringify(gameManager.getCurrentState());
		gameManager.resetAll();
		currenciesManager.hardReset();
		/** Every wall-clock read inside the game follows the simulated clock, or the stability field and power-ups would depend on host speed. */
		gameManager.clock = () => gameManager.inGameTime;
		gameManager.lastInteractionTime = 0;
		gameManager.startDate = 0;
		radiationManager.random = this.random;

		/** An engaged player switches every automation on, each one stays inert until an upgrade grants its effect. */
		gameManager.settings.automation = { autoClick: true, autoClickPhotons: true, generators: [...GENERATOR_TYPES], upgrades: true };
		this.nextPowerUpTime = this.rollPowerUpInterval();
		this.spikeWindowAps = gameManager.atomsPerSecond;

		const { snapshotInterval, targetHours, tickRate } = this.config;
		const totalTicks = Math.floor((targetHours * HOUR_MS) / tickRate);
		const snapshotTicks = Math.floor((snapshotInterval * 1000) / tickRate);
		const achievementTicks = Math.max(1, Math.round(1000 / tickRate));
		const flushTicks = Math.max(1, Math.floor(HOUR_MS / tickRate));
		let lastProgress = started;
		let lastProgressTick = 0;
		const sent = { milestones: 0, snapshots: 0, spikes: 0 };
		this.takeSnapshot();

		try {
			for (let tick = 0; tick < totalTicks; tick++) {
				this.tick(tick % achievementTicks === 0);
				if ((tick + 1) % snapshotTicks === 0 && tick + 1 < totalTicks) this.takeSnapshot();
				/**
				 * Every state write queues the effect of `connectDeriveds` again, and this loop never yields to the microtask that empties
				 * Svelte's queue: unflushed it grows by ~15M entries per simulated day (8.8 GB at 400 h). Once per simulated hour, because a
				 * flush per simulated minute keeps ~25 MB of heap per simulated day instead of ~4 MB.
				 */
				if ((tick + 1) % flushTicks === 0) flushSync();
				if (!onProgress || tick % PROGRESS_CHECK_TICKS !== 0) continue;

				const now = performance.now();
				if (now - lastProgress < PROGRESS_INTERVAL_MS) continue;
				const done = tick + 1;
				onProgress({
					currentHour: gameManager.inGameTime / HOUR_MS,
					estimatedTimeLeft: ((now - started) * (totalTicks - done)) / done,
					newMilestones: this.milestones.slice(sent.milestones),
					newSnapshots: this.snapshots.slice(sent.snapshots),
					newSpikes: this.spikes.slice(sent.spikes),
					percent: (done / totalTicks) * 100,
					ticksPerSecond: ((done - lastProgressTick) / (now - lastProgress)) * 1000,
					totalHours: targetHours,
				});
				sent.milestones = this.milestones.length;
				sent.snapshots = this.snapshots.length;
				sent.spikes = this.spikes.length;
				lastProgress = now;
				lastProgressTick = done;
			}

			if (this.quests.hasOpenDay) this.quests.settleDay();
			this.closeIdleGap();
			this.takeSnapshot();
		} finally {
			disconnect();
			gameManager.clock = () => Date.now();
			radiationManager.random = Math.random;
			gameManager.loadSaveData(JSON.parse(savedState));
		}

		return {
			cancelled: false,
			config: this.config,
			durationMs: performance.now() - started,
			insights: { activeMs: this.activeMs, cosmos: this.cosmos.insights, idleGaps: this.idleGaps, prestiges: this.prestiges },
			milestones: this.milestones,
			snapshots: this.snapshots,
			spikes: this.spikes,
		};
	}

	private tick(checkAchievements: boolean) {
		gameManager.tick(this.config.tickRate, true);
		/** Sampled per tick rather than per snapshot, and with the power-up bonus out, so the ratchet is honest. */
		const rawAps = gameManager.atomsPerSecond / (gameManager.bonusMultiplier || 1);
		if (rawAps > this.state.peakAtomsPerSecond) this.state.peakAtomsPerSecond = rawAps;

		const active = this.isActive();
		this.simulateClicks(active);
		this.simulatePhotonRealm(active);
		this.tickPowerUps(active);
		this.tickAutomation();
		this.quests.checkDayRollover();

		/** An always-active run never crosses an inactive edge, so the budget also expires on a simulated-hour timer. */
		if ((active && !this.lastWasActive) || gameManager.inGameTime - this.prestigeWindowStart >= PRESTIGE_WINDOW_MS) {
			this.prestigesThisActiveWindow = 0;
			this.prestigeWindowStart = gameManager.inGameTime;
		}
		this.lastWasActive = active;
		if (active) {
			this.trackIdle(this.executeBotBehavior() > 0);
			this.quests.steerDedicated();
		}
		this.cosmos.tick(this.config.tickRate);

		this.flushSpikeWindowIfNeeded();
		if (checkAchievements) this.checkAchievements();
		this.milestoneTracker.check(this.state, this.milestones);
	}

	/** Waits shorter than a minute are the normal rhythm of an incremental, only longer ones are kept as gaps. */
	private trackIdle(acted: boolean) {
		this.activeMs += this.config.tickRate;
		if (!acted) {
			if (this.idleMs === 0) this.idleStart = gameManager.inGameTime;
			this.idleMs += this.config.tickRate;
			return;
		}
		this.closeIdleGap();
	}

	private closeIdleGap() {
		if (this.idleMs >= IDLE_GAP_MIN_MS) this.idleGaps.push({ activeMs: this.idleMs, end: gameManager.inGameTime, start: this.idleStart });
		this.idleMs = 0;
	}

	/** A layer's run ends at its own reset or a deeper one, a protonise right before an electronize does not shorten it. */
	private logPrestige(type: PrestigeEvent['type'], gain: number, rawAps: number) {
		const now = gameManager.inGameTime;
		const runStart = Math.max(...PRESTIGE_LAYERS.slice(PRESTIGE_LAYERS.indexOf(type)).map(layer => this.lastResetAt[layer]));
		this.prestiges.push({ gain, rawAps, runMs: now - runStart, skills: gameManager.skillUpgrades.length, timestamp: now, type });
		this.lastResetAt[type] = now;
	}

	private record(type: SimulationActionType, details: string, extra?: Pick<SimulationAction, 'apsDelta' | 'isFirstPurchase'>) {
		const action: SimulationAction = { ...extra, details, timestamp: gameManager.inGameTime, type };
		const { actionCounts } = this.state;
		actionCounts[type] = (actionCounts[type] ?? 0) + 1;
		/** Generators and power-ups run into the millions over a multi-day run and nothing reads them back by id. */
		if (DETAILED_ACTION_TYPES.has(type)) this.state.actions.push(action);
		this.spikeWindowActions.push(action);
	}

	private flushSpikeWindowIfNeeded() {
		const now = gameManager.inGameTime;
		const windowMs = now - this.spikeWindowStart;
		if (windowMs < SPIKE_WINDOW_MS) return;

		const ratePerMin = (this.spikeWindowActions.length / windowMs) * 60_000;
		if (this.spikeRateHistory.length >= SPIKE_MIN_HISTORY && ratePerMin >= SPIKE_MIN_RATE) {
			const avgRate = this.spikeRateHistory.slice(-SPIKE_MIN_HISTORY).reduce((a, b) => a + b, 0) / SPIKE_MIN_HISTORY;
			if (avgRate > 0 && ratePerMin > avgRate * SPIKE_MULTIPLIER) {
				this.spikes.push({
					actions: this.spikeWindowActions,
					apsEnd: gameManager.atomsPerSecond,
					apsStart: this.spikeWindowAps,
					avgRatePerMin: avgRate,
					peakRatePerMin: ratePerMin,
					timestamp: this.spikeWindowStart,
				});
			}
		}

		this.spikeRateHistory.push(ratePerMin);
		this.spikeWindowActions = [];
		this.spikeWindowAps = gameManager.atomsPerSecond;
		this.spikeWindowStart = now;
	}

	private checkAchievements() {
		const earned: string[] = [];
		const pending = this.pendingAchievements.filter(([id, achievement]) => {
			if (!achievement.condition(gameManager)) return true;
			earned.push(id);
			this.record('achievement', achievement.name);
			return false;
		});
		if (earned.length === 0) return;

		this.pendingAchievements = pending;
		gameManager.achievements = [...gameManager.achievements, ...earned];
		gameManager.dailyStats.achievementsUnlocked += earned.length;
		this.state.quarksFromAchievements += earned.length * QUARK_ACHIEVEMENT_REWARD;
	}

	/** Returns how many decisions the bot made this tick, the measure of whether the player had anything to do. */
	private executeBotBehavior(): number {
		const { botBehavior, prestigeStrategy } = this.config;
		const { maxActionsPerTick, maxPrestigesPerActiveWindow } = botBehavior;
		let actionsThisTick = 0;
		const canAct = () => maxActionsPerTick == null || actionsThisTick < maxActionsPerTick;
		const canPrestige = () =>
			canAct() && (maxPrestigesPerActiveWindow == null || this.prestigesThisActiveWindow < maxPrestigesPerActiveWindow);

		/** Thresholds are ratios against the previous run's gain: an absolute proton count is meaningless once the curve takes off. */
		const protoniseGain = gameManager.protoniseProtonsGain;
		const rawAps = gameManager.atomsPerSecond / (gameManager.bonusMultiplier || 1);
		const protonisePlateau = this.plateaued('protonise', protoniseGain);
		if (
			canPrestige() &&
			prestigeStrategy.autoProtonise &&
			(protoniseGain >= Math.max(1, this.lastProtoniseGain * prestigeStrategy.protoniseThreshold) ||
				(protonisePlateau && protoniseGain > Math.max(1, this.lastProtoniseGain))) &&
			gameManager.protonise()
		) {
			this.lastProtoniseGain = protoniseGain;
			this.restartPlateaus('protonise');
			this.logPrestige('protonise', protoniseGain, rawAps);
			this.record('protonise', `+${protoniseGain} protons`);
			this.prestigesThisActiveWindow++;
			actionsThisTick++;
		}

		const electronizeGain = gameManager.electronizeElectronsGain;
		const electronizePlateau = this.plateaued('electronize', electronizeGain);
		if (
			canPrestige() &&
			prestigeStrategy.autoElectronize &&
			(electronizeGain >= Math.max(1, this.lastElectronizeGain * prestigeStrategy.electronizeThreshold) ||
				(electronizePlateau && electronizeGain > Math.max(1, this.lastElectronizeGain))) &&
			!this.planner.canSpend(CurrenciesTypes.PROTONS) &&
			gameManager.electronize()
		) {
			this.lastElectronizeGain = electronizeGain;
			/** Electronize wipes protons, a threshold left on the last proton run would block every protonise after it. */
			this.lastProtoniseGain = 0;
			this.restartPlateaus('protonise', 'electronize');
			this.logPrestige('electronize', electronizeGain, rawAps);
			this.record('electronize', `+${electronizeGain} electrons`);
			this.prestigesThisActiveWindow++;
			actionsThisTick++;
		}

		/**
		 * Once the fuel can carry it, the rods come out just far enough to hold the ionization line, then the bot Ionizes. A shield test asks for
		 * a higher line, which the bot holds first because an Ionize empties the core.
		 */
		const line = this.galaxy.reactorTarget();
		const testing = galaxyManager.testing !== undefined;
		if (radiationManager.unlocked && (!radiationManager.ionizeReady || testing) && radiationManager.cpmFor(radiationManager.mass, 1) >= line) {
			radiationManager.setControlRodLevel((line * 1.01) / (radiationManager.mass * 10 * radiationManager.enrichmentBonus));
		}
		const starlightBefore = currenciesManager.getAmount(CurrenciesTypes.STARLIGHT);
		if (canPrestige() && radiationManager.ionizeReady && !this.galaxy.defersIonize() && gameManager.ionize()) {
			this.cosmos.log('ionize', `${currenciesManager.getAmount(CurrenciesTypes.STARLIGHT) - starlightBefore}`);
			this.lastElectronizeGain = 0;
			this.lastProtoniseGain = 0;
			this.restartPlateaus('protonise', 'electronize');
			this.logPrestige('ionize', 0, rawAps);
			this.record('ionize', `#${gameManager.totalIonizesAllTime}`);
			this.prestigesThisActiveWindow++;
			actionsThisTick++;
		}

		if (!botBehavior.autoBuy) return actionsThisTick;

		if (canAct() && botBehavior.autoBuyGenerators) {
			const generator = this.planner.selectGenerator(botBehavior);
			const amount = generator ? gameManager.getMaxAffordableGenerator(generator) : 0;
			if (generator && amount > 0) {
				const isFirstPurchase = !this.state.everPurchasedGenerators.has(generator);
				const apsBefore = gameManager.atomsPerSecond;
				gameManager.purchaseGenerator(generator, amount);
				this.state.everPurchasedGenerators.add(generator);
				this.record('generator', `${generator} x${amount}`, { apsDelta: gameManager.atomsPerSecond - apsBefore, isFirstPurchase });
				actionsThisTick++;
			}
		}
		/** One more generator is overdriven once the bank covers an hour of drain for it on top of the ones already running. */
		if (canAct() && gameManager.features[FeatureTypes.OVERDRIVE]) {
			const running = gameManager.overdriveActive;
			const idle = GENERATOR_TYPES.filter(type => !running.includes(type) && (gameManager.generators[type]?.count ?? 0) > 0);
			const best = idle.sort((a, b) => gameManager.generatorProductions[b] - gameManager.generatorProductions[a])[0];
			const hourlyDrain = (HOUR_MS / OVERDRIVE_PERIOD_MS) * OVERDRIVE_COST;
			if (best && currenciesManager.getAmount(CurrenciesTypes.HIGGS_BOSON) >= hourlyDrain * (running.length + 1) && gameManager.toggleOverdrive(best)) {
				this.record('overdrive', best);
				actionsThisTick++;
			}
		}
		if (botBehavior.autoBuyUpgrades) {
			for (const id of this.planner.affordableUpgrades()) {
				if (!canAct()) break;
				gameManager.purchaseUpgrade(id);
				this.record('upgrade', id);
				actionsThisTick++;
			}
		}
		if (botBehavior.autoBuySkills) {
			for (const id of this.planner.affordableSkills()) {
				if (!canAct()) break;
				gameManager.purchaseSkill(id);
				this.record('skill', id);
				actionsThisTick++;
			}
		}
		if (canAct() && botBehavior.autoBuyPhotonUpgrades) {
			const id = this.planner.affordablePhotonUpgrade();
			if (id) {
				gameManager.purchasePhotonUpgrade(id);
				this.record('photon_upgrade', id);
				actionsThisTick++;
			}
		}
		/** The shipyard counts every action it takes against the tick's budget, the engine's own count only moves once it returns. */
		const canActAfter = (acted: number) => maxActionsPerTick == null || actionsThisTick + acted < maxActionsPerTick;
		for (const detail of this.galaxy.act(this.config.tickRate, canActAfter, this.cosmosReserve())) {
			this.record('galaxy', detail);
			actionsThisTick++;
		}
		const starlightNeeded = this.galaxy.starlightNeeded();
		/** Identifying goes before the Prism upgrades, both spend Light and an element's bonus is permanent. */
		if (canAct() && periodicManager.unlocked) {
			/** With the Prism Tuning, each element is read through its best window. */
			const tuningOf = (z: number) => (periodicManager.tuned && ELEMENTS[z - 1].lines.length ? bestTuning(ELEMENTS[z - 1].lines) : null);
			const z = periodicManager.ready.filter(other => periodicManager.canAfford(other, tuningOf(other))).sort((a, b) => ELEMENTS[a - 1].need - ELEMENTS[b - 1].need)[0];
			if (z) {
				const tuning = tuningOf(z);
				if (tuning !== null) periodicManager.setTuning(tuning);
				if (periodicManager.identify(z)) {
					this.record('periodic', `identify ${ELEMENTS[z - 1].symbol}`);
					actionsThisTick++;
				}
			}
		}
		/**
		 * Every forge stays busy: a source that waits on another one gives its forge back, so the source it waits for can take it.
		 * A full source keeps its forge, the bot reads first in this same pass and moving the forge would only fill another source while Light is short.
		 */
		if (periodicManager.unlocked) {
			for (const id of periodicManager.active) {
				if (!canAct()) break;
				if (periodicManager.statuses[id].kind === 'waiting' && periodicManager.release(id)) {
					this.record('periodic', `release ${id}`);
					actionsThisTick++;
				}
			}
			if (canAct() && periodicManager.buyForge()) {
				this.record('periodic', `forge ${periodicManager.forges}`);
				actionsThisTick++;
			}
			for (let site = this.bestForgeSite(); site && periodicManager.freeForges > 0 && canAct(); site = this.bestForgeSite()) {
				if (!periodicManager.assign(site)) break;
				this.record('periodic', `forge ${site}`);
				actionsThisTick++;
			}
		}
		if (canAct() && gameManager.totalIonizesAllTime > 0) {
			const id = this.cheapestChromaticUpgrade();
			if (id && chromaticManager.purchaseUpgrade(id)) {
				this.record('chromatic_upgrade', id);
				actionsThisTick++;
			}
		}
		if (canAct() && cosmosManager.unlocked) {
			/** A ship parked at another star shows that system instead of the sky: observing, discovering, studying objects, instruments and the Aperture wait for it to leave. */
			const sky = galaxyManager.visiting === null;
			const next = sky && cosmosManager.canObserve ? cosmosManager.nextDiscovery : null;
			const study = this.bestStudy(starlightNeeded);
			const site = this.bestSiteStudy(starlightNeeded);
			const instrument = cosmosManager.nextInstrument;
			if (!next) this.observedMs = 0;
			else if (this.observedMs > 0 || gameManager.startObservation()) this.observedMs += this.config.tickRate;
			if (next && this.observedMs >= COSMOS_OBSERVE_MS && cosmosManager.discover(next.id)) {
				this.observedMs = 0;
				this.cosmos.log('discover', next.id);
				this.record('cosmos', `discover ${next.id}`);
				actionsThisTick++;
			} else if (sky && !next && (cosmosManager.nextDiscovery || (instrument && !cosmosManager.research)) && cosmosManager.purchaseAperture()) {
				this.cosmos.log('aperture', `${cosmosManager.aperture + 1}`);
				this.record('cosmos', `aperture ${cosmosManager.aperture + 1}`);
				actionsThisTick++;
			} else if (sky && !cosmosManager.research && instrument && cosmosManager.purchaseInstrument(instrument.id)) {
				this.cosmos.log('instrument', instrument.id);
				this.record('cosmos', `instrument ${instrument.id}`);
				actionsThisTick++;
			} else if (site && periodicManager.study(site)) {
				this.record('periodic', `study ${site}`);
				actionsThisTick++;
			} else if (sky && study && gameManager.studyCosmosObject(study.id)) {
				this.record('cosmos', `study ${study.id}`);
				actionsThisTick++;
			}
			/**
			 * Body studies run in their own slot next to the Cosmos one and only from the system HUD, so while the ship is parked there. They only
			 * take Starlight when they cost no more than the Cosmos study, which the bot can't buy from there but would buy back home.
				 * The call also tells the shipyard which colony to hop to for a study, like a player who visits a finished colony now and then.
			 */
			const body = canAct() ? this.galaxy.bodyStudy(this.cosmosReserve() + starlightNeeded, study?.cost ?? null) : null;
			if (body && galaxyManager.study(body, gameManager.clock())) {
				this.record('galaxy', `study ${body}`);
				actionsThisTick++;
			}
		}
		for (const currency of BOOST_PRIORITY) {
			if (gameManager.boostPointsAvailable <= 0 || !canAct()) break;
			if (gameManager.addCurrencyBoost(currency)) {
				this.record('currency_boost', currency);
				actionsThisTick++;
			}
		}

		if (!radiationManager.unlocked) return actionsThisTick;
		/** Fuelling the core is realm attention like any other, so it competes for the same per-tick budget. */
		const reserve = gameManager.electronizeElectronsGain > 0 ? gameManager.electronizeElectronsGain * 3 : 50;
		const surplus = currenciesManager.getAmount(CurrenciesTypes.ELECTRONS) - reserve;
		if (canAct() && surplus > 0 && (radiationManager.mass === 0 || radiationManager.timeToEmpty < HOUR_MS)) {
			gameManager.injectFuel(Math.min(Math.floor(surplus * 0.3), 20));
			actionsThisTick++;
		}
		if (canAct() && radiationManager.mass > 0 && radiationManager.controlRodLevel === 0) {
			radiationManager.setControlRodLevel(0.5);
			actionsThisTick++;
		}
		const upgradeId = canAct() ? (this.galaxy.reactorUpgrade() ?? this.planner.affordableRadiationUpgrade()) : null;
		if (upgradeId && radiationManager.purchaseUpgrade(upgradeId)) {
			this.record('radiation_upgrade', upgradeId);
			actionsThisTick++;
		}
		return actionsThisTick;
	}

	/**
	 * Cheapest Prism upgrade the bot can buy, priced in colored Light so a White cost counts the WHITE_RECIPE of each color it eats.
	 * Recombines just enough White Light first when a White upgrade is the one within reach, so the colors are not drained for nothing.
	 */
	private cheapestChromaticUpgrade(): string | null {
		let best: { id: string; missingWhite: number; price: number } | null = null;
		for (const upgrade of Object.values(CHROMATIC_UPGRADES)) {
			const level = chromaticManager.level(upgrade.id);
			if (level >= upgrade.maxLevel || !chromaticManager.isUnlocked(upgrade) || (upgrade.table && !periodicManager.unlocked)) continue;
			const cost = getChromaticUpgradeCost(upgrade, level);
			const white = upgrade.currencies.includes(CurrenciesTypes.WHITE_LIGHT);
			const missingWhite = white ? Math.max(0, cost - currenciesManager.getAmount(CurrenciesTypes.WHITE_LIGHT)) : 0;
			const reachable = white ? chromaticManager.recombinable >= missingWhite : chromaticManager.canAfford(upgrade);
			const price = white ? cost * WHITE_RECIPE * CHROMATIC_COLORS.length : cost * upgrade.currencies.length;
			if (reachable && (!best || price < best.price)) best = { id: upgrade.id, missingWhite, price };
		}
		if (best?.missingWhite) chromaticManager.recombine(Math.ceil(best.missingWhite));
		return best?.id ?? null;
	}

	/** Tracks the peak, spending protons dips the Electronize gain without the run having stalled. */
	private plateaued(layer: keyof SimulationEngine['gainPlateaus'], gain: number): boolean {
		const plateau = this.gainPlateaus[layer];
		if (gain > plateau.gain * PLATEAU_GROWTH) {
			plateau.gain = gain;
			plateau.since = gameManager.inGameTime;
		}
		return gameManager.inGameTime - plateau.since >= PLATEAU_MS;
	}

	private restartPlateaus(...layers: (keyof SimulationEngine['gainPlateaus'])[]) {
		for (const layer of layers) this.gainPlateaus[layer] = { gain: 0, since: gameManager.inGameTime };
	}

	/** Starlight kept for the Aperture level or the instrument the Cosmos waits on, the next instrument needs the Aperture maxed first. */
	private cosmosReserve(): number {
		if (cosmosManager.nextDiscovery) return cosmosManager.canObserve ? 0 : cosmosManager.nextApertureCost;
		const instrument = cosmosManager.research ? null : cosmosManager.nextInstrument;
		if (!instrument) return 0;
		return cosmosManager.apertureMaxed ? instrument.cost : cosmosManager.nextApertureCost;
	}

	/**
	 * A study pays back in a time set by its level alone, so the lowest level goes first. While saving for the Aperture level or the
	 * instrument that unlocks the next discovery, a study is only bought when it pays itself back before that purchase was affordable.
	 */
	private bestStudy(starlightNeeded: number): { cost: number; id: string } | null {
		const reserve = this.cosmosReserve() + starlightNeeded;
		const starlight = currenciesManager.getAmount(CurrenciesTypes.STARLIGHT);
		let best: { cost: number; id: string; level: number } | null = null;
		for (const object of cosmosManager.objects) {
			const level = cosmosManager.level(object.id);
			const cost = studyCost(object, level);
			const left = starlight - cost;
			if (left < 0) continue;
			const payback = (cost * (1 + level)) / cosmosManager.starlightOf(object.id);
			if (left < reserve && payback > (reserve - left) / cosmosManager.starlightPerSecond) continue;
			if (!best || level < best.level || (level === best.level && cost < best.cost)) best = { cost, id: object.id, level };
		}
		return best ? { cost: best.cost, id: best.id } : null;
	}

	/** The idle source whose next element finishes soonest, leaving out the ones that still wait on an element or a discovery, or hold too many unread elements. */
	private bestForgeSite(): SiteId | null {
		let best: { eta: number; id: SiteId } | null = null;
		for (const id of periodicManager.open) {
			const status = periodicManager.statuses[id];
			const rate = periodicManager.rateOf(id);
			if (status.kind !== 'idle' || status.missing.length || status.object || rate <= 0 || periodicManager.unreadOf(id).length >= MAX_UNREAD) continue;
			const eta = (ELEMENTS[status.z - 1].need - status.progress) / rate;
			if (!best || eta < best.eta) best = { eta, id };
		}
		return best?.id ?? null;
	}

	/**
	 * The site holding a forge with the longest wait left, when studying it saves more than an hour and leaves the Starlight saved for the next
	 * discovery. A study level divides the wait by `(level + 2) / (level + 1)`. A decay site also counts while an element waits for Decay
	 * events, ranked by the hours its study saves on that wait, scaled by `level + 2` to stand on the same scale as a forge `eta`.
	 */
	private bestSiteStudy(starlightNeeded: number): SiteId | null {
		const reserve = this.cosmosReserve() + starlightNeeded;
		const starlight = currenciesManager.getAmount(CurrenciesTypes.STARLIGHT);
		const held = currenciesManager.getAmount(CurrenciesTypes.DECAY_EVENTS);
		const unaffordable = periodicManager.ready.map(z => decayCost(ELEMENTS[z - 1])).filter(cost => cost > held);
		const deficit = unaffordable.length ? Math.min(...unaffordable) - held : 0;
		const rate = periodicManager.decayEventsPerSecond;
		let best: { eta: number; id: SiteId } | null = null;
		for (const id of periodicManager.open) {
			const level = periodicManager.forge(id).level;
			if (starlight - siteStudyCost(level) < reserve) continue;
			let eta = periodicManager.etaOf(id);
			if (!Number.isFinite(eta) || eta / (level + 2) < 3600) eta = 0;
			if (DECAY_SITES.includes(id) && deficit > 0) {
				const saving = rate > 0 ? deficit / rate - deficit / (rate + DECAY_EVENTS_PER_SECOND) : Infinity;
				if (saving >= 3600) eta = Math.max(eta, saving * (level + 2));
			}
			if (eta > 0 && (!best || eta > best.eta)) best = { eta, id };
		}
		return best?.id ?? null;
	}

	private isActive(): boolean {
		const pattern = this.config.botBehavior.activityPattern;
		if (!pattern) return true;
		const cycleMs = (pattern.activeMinutes + pattern.inactiveMinutes) * 60_000;
		return gameManager.inGameTime % cycleMs < pattern.activeMinutes * 60_000;
	}

	/** One realm is on screen at a time, so manual clicks are split across every unlocked realm that accepts clicks. */
	private manualClicksThisTick(active: boolean): number {
		if (!active) return 0;
		const realms = gameManager.realms[RealmTypes.PHOTONS]?.unlocked ? 2 : 1;
		return (this.config.botBehavior.clicksPerSecond / realms) * (this.config.tickRate / 1000);
	}

	/**
	 * Clicks come in fractions per tick, so the remainders carry over until they make a whole click for the counters,
	 * which also reset the stability field. Auto-click atoms are already paid by `gameManager.tick()`.
	 */
	private simulateClicks(active: boolean) {
		const manual = this.manualClicksThisTick(active);
		if (manual > 0) gameManager.addAtoms(gameManager.clickPower * manual);
		this.manualClickCarry += manual;
		this.autoClickCarry += gameManager.autoClicksPerSecond * (this.config.tickRate / 1000);

		const manualWhole = Math.floor(this.manualClickCarry);
		if (manualWhole > 0) {
			this.manualClickCarry -= manualWhole;
			gameManager.incrementClicks(false, manualWhole);
		}
		const autoWhole = Math.floor(this.autoClickCarry);
		if (autoWhole > 0) {
			this.autoClickCarry -= autoWhole;
			gameManager.incrementClicks(true, autoWhole);
		}
	}

	/** The browser's auto-buy and auto-upgrade timers, which keep firing whether or not the player is at the keyboard. */
	private tickAutomation() {
		const now = gameManager.inGameTime;
		const intervals = gameManager.autoBuyIntervals;
		for (const type of Object.keys(this.autoBuyNext) as GeneratorType[]) {
			if (!(type in intervals)) delete this.autoBuyNext[type];
		}
		for (const [type, interval] of Object.entries(intervals) as [GeneratorType, number][]) {
			const next = this.autoBuyNext[type];
			if (next === undefined) this.autoBuyNext[type] = now + interval;
			else if (now >= next) {
				gameManager.autoBuyGenerator(type);
				this.autoBuyNext[type] = Math.max(next + interval, now);
			}
		}

		const upgradeInterval = gameManager.autoUpgradeInterval;
		if (upgradeInterval !== this.autoUpgradeInterval) {
			this.autoUpgradeInterval = upgradeInterval;
			this.autoUpgradeNext = now + upgradeInterval;
		} else if (upgradeInterval > 0 && now >= this.autoUpgradeNext) {
			for (const id of gameManager.purchaseAffordableUpgrades()) this.record('upgrade', id);
			this.autoUpgradeNext = now + upgradeInterval;
		}
	}

	/**
	 * The realm pays per circle collected, not per click: circles spawn on `photonSpawnInterval`, expire after their
	 * lifetime, and cap at 100 on screen. Clicking faster than circles spawn earns nothing extra.
	 */
	private simulatePhotonRealm(active: boolean) {
		if (!gameManager.realms[RealmTypes.PHOTONS]?.unlocked) return;

		const deltaSeconds = this.config.tickRate / 1000;
		const effects = this.photonRealmEffects();
		const spawns = (deltaSeconds * 1000) / Math.max(1, gameManager.photonSpawnInterval);
		const excitedChance = gameManager.excitedPhotonChance;

		/** Circles die of old age: with spawn times spread evenly, the share reaching the cutoff over a tick is delta/lifetime. */
		const normalLifetime = Math.max(1, effects.lifetimeMs) / 1000;
		const excitedLifetime = normalLifetime * effects.excitedLifetimeMultiplier;
		const expiredNormal = this.photonPoolNormal * Math.min(1, deltaSeconds / normalLifetime);
		const expiredExcited = this.photonPoolExcited * Math.min(1, deltaSeconds / excitedLifetime);
		this.photonPoolNormal -= expiredNormal;
		this.photonPoolExcited -= expiredExcited;
		this.state.photonsExpired += expiredNormal + expiredExcited;
		this.photonPoolNormal += spawns * (1 - excitedChance);
		this.photonPoolExcited += spawns * excitedChance;

		const onScreen = this.photonPoolNormal + this.photonPoolExcited;
		if (onScreen > PHOTON_MAX_CIRCLES) {
			const scale = PHOTON_MAX_CIRCLES / onScreen;
			this.photonPoolNormal *= scale;
			this.photonPoolExcited *= scale;
			this.state.photonsExpired += onScreen - PHOTON_MAX_CIRCLES;
		}

		/** The auto-clicker picks uniformly among circles it may target, so excited ones stay put until it is upgraded. */
		const autoTargetsExcited = (gameManager.photonUpgrades['excited_auto_click'] ?? 0) > 0;
		const collected = { excited: 0, normal: 0 };
		const collect = (clicks: number, includeExcited: boolean) => {
			const reachable = this.photonPoolNormal + (includeExcited ? this.photonPoolExcited : 0);
			if (clicks <= 0 || reachable <= 0) return;
			const taken = Math.min(clicks, reachable);
			const normal = (taken * this.photonPoolNormal) / reachable;
			this.photonPoolNormal -= normal;
			this.photonPoolExcited -= taken - normal;
			collected.normal += normal;
			collected.excited += taken - normal;
		};
		const { autoLeft, manualLeft } = this.simulateChromatic(
			deltaSeconds,
			(gameManager.photonAutoClicksPer5Seconds / 5) * deltaSeconds,
			this.manualClicksThisTick(active),
		);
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
	private photonRealmEffects(): PhotonRealmEffects {
		const sources = gameManager.effects;
		const stability = gameManager.stabilityMultiplier;
		if (this.photonEffects && this.photonEffectsSources === sources && this.photonEffectsStability === stability) return this.photonEffects;

		const photonValueBonus = gameManager.photonValueBonus;
		this.photonEffects = {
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
		this.photonEffectsSources = sources;
		this.photonEffectsStability = stability;
		return this.photonEffects;
	}

	private rollPowerUpInterval(): number {
		const [min, max] = gameManager.powerUpInterval;
		return gameManager.inGameTime + min + this.random() * (max - min);
	}

	private tickPowerUps(active: boolean) {
		if (gameManager.inGameTime < this.nextPowerUpTime) return;

		this.nextPowerUpTime = this.rollPowerUpInterval();
		if (!active) return;

		const base = POWER_UPS[Math.floor(this.random() * POWER_UPS.length)];
		const multiplier = base.multiplier * gameManager.powerUpEffectMultiplier;
		const duration = base.duration * gameManager.powerUpDurationMultiplier;
		gameManager.addPowerUp({
			description: `Multiplies atoms by ${multiplier} for ${duration / 1000}s`,
			duration,
			id: `sim_${this.powerUpCounter++}`,
			multiplier,
			name: base.name,
			startTime: gameManager.inGameTime,
		});
		gameManager.incrementBonusHiggsBosonClicks();
		this.record('power_up', `×${multiplier.toFixed(1)} / ${(duration / 1000).toFixed(0)}s`);
	}

	private takeSnapshot() {
		this.snapshots.push(createSnapshotData(this.state));
		this.state.actionCounts = {};
		this.state.actions = [];
	}
}
