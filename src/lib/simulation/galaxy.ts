import { bodyStudyCost } from '#data/cosmos.js';
import { CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
import { bestTuning, ELEMENTS, lightCost } from '#data/elements.js';
import { getRadiationUpgradePrice, RADIATION_UPGRADES } from '#data/radiationUpgrades.js';
import { reactorCeiling } from '#data/rods.js';
import { STARS_BY_ID } from '#data/stars.js';
import { CHARTS_PART, COLONY_PIECES, flightMs, HOP_MS, PAID_PART_IDS, PAID_PARTS, type PaidPartId, SHIELDS, SURVEY_HOLD_MS, tripMs } from '#data/starship.js';
import { generateSystem } from '#data/systems.js';
import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';

interface Study {
	cost: number;
	id: string;
	level: number;
}

/** Active time at the reticle per star chart. The game needs the reticle on the target, the bot pays the time without aiming. */
export const CHART_OBSERVE_MS = 60_000;

/** Levels of the cheapest study the Starlight must cover before the ship leaves for a colony, so a round trip of 90 s is never made for one. */
const STUDY_TRIP_LEVELS = 3;

/** The radiation upgrades that raise the output cap of the core. */
const CAP_UPGRADES = ['coolant_pumps', 'fusion_ignition'] as const;

const LIGHTS = [
	['red', CurrenciesTypes.RED_LIGHT],
	['green', CurrenciesTypes.GREEN_LIGHT],
	['blue', CurrenciesTypes.BLUE_LIGHT],
] as const;

type LightCost = ReturnType<typeof lightCost>;

const payable = (id: PaidPartId) =>
	(galaxyManager.parts[id] ?? 0) < PAID_PARTS[id].price.amount && PAID_PARTS[id].elements.every(z => periodicManager.identifiedSet.has(z));

/**
 * The galaxy decisions of the bot: parts, charts, shields, flights, colonies and surveys. It reads the game clock, so a flight, a trip or a
 * piece lands on the first tick past its end whether or not the player was active. Only the gestures take active time: the reticle for a
 * chart and the hold of a survey.
 */
export class GalaxyBot {
	private chartMs = 0;
	/** The colony with a study to buy, as the last `bodyStudy` saw it. */
	private studyStar: string | null = null;
	private surveyMs = 0;

	/**
	 * Spends, flies and surveys, and returns what each action was. A part or a piece is a gate like an instrument: Light is poured only above
	 * what the next identification waits on, Decay Events without a reserve so the Pulse units come before the super-heavy elements. Starlight
	 * parts and colony pieces are bought whole once the Starlight above `starlightReserve` covers their remaining price. Until then
	 * `starlightNeeded` keeps that price out of the studies' budget, except for a study that pays itself back first. `canAct` gets the number
	 * of actions made so far in this call. A Light or Decay pour is one held press that runs on every tick income allows, so it neither counts
	 * against the tick's actions nor shows up, except the one that completes a part.
	 */
	act(tickMs: number, canAct: (acted: number) => boolean, starlightReserve: number): string[] {
		if (!galaxyManager.unlocked) return [];
		const now = gameManager.clock();
		const details: string[] = [];
		const can = () => canAct(details.length);

		/** The tick that finishes the telescope is not time at its reticle. */
		const telescope = galaxyManager.progress[CHARTS_PART] >= 1;
		this.pour(starlightReserve, details);
		this.fitRods(details);

		const chart = galaxyManager.nextChart;
		/** The eyepiece is one gesture at a time: the reticle waits while the Cosmos has a signal to observe. */
		if (chart !== null && telescope && !(cosmosManager.unlocked && cosmosManager.canObserve)) {
			this.chartMs += tickMs;
			if (this.chartMs >= CHART_OBSERVE_MS && can() && galaxyManager.chart(chart)) {
				this.chartMs = 0;
				details.push(`chart ${chart}`);
			}
		}

		for (const id of galaxyManager.tested) {
			if (!galaxyManager.shields.includes(id) && can() && galaxyManager.buyShield(id)) details.push(`shield ${id}`);
		}

		const target = this.launchTarget();
		if (target !== null && can() && galaxyManager.launch(target, now)) details.push(`launch ${target}`);

		if (galaxyManager.visiting !== null && can() && galaxyManager.foundColony(now)) details.push(`found ${galaxyManager.location}`);

		const colony = galaxyManager.colonies.find(({ star }) => star === galaxyManager.location);
		if (colony && colony.pieces.length < COLONY_PIECES.length && galaxyManager.flight === null) {
			const { id, price } = COLONY_PIECES[colony.pieces.length];
			if (currenciesManager.getAmount(price.currency) - starlightReserve >= price.amount && can() && galaxyManager.buildPiece(now)) {
				details.push(`piece ${id} ${galaxyManager.location}`);
			}
		}

		this.survey(tickMs, now, can, details);
		return details;
	}

	/** Starlight a gate waits for: what is left of the first payable Starlight part, else the next piece of the colony the ship is at. 0 otherwise. */
	starlightNeeded(): number {
		if (!galaxyManager.unlocked) return 0;
		const part = PAID_PART_IDS.find(id => PAID_PARTS[id].price.currency === CurrenciesTypes.STARLIGHT && payable(id));
		if (part) return PAID_PARTS[part].price.amount - (galaxyManager.parts[part] ?? 0);
		const colony = galaxyManager.colonies.find(({ star }) => star === galaxyManager.location);
		return colony && colony.pieces.length < COLONY_PIECES.length ? COLONY_PIECES[colony.pieces.length].price.amount : 0;
	}

	/**
	 * The surveyed body of the visited system whose next level is the cheapest, kept only when it costs no more than `rival`, the Cosmos study
	 * the bot would buy. The study button is on the body card of the system view, so it exists only while the ship is parked at that star.
	 * Each call also picks `studyStar`, the colony the ship goes to for a study: the visited one while it has a study to buy, else the colony
	 * with the cheapest one. The launch reads it on the next tick.
	 */
	bodyStudy(reserve: number, rival: number | null): string | null {
		const { colonies, visiting } = galaxyManager;
		const here = visiting === null ? null : this.cheapestStudy(visiting, reserve, rival, 1);
		this.studyStar = here ? visiting : null;
		if (!here) {
			let best: Study | null = null;
			for (const { star } of colonies) {
				const study = this.cheapestStudy(star, reserve, rival, STUDY_TRIP_LEVELS);
				if (study && (!best || study.level < best.level || (study.level === best.level && study.cost < best.cost))) {
					best = study;
					this.studyStar = star;
				}
			}
		}
		return here && galaxyManager.studying === null ? here.id : null;
	}

	/**
	 * The surveyed body of `star` whose next level is the cheapest above `reserve`, null when it costs more than `rival` or nothing is
	 * affordable. The Starlight must cover `levels` times its cost.
	 */
	private cheapestStudy(star: string, reserve: number, rival: number | null, levels: number): Study | null {
		const { bodies } = generateSystem(STARS_BY_ID[star]);
		const starlight = currenciesManager.getAmount(CurrenciesTypes.STARLIGHT);
		let best: Study | null = null;
		for (const index of galaxyManager.surveyed[star] ?? []) {
			const level = galaxyManager.level(bodies[index].id);
			const cost = bodyStudyCost(bodies[index], level);
			if (starlight - levels * cost < reserve) continue;
			if (!best || level < best.level || (level === best.level && cost < best.cost)) best = { cost, id: bodies[index].id, level };
		}
		return best && (rival === null || best.cost <= rival) ? best : null;
	}

	/** The CPM the rods hold: the shield under test when the core can reach it, the ionization line otherwise. */
	reactorTarget(): number {
		const line = radiationManager.ionizeCpm;
		const id = galaxyManager.testing;
		if (id === undefined) return line;
		const { cpm } = SHIELDS[id];
		return radiationManager.cpmFor(radiationManager.mass, 1) >= cpm ? Math.max(line, cpm) : line;
	}

	/**
	 * An Ionize empties the core and resets the radiation upgrades, so it waits while a shield hold runs or can start, and while the core is
	 * built for the test: the hold would be lost, and so would the levels bought for it.
	 */
	defersIonize(): boolean {
		return galaxyManager.heldMs > 0 || this.reactorTarget() > radiationManager.ionizeCpm || this.pushedCpm() !== null;
	}

	/**
	 * The next Coolant Pumps or Fusion Ignition level, the cheapest the electrons pay, while the core's cap is under the CPM of the shield
	 * under test and the fitted rods can carry that CPM. Null otherwise, the regular radiation purchases follow the ionization line.
	 */
	reactorUpgrade(): string | null {
		const cpm = this.pushedCpm();
		if (cpm === null || radiationManager.maxCpm >= cpm) return null;
		const electrons = currenciesManager.getAmount(CurrenciesTypes.ELECTRONS);
		let best: { cost: number; id: string } | null = null;
		for (const id of CAP_UPGRADES) {
			const upgrade = RADIATION_UPGRADES[id];
			const level = radiationManager.upgradeLevels[id] ?? 0;
			if (level >= upgrade.maxLevel || gameManager.totalIonizesAllTime < (upgrade.ionizes ?? 0)) continue;
			const cost = getRadiationUpgradePrice(upgrade, level).amount;
			if (cost <= electrons && (!best || cost < best.cost)) best = { cost, id };
		}
		return best?.id ?? null;
	}

	/** The CPM of the shield under test, null when none is or when the fitted rods cap the core under it even with every upgrade bought. */
	private pushedCpm(): number | null {
		const id = galaxyManager.testing;
		if (id === undefined) return null;
		const { cpm } = SHIELDS[id];
		return cpm <= reactorCeiling(radiationManager.rods) ? cpm : null;
	}

	/**
	 * Each tick pays the first payable unpaid part of each currency with the surplus above that currency's reserve. A Starlight part waits until
	 * the surplus covers what is left of it and then takes it all at once, so studies and Starlight parts compete through `starlightNeeded`.
	 */
	private pour(starlightReserve: number, details: string[]) {
		if (!PAID_PART_IDS.some(payable)) return;
		let waiting: LightCost | null | undefined;
		const reserveOf = (currency: CurrencyName) => {
			if (currency === CurrenciesTypes.STARLIGHT) return starlightReserve;
			const light = LIGHTS.find(([, name]) => name === currency);
			if (!light) return 0;
			if (waiting === undefined) waiting = this.waitingLightCost();
			return waiting?.[light[0]] ?? 0;
		};
		const seen = new Set<CurrencyName>();
		for (const id of PAID_PART_IDS) {
			const { amount, currency } = PAID_PARTS[id].price;
			if (seen.has(currency) || !payable(id)) continue;
			seen.add(currency);
			const surplus = currenciesManager.getAmount(currency) - reserveOf(currency);
			const fraction = currency === CurrenciesTypes.STARLIGHT ? Number(surplus >= amount - (galaxyManager.parts[id] ?? 0)) : Math.min(1, surplus / amount);
			if (fraction > 0 && galaxyManager.pourPart(id, fraction) > 0 && galaxyManager.progress[id] >= 1) details.push(`part ${id}`);
		}
	}

	/**
	 * Fits the next control rod tier once its absorbers are identified, with the Light held above what the next identification waits on and
	 * after every unpaid part of the same color, which the parts' pour serves first.
	 */
	private fitRods(details: string[]) {
		const next = periodicManager.nextRods;
		if (!next || !next.elements.every(z => periodicManager.identifiedSet.has(z))) return;
		const { amount, currency } = next.price;
		const light = LIGHTS.find(([, name]) => name === currency);
		if (!light || PAID_PART_IDS.some(id => payable(id) && PAID_PARTS[id].price.currency === currency)) return;
		const reserve = this.waitingLightCost()?.[light[0]] ?? 0;
		if (currenciesManager.getAmount(currency) - reserve >= amount && periodicManager.fitRods()) details.push(`rods ${next.id}`);
	}

	/** Identification takes the ready element with the lowest need first, so its Light is what the bot keeps. Null when no ready element has spectral lines. */
	private waitingLightCost(): LightCost | null {
		const waiting = periodicManager.ready.map(z => ELEMENTS[z - 1]).filter(element => element.lines.length > 0).sort((a, b) => a.need - b.need)[0];
		return waiting ? lightCost(waiting, periodicManager.tuned ? bestTuning(waiting.lines) : null) : null;
	}

	/**
	 * The star that gets the ship there first, or the home to hop to when that is quicker. With no star left to reach, a colony with a study to
	 * buy (`studyStar`) gets the ship, which stays there while it has one, except while an observation waits at Sol or a study runs, since the
	 * button only exists at its own star. Otherwise a finished system sends the ship back to Sol, where the Cosmos is. Null while the ship can't
	 * leave or has nowhere to go.
	 */
	private launchTarget(): string | null {
		const { flight, frontier, homes, location, reachable, shipReady } = galaxyManager;
		if (!shipReady || flight !== null || (location !== 'sol' && !this.systemDone())) return null;
		let best: { arrival: number; leg: string } | null = null;
		for (const star of frontier) {
			if (homes.includes(star)) continue;
			let arrival = reachable.includes(star) ? galaxyManager.flightTime(star) : Infinity;
			let leg = star;
			for (const home of homes) {
				const viaHome = HOP_MS + flightMs(home, star, homes);
				if (home !== location && viaHome < arrival && galaxyManager.reachableFrom(home).includes(star)) {
					arrival = viaHome;
					leg = home;
				}
			}
			if (!best || arrival < best.arrival) best = { arrival, leg };
		}
		if (best) return best.leg;
		const study = cosmosManager.unlocked && cosmosManager.canObserve ? null : this.studyStar;
		if (study === location) return null;
		if (study !== null && galaxyManager.studying === null) return study;
		return location === 'sol' ? null : 'sol';
	}

	/** All four pieces are paid and every body of the system is surveyed. The deep bodies open once the mast is built, so the ship waits for it here. */
	private systemDone(): boolean {
		const system = galaxyManager.currentSystem;
		const colony = galaxyManager.colonies.find(({ star }) => star === galaxyManager.location);
		return system !== null && colony !== undefined && colony.pieces.length === COLONY_PIECES.length && (galaxyManager.surveyed[galaxyManager.location]?.length ?? 0) === system.bodies.length;
	}

	/** Holds on the body the ship stands on until it is surveyed, otherwise sends the ship to the located signal with the shortest trip. */
	private survey(tickMs: number, now: number, can: () => boolean, details: string[]) {
		const system = galaxyManager.currentSystem;
		const { body, location, trip } = galaxyManager;
		const done = galaxyManager.surveyed[location] ?? [];
		if (system === null || galaxyManager.flight !== null || trip !== null || galaxyManager.colonies.every(({ star }) => star !== location)) {
			this.surveyMs = 0;
			return;
		}
		if (body !== null && !done.includes(body)) {
			this.surveyMs += tickMs;
			if (this.surveyMs >= SURVEY_HOLD_MS && can() && galaxyManager.survey(body)) {
				this.surveyMs = 0;
				details.push(`survey ${location}:${body}`);
			}
			return;
		}
		this.surveyMs = 0;
		const from = body ?? system.colony;
		const next = galaxyManager.signals(now).located.sort((a, b) => tripMs(system, from, a) - tripMs(system, from, b))[0];
		if (next !== undefined && can() && galaxyManager.sendShip(next, now)) details.push(`trip ${location}:${next}`);
	}
}
