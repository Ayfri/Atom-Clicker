import { bodyStudyCost } from '#data/cosmos.js';
import { CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
import { bestTuning, ELEMENTS, lightCost } from '#data/elements.js';
import { getRadiationUpgradePrice, RADIATION_UPGRADES } from '#data/radiationUpgrades.js';
import { reactorCeiling } from '#data/rods.js';
import { NEARBY_STARS, STARS_BY_ID } from '#data/stars.js';
import { CHARTS_PART, COLONY_PIECES, DRIVE_IDS, HOP_MS, PAID_PART_IDS, PAID_PARTS, type PaidPartId, SHIELDS, SURVEY_HOLD_MS, tripMs } from '#data/starship.js';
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

export const CHART_OBSERVE_MS = 60_000;

/** Levels of the cheapest study the Starlight must cover before the ship leaves for a colony, so a round trip is never made for one. */
const STUDY_TRIP_LEVELS = 3;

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
 * The galaxy decisions of the bot: parts, charts, shields, drives, measured stars, flights, colonies and surveys. It reads the game clock, so a flight, a trip or a
 * piece lands on the first tick past its end whether or not the player was active. Only the reticle and the survey hold take active time.
 */
export class GalaxyBot {
	private chartMs = 0;
	/** The colony with a study to buy, as the last `bodyStudy` saw it. */
	private studyStar: string | null = null;
	private surveyMs = 0;

	private get colony() {
		return galaxyManager.colonies.find(({ star }) => star === galaxyManager.location);
	}

	/**
	 * Spends, flies and surveys, and returns what each action was. Light is poured only above what the next identification waits on, Decay
	 * Events without a reserve so the Pulse units come before the super-heavy elements. Starlight parts and colony pieces are bought whole once
	 * the Starlight above `starlightReserve` covers their remaining price, and until then `starlightNeeded` keeps that price out of the studies'
	 * budget. `canAct` gets the number of actions made so far. A Light or Decay pour is one held press, so it neither counts as an action nor
	 * shows up, except the one that completes a part.
	 */
	act(tickMs: number, canAct: (acted: number) => boolean, starlightReserve: number): string[] {
		if (!galaxyManager.unlocked) return [];
		const now = gameManager.clock();
		const details: string[] = [];
		const can = () => canAct(details.length);

		const telescope = galaxyManager.progress[CHARTS_PART] >= 1;
		this.pour(starlightReserve, details);
		this.fitRods(details);

		const chart = galaxyManager.nextChart;
		/** The reticle waits while the Cosmos has a signal to observe: the eyepiece is one gesture at a time. */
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
		for (const id of DRIVE_IDS) if (galaxyManager.canBuyDrive(id) && can() && galaxyManager.buyDrive(id)) details.push(`drive ${id}`);
		this.measure(starlightReserve, can, details);

		const target = this.launchTarget();
		if (target !== null && can() && galaxyManager.launch(target, now)) details.push(`launch ${target}`);

		if (galaxyManager.visiting !== null && can() && galaxyManager.foundColony(now)) details.push(`found ${galaxyManager.location}`);

		const colony = this.colony;
		if (colony && colony.pieces.length < COLONY_PIECES.length && galaxyManager.flight === null) {
			const { id, price } = COLONY_PIECES[colony.pieces.length];
			if (currenciesManager.getAmount(price.currency) - starlightReserve >= price.amount && can() && galaxyManager.buildPiece(now)) {
				details.push(`piece ${id} ${galaxyManager.location}`);
			}
		}

		if (galaxyManager.visiting !== null && can() && galaxyManager.startDeepScan(now)) details.push(`deep scan ${galaxyManager.location}`);

		this.survey(tickMs, now, can, details);
		return details;
	}

	/** Starlight a gate waits for: what is left of the first payable Starlight part, else the next piece of the colony the ship is at. */
	starlightNeeded(): number {
		if (!galaxyManager.unlocked) return 0;
		const part = PAID_PART_IDS.find(id => PAID_PARTS[id].price.currency === CurrenciesTypes.STARLIGHT && payable(id));
		if (part) return PAID_PARTS[part].price.amount - (galaxyManager.parts[part] ?? 0);
		const colony = this.colony;
		return colony && colony.pieces.length < COLONY_PIECES.length ? COLONY_PIECES[colony.pieces.length].price.amount : 0;
	}

	/**
	 * The surveyed body of the visited system whose next level is the cheapest, kept only when it costs no more than `rival`, the Cosmos study
	 * the bot would buy. The button is on the body card, so it exists only while the ship is parked at that star. Each call also picks
	 * `studyStar`, the colony the ship goes to for a study (the visited one while it has one, else the one with the cheapest), read by the
	 * next tick's launch.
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

	/** The surveyed body of `star` whose next level is the cheapest, null when it costs more than `rival` or the Starlight above `reserve` can't cover `levels` times it. */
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

	reactorTarget(): number {
		const line = radiationManager.ionizeCpm;
		const id = galaxyManager.testing;
		if (id === undefined) return line;
		const { cpm } = SHIELDS[id];
		return radiationManager.cpmFor(radiationManager.mass, 1) >= cpm ? Math.max(line, cpm) : line;
	}

	/** An Ionize resets the core and the radiation upgrades, so it waits while a shield hold runs or can start: the hold and its levels would be lost. */
	defersIonize(): boolean {
		return galaxyManager.heldMs > 0 || this.reactorTarget() > radiationManager.ionizeCpm || this.pushedCpm() !== null;
	}

	/** The cheapest affordable Coolant Pumps or Fusion Ignition level while the core's cap is under the CPM of the shield under test and the fitted rods can carry it. */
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
	 * Measures the cheapest measurable star the ship survives, once every star it can already reach holds a settled colony and the Starlight
	 * above the reserve covers it: the colonies within reach come first, and a star the ship can't survive would be a dead end.
	 */
	private measure(starlightReserve: number, can: () => boolean, details: string[]) {
		const { colonies, frontier } = galaxyManager;
		if (frontier.some(star => !colonies.some(colony => colony.star === star && colony.settled))) return;
		let best: { id: string; price: number } | null = null;
		for (const { id, kind } of NEARBY_STARS) {
			if (!galaxyManager.supportedKinds.includes(kind) || !galaxyManager.measurable(id)) continue;
			const price = galaxyManager.chartPrice(id);
			if (!best || price < best.price) best = { id, price };
		}
		if (best && currenciesManager.getAmount(CurrenciesTypes.STARLIGHT) - starlightReserve >= best.price && can() && galaxyManager.measure(best.id)) details.push(`measure ${best.id}`);
	}

	/** Pays the first payable unpaid part of each currency with the surplus above that currency's reserve. A Starlight part waits for the surplus to cover what is left of it. */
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

	/** Fits the next control rod tier once its absorbers are identified, after every unpaid part of the same color and above the Light the next identification waits on. */
	private fitRods(details: string[]) {
		const next = periodicManager.nextRods;
		if (!next || !next.elements.every(z => periodicManager.identifiedSet.has(z))) return;
		const { amount, currency } = next.price;
		const light = LIGHTS.find(([, name]) => name === currency);
		if (!light || PAID_PART_IDS.some(id => payable(id) && PAID_PARTS[id].price.currency === currency)) return;
		const reserve = this.waitingLightCost()?.[light[0]] ?? 0;
		if (currenciesManager.getAmount(currency) - reserve >= amount && periodicManager.fitRods()) details.push(`rods ${next.id}`);
	}

	private waitingLightCost(): LightCost | null {
		const waiting = periodicManager.ready.map(z => ELEMENTS[z - 1]).filter(element => element.lines.length > 0).sort((a, b) => a.need - b.need)[0];
		return waiting ? lightCost(waiting, periodicManager.tuned ? bestTuning(waiting.lines) : null) : null;
	}

	/**
	 * The star that gets the ship there first, or the home to hop to when that is quicker. With no star left to reach, a colony with a study to
	 * buy (`studyStar`) gets the ship, except while an observation waits at Sol or a study runs, since the button only exists at its own star.
	 * Otherwise a finished system sends the ship back to Sol, where the Cosmos is.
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
				const viaHome = HOP_MS + galaxyManager.flightTimeFrom(home, star);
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

	/** All pieces are paid and every body is surveyed: the deep bodies open with the deep scan, so the ship waits for it here. */
	private systemDone(): boolean {
		const system = galaxyManager.currentSystem;
		const colony = this.colony;
		return system !== null && colony !== undefined && colony.pieces.length === COLONY_PIECES.length && (galaxyManager.surveyed[galaxyManager.location]?.length ?? 0) === system.bodies.length;
	}

	/** Holds on the body the ship stands on until it is surveyed, otherwise sends the ship to the located signal with the shortest trip. */
	private survey(tickMs: number, now: number, can: () => boolean, details: string[]) {
		const system = galaxyManager.currentSystem;
		const { body, location, trip } = galaxyManager;
		const done = galaxyManager.surveyed[location] ?? [];
		if (system === null || galaxyManager.flight !== null || trip !== null || !this.colony) {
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
