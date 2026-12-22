import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { bodyStudyCost } from '#data/cosmos.js';
import { CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
import { decayCost, ELEMENTS, lightCost } from '#data/elements.js';
import { ROD_TIERS, TOP_RODS } from '#data/rods.js';
import { CHAINS, SITE_IDS } from '#data/sites.js';
import { STARS_BY_ID } from '#data/stars.js';
import {
	CHARTS_PART,
	COLONY_COLONISTS,
	COLONY_PIECE_MS,
	COLONY_PIECES,
	DRIVES,
	flightMs,
	HOP_MS,
	PAID_PART_IDS,
	PAID_PARTS,
	type PaidPartId,
	SHIELD_HOLD_MS,
	SHIELDS,
	STAR_CHART_TARGETS,
} from '#data/starship.js';
import { generateSystem } from '#data/systems.js';
import { UPGRADES } from '#data/upgrades.js';
import { chromaticManager } from '#helpers/managers/ChromaticManager.svelte.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
import { IONIZE_HOLD_SECONDS, radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
import { galaxyIssues, readGalaxy } from '#lib/server/audit/galaxyAudit.server.js';
import type { GalaxyFlight, GameState } from '#lib/types/game.js';
import { payEveryPart } from '../../../tests/galaxyFixtures.js';
import { SimulationEngine } from './engine.js';
import { CHART_OBSERVE_MS, GalaxyBot } from './galaxy.js';
import { buildBenchmarkConfig, profileForm } from './presets.js';
import type { SimulationActionType } from './types.js';

const ALL_ELEMENTS = [...new Set(PAID_PART_IDS.flatMap(id => PAID_PARTS[id].elements))];
/** Long enough for the engine to spend Starlight on the Cosmos whenever the sky is in reach. */
const COSMOS_ACTION_MS = 60_000;
const STEP_MS = 1000;
const { COLONISTS, DECAY_EVENTS, ELECTRONS, STARLIGHT } = CurrenciesTypes;

beforeEach(() => {
	gameManager.resetAll();
	gameManager.clock = () => gameManager.inGameTime;
	gameManager.startDate = 0;
	periodicManager.identified = ALL_ELEMENTS;
});

afterEach(() => {
	gameManager.clock = () => Date.now();
	periodicManager.sites = {};
});

const price = (id: PaidPartId) => PAID_PARTS[id].price;
const grant = (id: PaidPartId) => currenciesManager.add(price(id).currency, price(id).amount);
const held = (currency: CurrencyName) => currenciesManager.getAmount(currency);

/** One game second per step, the bot acts after each tick like the engine does on an active tick. */
const play = (bot: GalaxyBot, until: () => boolean, maxSteps: number, onStep?: () => void) => {
	for (let step = 0; step < maxSteps && !until(); step++) {
		gameManager.tick(STEP_MS, true);
		bot.act(STEP_MS, () => true, 0);
		onStep?.();
	}
	expect(until()).toBe(true);
};

/** A ship that can leave: every part paid, every chart measured. */
const readyShip = () => {
	payEveryPart();
	STAR_CHART_TARGETS.forEach(id => galaxyManager.chart(id));
};

/** Makes the first element of a source ready to identify, one with spectral lines or one that only costs Decay events. */
const readyElement = (withLines: boolean) => {
	const id = SITE_IDS.find(site => {
		const element = ELEMENTS[CHAINS[site].steps[0] - 1];
		return element.lines.length > 0 === withLines && !ALL_ELEMENTS.includes(element.z);
	})!;
	periodicManager.sites = { [id]: { index: 1, level: 0, progress: 0 } };
	return ELEMENTS[CHAINS[id].steps[0] - 1];
};

describe('the path to three colonies', () => {
	test('the bot fills the ship, measures the charts, flies, builds and surveys each colony in order', () => {
		for (const id of PAID_PART_IDS) grant(id);
		currenciesManager.add(STARLIGHT, 1e17);
		const bot = new GalaxyBot();
		const landings: { at: number; star: string }[] = [];
		const flights: GalaxyFlight[] = [];
		let telescopeAt = -1;
		let sixthChartAt = -1;
		const watch = () => {
			if (telescopeAt < 0 && galaxyManager.progress[CHARTS_PART] >= 1) telescopeAt = gameManager.inGameTime;
			if (sixthChartAt < 0 && galaxyManager.charts.length === STAR_CHART_TARGETS.length) sixthChartAt = gameManager.inGameTime;
			if (galaxyManager.flight && flights.at(-1)?.departedAt !== galaxyManager.flight.departedAt) flights.push(galaxyManager.flight);
			if (galaxyManager.landed && landings.at(-1)?.at !== galaxyManager.landed.at) landings.push(galaxyManager.landed);
		};
		/** Three systems: the two the hull reaches from the ship's charts pay 762 Colonists, short of Daedalus. */
		const surveyedAll = () =>
			galaxyManager.colonies.length === 3 &&
			galaxyManager.colonies.every(({ star }) => galaxyManager.surveyed[star]?.length === generateSystem(STARS_BY_ID[star]).bodies.length) &&
			galaxyManager.systems === 3;

		/** The ship stays at a colony until its mast is built and the deep bodies are surveyed, then the bot measures the stars around and goes on. */
		play(bot, surveyedAll, 400_000, watch);

		expect(PAID_PART_IDS.every(id => galaxyManager.progress[id] === 1)).toBe(true);
		expect(sixthChartAt - telescopeAt).toBeGreaterThanOrEqual(STAR_CHART_TARGETS.length * CHART_OBSERVE_MS);
		expect(flights[0]).toMatchObject({ from: 'sol', to: 'epsilon_indi' });
		expect(flights[0].arrivesAt - flights[0].departedAt).toBe(flightMs('sol', 'epsilon_indi', ['sol']));
		expect(landings.map(({ star }) => star).slice(0, 2)).toEqual(['epsilon_indi', 'tau_ceti']);
		expect(landings[0].at).toBe(flights[0].arrivesAt);
		for (const { deepScanAt, pieces } of galaxyManager.colonies) {
			pieces.forEach((piece, index) => expect(index === 0 || piece.at >= pieces[index - 1].at + pieces[index - 1].ms).toBe(true));
			/** The bot launches the deep scan as soon as the mast is ready and every planet is located. */
			expect(deepScanAt).toBeGreaterThanOrEqual(pieces.at(-1)!.at + pieces.at(-1)!.ms);
		}
		const bodies = galaxyManager.colonies.flatMap(({ star }) => generateSystem(STARS_BY_ID[star]).bodies);
		/** The colonies hold gas giants, so the bot fits Daedalus once their Colonists cover it, and the audit below accepts that purchase. */
		expect(galaxyManager.drives).toEqual(['daedalus']);
		expect(held(COLONISTS)).toBe(galaxyManager.colonies.length * COLONY_COLONISTS + bodies.reduce((sum, body) => sum + body.colonists, 0) - DRIVES.daedalus.price);

		const now = gameManager.clock();
		const state = JSON.parse(JSON.stringify(gameManager.getCurrentState())) as GameState;
		expect(galaxyIssues(state, now, readGalaxy(state.galaxy))).toEqual([]);
	}, 120_000);

	test('with every speed-up owned the bot flies and builds at the shortened times, and the audit accepts the colony', () => {
		const speedUps = ['proton_pulse_yield', 'electron_drive_tuning', 'electron_prefab_modules'];
		gameManager.upgrades = Object.keys(UPGRADES).filter(id => speedUps.some(family => id.startsWith(family)));
		for (const id of PAID_PART_IDS) grant(id);
		currenciesManager.add(STARLIGHT, 5.2e16);
		const bot = new GalaxyBot();
		let flight: GalaxyFlight | null = null;
		play(bot, () => galaxyManager.systems === 1, 100_000, () => (flight ??= galaxyManager.flight));

		expect(flight!.arrivesAt - flight!.departedAt).toBe(flightMs('sol', 'epsilon_indi', ['sol'], 0.9 ** 5 * 0.85 ** 3));
		expect(galaxyManager.colonies[0].pieces.map(({ ms }) => ms)).toEqual(COLONY_PIECES.map(() => COLONY_PIECE_MS / 4));
		const state = JSON.parse(JSON.stringify(gameManager.getCurrentState())) as GameState;
		expect(galaxyIssues(state, gameManager.clock(), readGalaxy(state.galaxy))).toEqual([]);
	}, 120_000);
});

describe('the reserves', () => {
	test('a pour is a held press, so a tick without action budget still fills the parts and takes no other action', () => {
		for (const id of PAID_PART_IDS) grant(id);
		currenciesManager.add(STARLIGHT, 1e16);
		const bot = new GalaxyBot();
		/** One part per currency per act: Starlight has four parts, the most. */
		for (let act = 0; act < PAID_PART_IDS.length; act++) bot.act(CHART_OBSERVE_MS, () => false, 0);
		expect(PAID_PART_IDS.every(id => galaxyManager.progress[id] === 1)).toBe(true);
		expect(galaxyManager.charts).toEqual([]);
		expect(galaxyManager.flight).toBeNull();
	});

	test('a Light part only takes what is held above the Light the next identification costs', () => {
		const element = readyElement(true);
		const cost = lightCost(element);
		const [color, part, currency] = (
			[
				['red', 'computer', CurrenciesTypes.RED_LIGHT],
				['green', 'life', CurrenciesTypes.GREEN_LIGHT],
				['blue', 'battery', CurrenciesTypes.BLUE_LIGHT],
			] as const
		).find(([name]) => cost[name] > 0)!;
		const bot = new GalaxyBot();

		currenciesManager.add(currency, cost[color] / 2);
		bot.act(STEP_MS, () => true, 0);
		expect(galaxyManager.parts[part]).toBeUndefined();

		currenciesManager.add(currency, cost[color] / 2 + price(part).amount / 4);
		bot.act(STEP_MS, () => true, 0);
		expect(galaxyManager.progress[part]).toBeCloseTo(0.25, 12);
		expect(held(currency)).toBeCloseTo(cost[color], 0);
	});

	test('Decay Events go to the Pulse units even while a super-heavy element waits for them', () => {
		const element = readyElement(false);
		const amount = Math.min(decayCost(element), price('pulse').amount) / 2;
		currenciesManager.add(DECAY_EVENTS, amount);
		new GalaxyBot().act(STEP_MS, () => true, 0);
		expect(galaxyManager.parts.pulse).toBe(amount);
		expect(held(DECAY_EVENTS)).toBe(0);
	});

	test('a Starlight part is bought whole once the Starlight above the reserve covers what is left of it, never in shares', () => {
		const bot = new GalaxyBot();
		const { amount } = price('truss');
		expect(bot.starlightNeeded()).toBe(amount);
		currenciesManager.add(STARLIGHT, amount / 2);
		bot.act(STEP_MS, () => true, 0);
		expect(galaxyManager.parts.truss).toBeUndefined();
		expect(held(STARLIGHT)).toBe(amount / 2);

		currenciesManager.add(STARLIGHT, amount * 0.7);
		bot.act(STEP_MS, () => true, amount / 2);
		expect(galaxyManager.parts.truss).toBeUndefined();
		bot.act(STEP_MS, () => true, amount / 10);
		expect(galaxyManager.progress.truss).toBe(1);
		expect(held(STARLIGHT) / amount).toBeCloseTo(0.2, 6);
	});

	test('the Starlight a gate waits for is what is left of the first Starlight part', () => {
		const bot = new GalaxyBot();
		galaxyManager.parts = { truss: price('truss').amount / 4 };
		expect(bot.starlightNeeded() / price('truss').amount).toBeCloseTo(0.75, 12);
	});
});

describe('the control rods', () => {
	test('the bot fits a tier per act once its absorbers are identified and the parts of that color are paid, then ends at the shield cap', () => {
		const bot = new GalaxyBot();
		periodicManager.identified = [...new Set([...ALL_ELEMENTS, ...ROD_TIERS.flatMap(({ elements }) => elements)])];
		for (const { price } of ROD_TIERS) currenciesManager.add(price.currency, price.amount);

		/** The unpaid parts take their Light first, nothing is left for a tier while one of its color is payable. */
		bot.act(STEP_MS, () => true, 0);
		expect(radiationManager.rods).toBe(0);

		for (const id of PAID_PART_IDS) grant(id);
		for (let act = 0; act < 40 && radiationManager.rods < TOP_RODS; act++) bot.act(STEP_MS, () => true, 0);
		expect(radiationManager.rods).toBe(TOP_RODS);
	});
});

describe('the shield test', () => {
	const core = (mass: number) => {
		radiationManager.unlocked = true;
		radiationManager.upgradeLevels = { coolant_pumps: 300 };
		radiationManager.rods = TOP_RODS;
		radiationManager.mass = mass;
		radiationManager.setControlRodLevel((SHIELDS.flare_1.cpm * 1.05) / (mass * 10 * radiationManager.enrichmentBonus));
	};

	test('a core that can reach the line holds it for the test, which passes after a minute and is then bought', () => {
		const bot = new GalaxyBot();
		/** A big core, so the burn of the minute stays far under the 5% the lever holds above the line. */
		core(1_000_000);
		gameManager.tick(STEP_MS, true);
		expect(galaxyManager.testing).toBe('flare_1');
		expect(bot.reactorTarget()).toBeGreaterThanOrEqual(SHIELDS.flare_1.cpm);
		expect(radiationManager.ionizeCpm).toBeLessThan(SHIELDS.flare_1.cpm);
		expect(bot.defersIonize()).toBe(true);

		for (let step = 1; step < SHIELD_HOLD_MS / STEP_MS; step++) gameManager.tick(STEP_MS, true);
		expect(galaxyManager.tested).toEqual(['flare_1']);
		gameManager.tick(STEP_MS, true);
		/** The ship's parts need Boron, so Flare shield II goes under test next and the Ionize keeps waiting. */
		expect(galaxyManager.testing).toBe('flare_2');
		expect(bot.defersIonize()).toBe(true);

		currenciesManager.add(COLONISTS, SHIELDS.flare_1.colonists - 1);
		bot.act(STEP_MS, () => true, 0);
		expect(galaxyManager.shields).toEqual([]);
		currenciesManager.add(COLONISTS, 1);
		readyShip();
		expect(galaxyManager.reachable).not.toContain('epsilon_eridani');
		bot.act(STEP_MS, () => true, 0);
		expect(galaxyManager.shields).toEqual(['flare_1']);
		expect(galaxyManager.flight?.to).toBe('epsilon_eridani');
	});

	test('a core whose fuel cannot reach the line keeps the ionization line for its rods, but the Ionize still waits for the test', () => {
		const bot = new GalaxyBot();
		core(100);
		gameManager.tick(STEP_MS, true);
		expect(galaxyManager.testing).toBe('flare_1');
		expect(bot.reactorTarget()).toBe(radiationManager.ionizeCpm);
		expect(bot.defersIonize()).toBe(true);
	});

	test('rods whose ceiling is under the line leave the Ionize and the upgrades to the ionization line', () => {
		const bot = new GalaxyBot();
		core(100);
		radiationManager.rods = TOP_RODS - 1;
		gameManager.tick(STEP_MS, true);
		expect(galaxyManager.testing).toBe('flare_1');
		expect(bot.defersIonize()).toBe(false);
		expect(bot.reactorUpgrade()).toBeNull();
	});
});

describe('the engine', () => {
	const engineOf = () => {
		const engine = new SimulationEngine(buildBenchmarkConfig(profileForm('balanced', 0.5, 7)));
		engine['nextPowerUpTime'] = Infinity;
		return engine;
	};
	const stepOf = (engine: SimulationEngine) => () => engine['tick'](false);
	const countOf = (engine: SimulationEngine, type: SimulationActionType) => engine['state'].actionCounts[type] ?? 0;

	test('a ready ionization waits for the shield test to pass, which is the first thing recorded before the next Ionize', () => {
		const engine = engineOf();
		const step = stepOf(engine);
		const stepMs = engine['config'].tickRate;
		/** A core at the shield's CPM multiplies atoms enough for the bot to protonise twice within the minute, which uses up its prestiges of the window. */
		engine['config'].prestigeStrategy.autoProtonise = false;
		gameManager.totalIonizesAllTime = 1;
		radiationManager.unlocked = true;
		radiationManager.upgradeLevels = { coolant_pumps: 300 };
		radiationManager.rods = TOP_RODS;
		radiationManager.mass = 1_000_000;
		radiationManager.ionizeHold = IONIZE_HOLD_SECONDS;

		let ionizedAt = -1;
		/** Every shield whose element is identified takes its own minute of test first. */
		for (let elapsed = stepMs; elapsed <= 8 * SHIELD_HOLD_MS && ionizedAt < 0; elapsed += stepMs) {
			step();
			if (elapsed === stepMs) {
				expect(radiationManager.ionizeReady).toBe(true);
				expect(radiationManager.ionizeCpm).toBeLessThan(SHIELDS.flare_1.cpm);
				expect(galaxyManager.testing).toBe('flare_1');
			}
			if (countOf(engine, 'ionize') > 0) ionizedAt = elapsed;
		}
		expect(galaxyManager.tested[0]).toBe('flare_1');
		expect(ionizedAt).toBeGreaterThanOrEqual(SHIELD_HOLD_MS);
	});

	test('with the last rods fitted the bot buys the pumps and Fusion Ignition levels the shield needs and passes the test before it Ionizes', () => {
		const engine = engineOf();
		const step = stepOf(engine);
		const stepMs = engine['config'].tickRate;
		engine['config'].prestigeStrategy.autoElectronize = false;
		engine['config'].prestigeStrategy.autoProtonise = false;
		chromaticManager.upgradeLevels = { blue_coolant: 50 };
		gameManager.totalIonizesAllTime = 5;
		currenciesManager.add(ELECTRONS, 1e8);
		radiationManager.unlocked = true;
		radiationManager.rods = TOP_RODS;
		radiationManager.mass = 1_000_000;
		radiationManager.ionizeHold = IONIZE_HOLD_SECONDS;
		expect(radiationManager.maxCpm).toBeLessThan(SHIELDS.flare_1.cpm);

		let ionizedAt = -1;
		let capReachedWith: Record<string, number> | null = null;
		let testedAt = -1;
		for (let elapsed = stepMs; elapsed <= 10 * SHIELD_HOLD_MS && ionizedAt < 0; elapsed += stepMs) {
			step();
			if (capReachedWith === null && radiationManager.maxCpm >= SHIELDS.flare_1.cpm) capReachedWith = radiationManager.upgradeLevels;
			if (testedAt < 0 && galaxyManager.tested.length > 0) testedAt = elapsed;
			if (countOf(engine, 'ionize') > 0) ionizedAt = elapsed;
		}
		/** The cap levels come first: the cheaper upgrades of the ionization line would otherwise be bought in between. */
		expect(capReachedWith).toEqual({ coolant_pumps: 20, fusion_ignition: 9 });
		expect(galaxyManager.tested[0]).toBe('flare_1');
		expect(ionizedAt).toBeGreaterThanOrEqual(testedAt);
	});

	test('while the ship is parked at a colony the sky is out of reach: nothing is observed, discovered, studied or bought for the Cosmos, until the ship is back', () => {
		const engine = engineOf();
		const step = stepOf(engine);
		const stepMs = engine['config'].tickRate;
		gameManager.totalIonizesAllTime = 1;
		currenciesManager.add(STARLIGHT, 1e30);
		readyShip();
		galaxyManager.launch('epsilon_indi', 0);
		gameManager.tick(galaxyManager.flight!.arrivesAt, true);

		for (let elapsed = 0; elapsed < 2 * COSMOS_ACTION_MS; elapsed += stepMs) step();
		expect(galaxyManager.visiting).toBe('epsilon_indi');
		expect(countOf(engine, 'cosmos')).toBe(0);

		galaxyManager.launch('sol', gameManager.clock());
		for (let elapsed = 0; elapsed < 2 * COSMOS_ACTION_MS && countOf(engine, 'cosmos') === 0; elapsed += stepMs) step();
		expect(galaxyManager.visiting).toBeNull();
		expect(countOf(engine, 'cosmos')).toBeGreaterThan(0);
	});
});

describe('body studies', () => {
	test('the cheapest level is bought only when it costs no more than the Cosmos study, never during another, and never below the reserve', () => {
		readyShip();
		galaxyManager.launch('epsilon_indi', 0);
		gameManager.tick(galaxyManager.flight!.arrivesAt, true);
		expect(galaxyManager.foundColony(gameManager.clock())).toBe(true);
		const [body] = galaxyManager.surveyedBodies;
		const cost = bodyStudyCost(body, 0);
		currenciesManager.add(STARLIGHT, cost * 2);
		const bot = new GalaxyBot();

		expect(bot.bodyStudy(0, cost - 1)).toBeNull();
		expect(bot.bodyStudy(0, null)).toBe(body.id);
		expect(bot.bodyStudy(0, cost)).toBe(body.id);
		expect(bot.bodyStudy(cost * 2, null)).toBeNull();

		expect(galaxyManager.study(body.id, gameManager.clock())).toBe(true);
		expect(bot.bodyStudy(0, null)).toBeNull();
	});

	test('the study button is on the system view, so nothing is studied while the ship is away from that star', () => {
		readyShip();
		galaxyManager.launch('epsilon_indi', 0);
		gameManager.tick(galaxyManager.flight!.arrivesAt, true);
		expect(galaxyManager.foundColony(gameManager.clock())).toBe(true);
		currenciesManager.add(STARLIGHT, 1e30);
		const bot = new GalaxyBot();
		expect(bot.bodyStudy(0, null)).not.toBeNull();

		galaxyManager.launch('sol', gameManager.clock());
		expect(bot.bodyStudy(0, null)).toBeNull();
		gameManager.tick(galaxyManager.flight!.arrivesAt, true);
		expect(galaxyManager.home).toBe(true);
		expect(bot.bodyStudy(0, null)).toBeNull();
	});

	test('a ship at Sol hops to the finished colony with the cheapest study, never during a study, stays while one is left and returns when none is', () => {
		readyShip();
		const stars = ['epsilon_indi', 'tau_ceti'];
		galaxyManager.colonies = stars.map(star => ({ at: 0, pieces: COLONY_PIECES.map(() => ({ at: 0, ms: 1 })), settled: true, star }));
		galaxyManager.surveyed = Object.fromEntries(stars.map(star => [star, generateSystem(STARS_BY_ID[star]).bodies.map(({ index }) => index)]));
		currenciesManager.add(STARLIGHT, 1e30);
		const cheapest = galaxyManager.surveyedBodies.reduce((best, body) => (body.starlight < best.starlight ? body : best));
		const bot = new GalaxyBot();
		/** A reserve over all the Starlight keeps the bot from measuring the stars around, which would send it on to them. */
		const act = () => bot.act(STEP_MS, () => true, Infinity);

		galaxyManager.studying = { at: 0, id: cheapest.id };
		expect(bot.bodyStudy(0, null)).toBeNull();
		act();
		expect(galaxyManager.flight).toBeNull();

		galaxyManager.studying = null;
		bot.bodyStudy(1e31, null);
		act();
		expect(galaxyManager.flight).toBeNull();

		expect(bot.bodyStudy(0, null)).toBeNull();
		act();
		expect(galaxyManager.flight?.to).toBe(cheapest.id.split(':')[0]);
		expect(galaxyManager.flight!.arrivesAt).toBe(HOP_MS);
		gameManager.tick(HOP_MS, true);

		expect(bot.bodyStudy(0, null)).toBe(cheapest.id);
		expect(galaxyManager.study(cheapest.id, gameManager.clock())).toBe(true);
		bot.bodyStudy(0, null);
		act();
		expect(galaxyManager.flight).toBeNull();

		bot.bodyStudy(1e31, null);
		act();
		expect(galaxyManager.flight?.to).toBe('sol');
	});
});
