import { beforeEach, describe, expect, test } from 'bun:test';
import { ACHIEVEMENTS } from '#data/achievements.js';
import { bodyStudyCost, COSMOS_OBJECTS_BY_ID, STUDY_MS, studyCost } from '#data/cosmos.js';
import { CurrenciesTypes } from '#data/currencies.js';
import { HINTS } from '#data/hints.js';
import { TOP_RODS } from '#data/rods.js';
import { NEARBY_STARS, starDistance, STARS_BY_ID } from '#data/stars.js';
import {
	CHARTS_NEEDED,
	CHARTS_PART,
	COLONY_COLONISTS,
	COLONY_PIECE_MS,
	COLONY_PIECES,
	colonyPiecePrice,
	DRIVES,
	FIRST_FLIGHT_MS,
	HOP_MS,
	PAID_PART_IDS,
	PAID_PARTS,
	type PaidPartId,
	PART_IDS,
	SHIELD_HOLD_MS,
	SHIELDS,
	SHIPYARD_ELEMENTS,
	STAR_CHART_TARGETS,
	SWEEP_MS,
	tripMs,
} from '#data/starship.js';
import { bearingAt } from '#data/systemLayout.js';
import { generateSystem, passOf } from '#data/systems.js';
import { worldGenerator } from '#data/worldGenerators.js';
import { UPGRADES } from '#data/upgrades.js';
import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
import { IONIZE_HOLD_SECONDS, radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
import { loadSavedState, SAVE_KEY, serializeSaveState, validateAndRepairGameState } from '#helpers/save/saves.js';
import { ELECTRONS_PROTONS_REQUIRED } from '#lib/constants.js';
import type { GalaxyColony, GalaxyState } from '#lib/types/game.js';
import { formatDuration } from '#lib/utils.js';
import { floodReactor, payEveryPart } from '../../../../tests/galaxyFixtures.js';
import { useMemoryStorage } from '../../../../tests/memoryStorage.js';

const storage = useMemoryStorage();
const DRIVE = DRIVES.orion;

const EMPTY: GalaxyState = {
	body: null,
	charts: [],
	colonies: [],
	drives: [],
	flight: null,
	introSeen: false,
	location: 'sol',
	parts: {},
	shields: [],
	studies: {},
	sunFound: [],
	surveyed: {},
	tested: [],
	trip: null,
};
const ALL_ELEMENTS = [...new Set(PAID_PART_IDS.flatMap(id => PAID_PARTS[id].elements))];

beforeEach(() => {
	gameManager.resetAll();
	periodicManager.identified = ALL_ELEMENTS;
});

const price = (id: PaidPartId) => PAID_PARTS[id].price;
const held = (id: PaidPartId) => currenciesManager.getAmount(price(id).currency);
const grant = (id: PaidPartId, times = 1) => currenciesManager.add(price(id).currency, price(id).amount * times);
const buildTelescope = () => {
	grant(CHARTS_PART);
	galaxyManager.pourPart(CHARTS_PART, 1);
};
const chartAll = () => {
	buildTelescope();
	STAR_CHART_TARGETS.forEach(id => galaxyManager.chart(id));
};
const readyShip = () => {
	payEveryPart();
	STAR_CHART_TARGETS.forEach(id => galaxyManager.chart(id));
};

describe('unlock', () => {
	test('needs the shipyard elements both identified', () => {
		periodicManager.identified = [SHIPYARD_ELEMENTS[0]];
		expect(galaxyManager.unlocked).toBe(false);
		periodicManager.identified = ALL_ELEMENTS.filter(z => !SHIPYARD_ELEMENTS.includes(z));
		expect(galaxyManager.unlocked).toBe(false);
		periodicManager.identified = [...SHIPYARD_ELEMENTS];
		expect(galaxyManager.unlocked).toBe(true);
	});

	test('a locked shipyard takes no payment', () => {
		periodicManager.identified = ALL_ELEMENTS.filter(z => z !== SHIPYARD_ELEMENTS[0]);
		grant('pulse');
		expect(galaxyManager.pourPart('pulse', 1)).toBe(0);
		expect(held('pulse')).toBe(price('pulse').amount);
		expect(galaxyManager.getState()).toEqual(EMPTY);
	});
});

describe('pourPart', () => {
	test.each(PAID_PART_IDS)('%s refuses payment until each of its own elements is identified', id => {
		const { elements } = PAID_PARTS[id];
		grant(id);
		for (const missing of elements) {
			periodicManager.identified = [...new Set([...SHIPYARD_ELEMENTS, ...elements])].filter(z => z !== missing);
			expect(galaxyManager.pourPart(id, 1)).toBe(0);
			expect(held(id)).toBe(price(id).amount);
			expect(galaxyManager.parts[id]).toBeUndefined();
		}
		periodicManager.identified = [...new Set([...SHIPYARD_ELEMENTS, ...elements])];
		expect(galaxyManager.pourPart(id, 1)).toBe(1);
	});

	test('pays the asked fraction of the price, then only the remainder, then nothing', () => {
		grant('pulse');
		const { amount } = price('pulse');
		expect(galaxyManager.pourPart('pulse', 0.5)).toBe(0.5);
		expect(held('pulse')).toBe(amount / 2);
		expect(galaxyManager.progress.pulse).toBe(0.5);
		expect(galaxyManager.pourPart('pulse', 1)).toBe(0.5);
		expect(held('pulse')).toBe(0);
		expect(galaxyManager.progress.pulse).toBe(1);
		grant('pulse');
		expect(galaxyManager.pourPart('pulse', 1)).toBe(0);
		expect(held('pulse')).toBe(amount);
	});

	test('pays what is held when that is less than asked, and refuses fractions that are not positive', () => {
		const { amount } = price('rtg');
		grant('rtg', 0.1);
		expect(galaxyManager.pourPart('rtg', 1)).toBeCloseTo(0.1);
		expect(held('rtg')).toBe(0);
		expect(galaxyManager.progress.rtg).toBeCloseTo(0.1);
		grant('rtg');
		expect(galaxyManager.pourPart('rtg', 0)).toBe(0);
		expect(galaxyManager.pourPart('rtg', -1)).toBe(0);
		expect(galaxyManager.pourPart('rtg', Number.NaN)).toBe(0);
		expect(held('rtg')).toBe(amount);
	});

	test('a part poured in uneven fractions ends exactly on its price', () => {
		for (const id of PAID_PART_IDS) {
			grant(id, 2);
			galaxyManager.pourPart(id, 0.3);
			galaxyManager.pourPart(id, 0.1);
			galaxyManager.pourPart(id, 1);
			expect(galaxyManager.parts[id]).toBe(price(id).amount);
			expect(galaxyManager.progress[id]).toBe(1);
		}
	});

	test.each(PAID_PART_IDS)('%s spends its own currency and no other', id => {
		for (const part of PAID_PART_IDS) grant(part);
		const before = Object.values(CurrenciesTypes).map(currency => currenciesManager.getAmount(currency));
		galaxyManager.pourPart(id, 0.5);
		Object.values(CurrenciesTypes).forEach((currency, i) => {
			expect(currenciesManager.getAmount(currency)).toBe(currency === price(id).currency ? before[i] - price(id).amount / 2 : before[i]);
		});
		for (const part of PAID_PART_IDS) expect(galaxyManager.parts[part]).toBe(part === id ? price(id).amount / 2 : undefined);
	});
});

describe('chart', () => {
	test('is refused until the telescope is fully built, then accepted', () => {
		expect(galaxyManager.chart(STAR_CHART_TARGETS[0])).toBe(false);
		grant(CHARTS_PART);
		galaxyManager.pourPart(CHARTS_PART, 0.9);
		expect(galaxyManager.chart(STAR_CHART_TARGETS[0])).toBe(false);
		expect(galaxyManager.charts).toEqual([]);
		galaxyManager.pourPart(CHARTS_PART, 1);
		expect(galaxyManager.chart(STAR_CHART_TARGETS[0])).toBe(true);
		expect(galaxyManager.charts).toEqual([STAR_CHART_TARGETS[0]]);
	});

	test('takes each target once and refuses a repeat', () => {
		buildTelescope();
		STAR_CHART_TARGETS.forEach((id, i) => {
			expect(galaxyManager.chart(id)).toBe(true);
			expect(galaxyManager.progress.charts).toBe((i + 1) / CHARTS_NEEDED);
			expect(galaxyManager.chart(id)).toBe(false);
		});
		expect(galaxyManager.charts).toEqual([...STAR_CHART_TARGETS]);
	});

	test('refuses an id outside the chart targets', () => {
		buildTelescope();
		for (const id of ['sol', 'wolf_359', 'dev-123', '']) expect(galaxyManager.chart(id)).toBe(false);
		expect(galaxyManager.charts).toEqual([]);
	});

	test('nextChart walks the targets in order and skips one measured out of order', () => {
		buildTelescope();
		expect(galaxyManager.nextChart).toBe(STAR_CHART_TARGETS[0]);
		galaxyManager.chart(STAR_CHART_TARGETS[1]);
		expect(galaxyManager.nextChart).toBe(STAR_CHART_TARGETS[0]);
		galaxyManager.chart(STAR_CHART_TARGETS[0]);
		expect(galaxyManager.nextChart).toBe(STAR_CHART_TARGETS[2]);
		STAR_CHART_TARGETS.forEach(id => galaxyManager.chart(id));
		expect(galaxyManager.nextChart).toBeNull();
	});
});

describe('shipReady', () => {
	test('only once every paid part and the charts are all complete', () => {
		expect(PART_IDS.every(id => galaxyManager.progress[id] === 0)).toBe(true);
		for (const id of PAID_PART_IDS) {
			grant(id);
			galaxyManager.pourPart(id, 1);
			expect(galaxyManager.shipReady).toBe(false);
		}
		for (const id of STAR_CHART_TARGETS.slice(0, 5)) galaxyManager.chart(id);
		expect(galaxyManager.shipReady).toBe(false);
		galaxyManager.chart(STAR_CHART_TARGETS[5]);
		expect(galaxyManager.shipReady).toBe(true);
	});

	test.each(PAID_PART_IDS.filter(id => id !== CHARTS_PART))('stays false with the charts done and %s half paid', half => {
		chartAll();
		for (const id of PAID_PART_IDS) {
			grant(id);
			galaxyManager.pourPart(id, id === half ? 0.5 : 1);
		}
		expect(galaxyManager.progress[half]).toBe(0.5);
		expect(galaxyManager.shipReady).toBe(false);
	});
});

const T = 1_700_000_000_000;
const DAY = 86_400_000;
const YEAR = 365 * DAY;

describe('reachable', () => {
	test('is empty before the charts, then the two Sun-like targets in catalogue order', () => {
		expect(galaxyManager.reachable).toEqual([]);
		chartAll();
		expect(galaxyManager.reachable).toEqual(['epsilon_indi', 'tau_ceti']);
		expect(NEARBY_STARS.map(star => star.id).filter(id => galaxyManager.reachable.includes(id))).toEqual(galaxyManager.reachable);
	});

	describe('from the ship', () => {
		/** Epsilon Indi is 14.1 ly from Epsilon Eridani, which is 5.5 ly from Tau Ceti. */
		const parkAt = (star: string) => {
			readyShip();
			galaxyManager.shields = ['flare_1'];
			galaxyManager.location = star;
		};

		test('a star past the drive reach of the ship is refused, Sol and a star within reach are not', () => {
			expect(starDistance('epsilon_indi', 'epsilon_eridani')).toBeGreaterThan(DRIVE.reach);
			parkAt('epsilon_indi');
			expect(galaxyManager.canLaunch('epsilon_eridani')).toBe(false);
			expect(galaxyManager.launch('epsilon_eridani', T)).toBe(false);
			expect(galaxyManager.canLaunch('tau_ceti')).toBe(true);
			expect(galaxyManager.canLaunch('sol')).toBe(true);
			parkAt('tau_ceti');
			expect(galaxyManager.canLaunch('epsilon_eridani')).toBe(true);
		});

		test('a colony star stays a hop away from beyond the drive reach', () => {
			parkAt('epsilon_indi');
			galaxyManager.colonies = [{ at: T, pieces: [], settled: false, star: 'epsilon_eridani' }];
			expect(galaxyManager.canLaunch('epsilon_eridani')).toBe(true);
			expect(galaxyManager.flightTime('epsilon_eridani')).toBe(HOP_MS);
		});
	});
});

describe('visiting', () => {
	test('is the star the ship is parked at, null at Sol and during any flight, a flight from a colony star included', () => {
		readyShip();
		expect(galaxyManager.visiting).toBeNull();
		galaxyManager.launch('tau_ceti', T);
		expect(galaxyManager.visiting).toBeNull();
		galaxyManager.tick(T + FIRST_FLIGHT_MS);
		expect(galaxyManager.visiting).toBe('tau_ceti');
		galaxyManager.foundColony(T + FIRST_FLIGHT_MS);
		galaxyManager.launch('sol', T + FIRST_FLIGHT_MS);
		expect(galaxyManager.visiting).toBeNull();
		galaxyManager.tick(T + FIRST_FLIGHT_MS + HOP_MS);
		expect(galaxyManager.visiting).toBeNull();
	});

	test('a load with a location and no flight shows that star', () => {
		galaxyManager.loadState({ ...EMPTY, charts: [...STAR_CHART_TARGETS], location: 'tau_ceti' });
		expect(galaxyManager.visiting).toBe('tau_ceti');
	});
});

describe('flight', () => {
	test('launch is refused until the ship is ready, and a ready ship takes exactly the first flight time', () => {
		chartAll();
		expect(galaxyManager.launch('tau_ceti', T)).toBe(false);
		expect(galaxyManager.flight).toBeNull();
		readyShip();
		expect(galaxyManager.launch('tau_ceti', T)).toBe(true);
		expect(galaxyManager.flight).toEqual({ arrivesAt: T + FIRST_FLIGHT_MS, departedAt: T, from: 'sol', to: 'tau_ceti' });
	});

	test('lands on the tick that reaches arrivesAt, not before', () => {
		readyShip();
		galaxyManager.launch('tau_ceti', T);
		galaxyManager.tick(T + FIRST_FLIGHT_MS - 1);
		expect(galaxyManager.flight).not.toBeNull();
		expect(galaxyManager.location).toBe('sol');
		expect(galaxyManager.landed).toBeNull();
		galaxyManager.tick(T + FIRST_FLIGHT_MS);
		expect(galaxyManager.location).toBe('tau_ceti');
		expect(galaxyManager.flight).toBeNull();
		expect(galaxyManager.landed).toEqual({ at: T + FIRST_FLIGHT_MS, star: 'tau_ceti' });
	});

	test('a flight that ends while the game is closed lands on the first tick after the load, a load never lands it', () => {
		readyShip();
		galaxyManager.launch('tau_ceti', T);
		const state = structuredClone(galaxyManager.getState());
		gameManager.resetAll();
		galaxyManager.loadState(state);
		expect(galaxyManager.flight).toEqual(state.flight);
		expect(galaxyManager.landed).toBeNull();
		galaxyManager.tick(T + 2 * DAY);
		expect(galaxyManager.location).toBe('tau_ceti');
		expect(galaxyManager.landed).toEqual({ at: T + FIRST_FLIGHT_MS, star: 'tau_ceti' });
	});

	test('a clock set back restarts the flight at the new time with the same duration', () => {
		readyShip();
		galaxyManager.launch('tau_ceti', T);
		const back = T - DAY;
		galaxyManager.tick(back);
		expect(galaxyManager.flight).toEqual({ arrivesAt: back + FIRST_FLIGHT_MS, departedAt: back, from: 'sol', to: 'tau_ceti' });
		galaxyManager.tick(back + FIRST_FLIGHT_MS - 1);
		expect(galaxyManager.location).toBe('sol');
		galaxyManager.tick(back + FIRST_FLIGHT_MS);
		expect(galaxyManager.location).toBe('tau_ceti');
		expect(galaxyManager.flight).toBeNull();
	});

	test('refuses a hot star, an unknown id, the current location and a second launch under way', () => {
		readyShip();
		for (const id of ['sirius', 'barnards_star', 'unknown', '']) {
			expect(galaxyManager.canLaunch(id)).toBe(false);
			expect(galaxyManager.launch(id, T)).toBe(false);
		}
		expect(galaxyManager.launch('sol', T)).toBe(false);
		expect(galaxyManager.flight).toBeNull();
		expect(galaxyManager.launch('tau_ceti', T)).toBe(true);
		const flight = galaxyManager.flight;
		expect(galaxyManager.launch('epsilon_indi', T + 1)).toBe(false);
		expect(galaxyManager.launch('sol', T + 1)).toBe(false);
		expect(galaxyManager.flight).toBe(flight);
	});

	function landAtTauCeti() {
		readyShip();
		galaxyManager.launch('tau_ceti', T);
		galaxyManager.tick(T + FIRST_FLIGHT_MS);
	}

	test('from Tau Ceti the jump home takes HOP_MS whatever the distance', () => {
		landAtTauCeti();
		expect(galaxyManager.canLaunch('tau_ceti')).toBe(false);
		expect(galaxyManager.flightTime('sol')).toBe(HOP_MS);
		expect(galaxyManager.launch('sol', T + DAY)).toBe(true);
		expect(galaxyManager.flight).toEqual({ arrivesAt: T + DAY + HOP_MS, departedAt: T + DAY, from: 'tau_ceti', to: 'sol' });
	});

	test('from Tau Ceti to Epsilon Indi takes the distance at the drive speed', () => {
		landAtTauCeti();
		const ms = Math.round(DRIVE.msPerLy * starDistance('tau_ceti', 'epsilon_indi'));
		expect(galaxyManager.flightTime('epsilon_indi')).toBe(ms);
		expect(galaxyManager.launch('epsilon_indi', T + DAY)).toBe(true);
		expect(galaxyManager.flight?.arrivesAt).toBe(T + DAY + ms);
	});

	test('home is false under way and away, true again after the jump home', () => {
		readyShip();
		expect(galaxyManager.home).toBe(true);
		galaxyManager.launch('tau_ceti', T);
		expect(galaxyManager.home).toBe(false);
		galaxyManager.tick(T + FIRST_FLIGHT_MS);
		expect(galaxyManager.home).toBe(false);
		galaxyManager.launch('sol', T + DAY);
		galaxyManager.tick(T + DAY + HOP_MS);
		expect(galaxyManager.location).toBe('sol');
		expect(galaxyManager.home).toBe(true);
	});

	test('the game tick lands the flight from the game clock', () => {
		readyShip();
		galaxyManager.launch('tau_ceti', T);
		const arrivesAt = galaxyManager.flight!.arrivesAt;
		const clock = gameManager.clock;
		try {
			gameManager.clock = () => arrivesAt;
			gameManager.tick(1000, true, true);
		} finally {
			gameManager.clock = clock;
		}
		expect(galaxyManager.location).toBe('tau_ceti');
		expect(galaxyManager.landed?.star).toBe('tau_ceti');
	});

	test('a flight and a location survive every prestige layer', () => {
		readyShip();
		galaxyManager.launch('tau_ceti', T);
		const state = structuredClone(galaxyManager.getState());
		gameManager.resetLayer(4);
		expect(galaxyManager.getState()).toEqual(state);
	});

	test('the launch hint waits for a finished ship and is done once the ship has left', () => {
		const hint = HINTS.find(({ id }) => id === 'map:launch')!;
		expect(hint.show!()).toBe(false);
		readyShip();
		expect(hint.show!()).toBe(true);
		expect(hint.done!()).toBe(false);
		galaxyManager.launch('tau_ceti', T);
		expect(hint.done!()).toBe(true);
	});

	test('the map hint waits for a measured star and is done once the map is open', () => {
		const hint = HINTS.find(({ id }) => id === 'cosmos:map')!;
		expect(hint.show!()).toBe(false);
		buildTelescope();
		expect(hint.show!()).toBe(false);
		galaxyManager.chart(STAR_CHART_TARGETS[0]);
		expect(hint.show!()).toBe(true);
		expect(hint.done!()).toBe(false);
		try {
			realmManager.openMap();
			expect(hint.done!()).toBe(true);
		} finally {
			realmManager.cosmosPanel = null;
			realmManager.cosmosOpen = false;
		}
	});
});

const CETI = generateSystem(STARS_BY_ID.tau_ceti);
const INDI = generateSystem(STARS_BY_ID.epsilon_indi);
const INNER_BELT = CETI.bodies.findIndex(({ deep, kind }) => kind === 'belt' && !deep);
const OUTER_BELT = CETI.bodies.findIndex(({ deep, kind }) => kind === 'belt' && deep);
const ASTEROID = CETI.bodies.findIndex(({ kind, revealedBy }) => kind === 'asteroid' && revealedBy === INNER_BELT);
const DWARF = CETI.bodies.findIndex(({ revealedBy }) => revealedBy === OUTER_BELT);
const COMET = CETI.bodies.findIndex(({ kind }) => kind === 'comet');
const NOTHING = { detected: [], located: [] };
const PIECE = COLONY_PIECE_MS;
const LAST_PIECE = COLONY_PIECES.length;
const PIECES_PRICE = COLONY_PIECES.reduce((sum, { price }) => sum + price.amount, 0);
const colonists = () => currenciesManager.getAmount(CurrenciesTypes.COLONISTS);
const earned = () => currenciesManager.getEarnedAllTime(CurrenciesTypes.COLONISTS);
const starlight = (times = 1) => currenciesManager.add(CurrenciesTypes.STARLIGHT, PIECES_PRICE * times);

/** Flies from where the ship is to `star`, lands at clock time `at` and founds the colony. */
function landAndFound(star: string, at: number) {
	if (!galaxyManager.shipReady) readyShip();
	galaxyManager.launch(star, at - galaxyManager.flightTime(star));
	galaxyManager.tick(at);
	return galaxyManager.foundColony(at);
}

/** Ticks the clock and pays the pieces of the colony the ship is at one after the other from `start`. Returns when the last one is ready. */
function buildAll(start: number) {
	COLONY_PIECES.forEach((_, i) => {
		galaxyManager.tick(start + i * PIECE);
		expect(galaxyManager.buildPiece(start + i * PIECE)).toBe(true);
	});
	return start + LAST_PIECE * PIECE;
}

/** Founds both colonies, builds the pieces of `first`, hops to `second` and builds its pieces. Returns when each colony is ready. */
function colonizeBoth(first: string, second: string) {
	starlight(2);
	landAndFound('tau_ceti', T);
	landAndFound('epsilon_indi', T + DAY);
	const start = T + 2 * DAY;
	if (galaxyManager.location !== first) {
		galaxyManager.launch(first, start - HOP_MS);
		galaxyManager.tick(start);
	}
	const firstReady = buildAll(start);
	const lastPurchase = firstReady - PIECE;
	galaxyManager.launch(second, lastPurchase);
	galaxyManager.tick(lastPurchase + HOP_MS);
	return [firstReady, buildAll(lastPurchase + HOP_MS)];
}

/** Founds a colony with its station paid and returns when the station's beam has located every planet and the inner belt (two turns). */
function stationed(star = 'tau_ceti', at = T) {
	landAndFound(star, at);
	starlight();
	galaxyManager.buildPiece(at);
	return at + PIECE + 2 * SWEEP_MS;
}

/** Sends the ship to each located signal in turn from clock time `now` and surveys it. Returns the clock time at the end. */
function surveyLocated(now: number) {
	while (galaxyManager.signals(now).located.length > 0) {
		const [next] = galaxyManager.signals(now).located;
		expect(galaxyManager.sendShip(next, now)).toBe(true);
		now = galaxyManager.trip!.arrivesAt;
		galaxyManager.tick(now);
		expect(galaxyManager.survey(next)).toBe(true);
	}
	return now;
}

const FLARE = SHIELDS.flare_1;
const HOLD = SHIELD_HOLD_MS / 1000;

/** One game second per tick, the clock stays put because the hold only counts tick time. */
const hold = (seconds: number) => {
	for (let i = 0; i < seconds; i++) galaxyManager.tick(T, 1000);
};
const pass = () => {
	galaxyManager.tested = ['flare_1'];
	currenciesManager.add(CurrenciesTypes.COLONISTS, FLARE.colonists);
};

describe('colonies', () => {
	test('founding is refused at Sol, in a flight and twice at one star, and settles the colony world once landed', () => {
		readyShip();
		expect(galaxyManager.foundColony(T)).toBe(false);
		galaxyManager.launch('tau_ceti', T);
		galaxyManager.tick(T + FIRST_FLIGHT_MS);
		galaxyManager.launch('sol', T + FIRST_FLIGHT_MS);
		expect(galaxyManager.foundColony(T + FIRST_FLIGHT_MS)).toBe(false);
		galaxyManager.tick(T + FIRST_FLIGHT_MS + HOP_MS);
		expect(galaxyManager.colonies).toEqual([]);
		expect(colonists()).toBe(0);

		expect(landAndFound('tau_ceti', T + 2 * DAY)).toBe(true);
		expect(galaxyManager.colonies).toEqual([{ at: T + 2 * DAY, pieces: [], settled: false, star: 'tau_ceti' }]);
		expect(galaxyManager.surveyed).toEqual({ tau_ceti: [2] });
		expect(colonists()).toBe(CETI.bodies[2].colonists);
		expect(galaxyManager.systems).toBe(0);
		expect(galaxyManager.foundColony(T + 3 * DAY)).toBe(false);
		expect(galaxyManager.colonies).toHaveLength(1);
		expect(colonists()).toBe(CETI.bodies[2].colonists);
	});

	test('a colony makes its star a home, a hop from Sol both ways', () => {
		readyShip();
		expect(galaxyManager.flightTime('tau_ceti')).toBe(FIRST_FLIGHT_MS);
		landAndFound('tau_ceti', T);
		expect(galaxyManager.flightTime('sol')).toBe(HOP_MS);
		expect(galaxyManager.flightTime('epsilon_indi')).toBe(Math.round(DRIVE.msPerLy * starDistance('tau_ceti', 'epsilon_indi')));
		galaxyManager.launch('sol', T);
		galaxyManager.tick(T + HOP_MS);
		expect(galaxyManager.flightTime('tau_ceti')).toBe(HOP_MS);
	});

	describe('buildPiece', () => {
		test('is refused without a colony', () => {
			readyShip();
			starlight();
			expect(galaxyManager.buildPiece(T)).toBe(false);
			galaxyManager.launch('tau_ceti', T);
			galaxyManager.tick(T + FIRST_FLIGHT_MS);
			expect(galaxyManager.buildPiece(T + FIRST_FLIGHT_MS)).toBe(false);
			expect(currenciesManager.getAmount(CurrenciesTypes.STARLIGHT)).toBe(PIECES_PRICE);
		});

		test('removes exactly the price of the piece, and takes it only with enough Starlight', () => {
			landAndFound('tau_ceti', T);
			const { amount } = COLONY_PIECES[0].price;
			currenciesManager.add(CurrenciesTypes.STARLIGHT, amount - 1);
			expect(galaxyManager.buildPiece(T)).toBe(false);
			expect(currenciesManager.getAmount(CurrenciesTypes.STARLIGHT)).toBe(amount - 1);
			expect(galaxyManager.colonies[0].pieces).toEqual([]);
			currenciesManager.add(CurrenciesTypes.STARLIGHT, 1 + 5);
			expect(galaxyManager.buildPiece(T)).toBe(true);
			expect(currenciesManager.getAmount(CurrenciesTypes.STARLIGHT)).toBe(5);
		});

		test('pays each piece at its own price', () => {
			landAndFound('tau_ceti', T);
			starlight();
			COLONY_PIECES.forEach(({ price }, i) => {
				const before = currenciesManager.getAmount(CurrenciesTypes.STARLIGHT);
				expect(galaxyManager.buildPiece(T + i * PIECE)).toBe(true);
				expect(currenciesManager.getAmount(CurrenciesTypes.STARLIGHT)).toBe(before - price.amount);
			});
		});

		test('waits for the previous piece, and a piece bought late starts when it is bought', () => {
			landAndFound('tau_ceti', T);
			starlight();
			expect(galaxyManager.buildPiece(T)).toBe(true);
			expect(galaxyManager.colonies[0].pieces).toEqual([{ at: T, ms: PIECE }]);
			const left = currenciesManager.getAmount(CurrenciesTypes.STARLIGHT);
			expect(galaxyManager.buildPiece(T + PIECE - 1)).toBe(false);
			expect(currenciesManager.getAmount(CurrenciesTypes.STARLIGHT)).toBe(left);
			expect(galaxyManager.buildPiece(T + PIECE + DAY)).toBe(true);
			expect(galaxyManager.colonies[0].pieces).toEqual([
				{ at: T, ms: PIECE },
				{ at: T + PIECE + DAY, ms: PIECE },
			]);
		});

		test('is refused during a flight, with the Starlight kept', () => {
			landAndFound('tau_ceti', T);
			starlight();
			galaxyManager.launch('sol', T + 1);
			expect(galaxyManager.buildPiece(T + 2)).toBe(false);
			expect(currenciesManager.getAmount(CurrenciesTypes.STARLIGHT)).toBe(PIECES_PRICE);
			expect(galaxyManager.colonies[0].pieces).toEqual([]);
		});

		test('a clock set back restarts the piece at the new time with the duration it was bought with', () => {
			landAndFound('tau_ceti', T);
			starlight();
			galaxyManager.buildPiece(T);
			const back = T - YEAR;
			galaxyManager.tick(back);
			expect(galaxyManager.colonies[0].pieces).toEqual([{ at: back, ms: PIECE }]);
			expect(galaxyManager.colonyBuilt('tau_ceti', back + PIECE - 1)).toBe(0);
			expect(galaxyManager.colonyBuilt('tau_ceti', back + PIECE)).toBe(1);
			expect(galaxyManager.buildPiece(back + PIECE)).toBe(true);
		});

		test('a clock set back moves the founding too, so the next colony never looks earlier than this one', () => {
			landAndFound('tau_ceti', T);
			galaxyManager.tick(T - YEAR);
			expect(galaxyManager.colonies[0].at).toBe(T - YEAR);
		});

		test('a loaded piece that starts in the far future restarts on the first tick', () => {
			galaxyManager.loadState({ ...EMPTY, charts: [...STAR_CHART_TARGETS], colonies: [{ at: T, pieces: [{ at: 1e15, ms: PIECE }], settled: false, star: 'tau_ceti' }] });
			expect(galaxyManager.colonies[0].pieces).toEqual([{ at: 1e15, ms: PIECE }]);
			galaxyManager.tick(T);
			expect(galaxyManager.colonies[0].pieces).toEqual([{ at: T, ms: PIECE }]);
		});

		test('is refused after the last piece', () => {
			landAndFound('tau_ceti', T);
			starlight(2);
			const last = buildAll(T);
			const left = currenciesManager.getAmount(CurrenciesTypes.STARLIGHT);
			expect(galaxyManager.buildPiece(last + DAY)).toBe(false);
			expect(currenciesManager.getAmount(CurrenciesTypes.STARLIGHT)).toBe(left);
			expect(galaxyManager.colonies[0].pieces).toHaveLength(LAST_PIECE);
		});
	});

	test('colonyBuilt counts a piece from the clock time it is ready', () => {
		landAndFound('tau_ceti', T);
		starlight();
		galaxyManager.buildPiece(T);
		expect([galaxyManager.colonyBuilt('tau_ceti', T + PIECE - 1), galaxyManager.colonyBuilt('tau_ceti', T + PIECE)]).toEqual([0, 1]);
		galaxyManager.buildPiece(T + PIECE);
		expect(galaxyManager.colonyBuilt('tau_ceti', T + 2 * PIECE - 1)).toBe(1);
		expect(galaxyManager.colonyBuilt('tau_ceti', T + 2 * PIECE)).toBe(2);
		expect(galaxyManager.colonyBuilt('epsilon_indi', T + DAY)).toBe(0);
	});

	test('pieceFractions gives 1 for a ready piece, the running share for the one building and 0 for the unpaid ones', () => {
		expect(galaxyManager.pieceFractions('tau_ceti', T)).toEqual([0, 0, 0, 0]);
		landAndFound('tau_ceti', T);
		starlight();
		expect(galaxyManager.pieceFractions('tau_ceti', T)).toEqual([0, 0, 0, 0]);
		galaxyManager.buildPiece(T);
		expect(galaxyManager.pieceFractions('tau_ceti', T + PIECE / 2)).toEqual([0.5, 0, 0, 0]);
		expect(galaxyManager.pieceFractions('tau_ceti', T + PIECE)).toEqual([1, 0, 0, 0]);
		for (let i = 1; i < LAST_PIECE; i++) expect(galaxyManager.buildPiece(T + i * PIECE)).toBe(true);
		expect(galaxyManager.pieceFractions('tau_ceti', T + 3 * PIECE + PIECE / 2)).toEqual([1, 1, 1, 0.5]);
		expect(galaxyManager.pieceFractions('tau_ceti', T + 4 * PIECE)).toEqual([1, 1, 1, 1]);
		expect(galaxyManager.pieceFractions('epsilon_indi', T + DAY)).toEqual([0, 0, 0, 0]);
	});

	test('pieceFractions stays within 0 and 1 when the clock is set back', () => {
		landAndFound('tau_ceti', T);
		starlight();
		galaxyManager.buildPiece(T);
		expect(galaxyManager.pieceFractions('tau_ceti', T - YEAR)).toEqual([0, 0, 0, 0]);
		expect(galaxyManager.pieceFractions('tau_ceti', T + YEAR)).toEqual([1, 0, 0, 0]);
	});

	const STATION_HEARS = [0, 1, 3, INNER_BELT];

	test('nothing is found until the station is ready, then its beam detects each planet and the inner belt and locates them a turn later', () => {
		landAndFound('tau_ceti', T);
		expect(galaxyManager.signals(T + DAY)).toEqual(NOTHING);
		starlight();
		galaxyManager.buildPiece(T);
		const start = T + PIECE;
		expect(galaxyManager.signals(start - 1)).toEqual(NOTHING);
		expect(galaxyManager.signals(start + 2 * SWEEP_MS)).toEqual({ detected: [], located: STATION_HEARS });
		for (const index of STATION_HEARS) {
			const detected = galaxyManager.detectedAt('tau_ceti', index)!;
			const located = galaxyManager.locatedAt('tau_ceti', index)!;
			expect(located - detected).toBeGreaterThan(0);
			expect(located - detected).toBeLessThanOrEqual(2 * SWEEP_MS);
			expect(detected).toBeGreaterThanOrEqual(start);
			expect(detected).toBeLessThan(start + SWEEP_MS);
			expect(galaxyManager.signals(detected - 1).detected).not.toContain(index);
			expect(galaxyManager.signals(detected).detected).toContain(index);
			expect(galaxyManager.signals(located - 1).located).not.toContain(index);
			expect(galaxyManager.signals(located).located).toContain(index);
			expect(galaxyManager.signals(located).detected).not.toContain(index);
		}
	});

	test('bodies are detected in the order of their bearings', () => {
		stationed();
		const start = galaxyManager.passStart('tau_ceti', 1)!;
		const byBearing = [...STATION_HEARS].sort((a, b) => bearingAt(CETI, a, start) - bearingAt(CETI, b, start));
		const byTime = [...STATION_HEARS].sort((a, b) => galaxyManager.detectedAt('tau_ceti', a)! - galaxyManager.detectedAt('tau_ceti', b)!);
		expect(byTime).toEqual(byBearing);
	});

	test('a detected body is a direction only: the ship is refused until the next crossing locates it', () => {
		stationed();
		const [first] = [...STATION_HEARS].sort((a, b) => galaxyManager.locatedAt('tau_ceti', a)! - galaxyManager.locatedAt('tau_ceti', b)!);
		const detected = galaxyManager.detectedAt('tau_ceti', first)!;
		const located = galaxyManager.locatedAt('tau_ceti', first)!;
		expect(galaxyManager.sendShip(first, detected)).toBe(false);
		expect(galaxyManager.sendShip(first, located - 1)).toBe(false);
		expect(galaxyManager.sendShip(first, located)).toBe(true);
	});

	test('the second sweep starts when the deep scan is launched and hears the moons, the asteroids, the outer belt, its dwarf and the comets', () => {
		landAndFound('tau_ceti', T);
		starlight();
		const last = buildAll(T);
		const faint = CETI.bodies.filter(body => passOf(body) === 2).map(({ index }) => index);
		expect(faint).toEqual(expect.arrayContaining([4, ASTEROID, OUTER_BELT, DWARF, COMET]));
		expect(galaxyManager.passStart('tau_ceti', 2)).toBeNull();
		const idle = galaxyManager.signals(last + DAY);
		expect([...idle.detected, ...idle.located].filter(index => faint.includes(index))).toEqual([]);
		galaxyManager.tick(last + DAY);
		const launch = surveyLocated(last + DAY);
		expect(galaxyManager.startDeepScan(launch)).toBe(true);
		expect(galaxyManager.passStart('tau_ceti', 2)).toBe(launch);
		const before = galaxyManager.signals(launch - 1);
		expect([...before.detected, ...before.located].filter(index => faint.includes(index))).toEqual([]);
		const after = galaxyManager.signals(launch + 4 * SWEEP_MS);
		expect(after.located.filter(index => faint.includes(index))).toEqual(faint);
		expect(after.detected).toEqual([]);
		for (const index of faint) expect(galaxyManager.detectedAt('tau_ceti', index)).toBeGreaterThanOrEqual(launch);
	});

	test('the deep scan needs the mast, every planet surveyed and no earlier launch, and only starts at the colony the ship is parked at', () => {
		landAndFound('tau_ceti', T);
		starlight();
		galaxyManager.buildPiece(T);
		const heard = Math.max(...STATION_HEARS.map(index => galaxyManager.locatedAt('tau_ceti', index)!));
		expect(galaxyManager.deepScanReady('tau_ceti', heard)).toBe(false);
		for (let i = 1; i < LAST_PIECE; i++) expect(galaxyManager.buildPiece(T + i * PIECE)).toBe(true);
		const built = T + LAST_PIECE * PIECE;
		galaxyManager.tick(built);
		expect(built).toBeGreaterThan(heard);
		expect(galaxyManager.deepScanReady('tau_ceti', built)).toBe(false);
		expect(galaxyManager.startDeepScan(built)).toBe(false);
		const last = surveyLocated(built);
		expect(galaxyManager.deepScanReady('epsilon_indi', last)).toBe(false);
		expect(galaxyManager.deepScanReady('tau_ceti', last)).toBe(true);
		galaxyManager.launch('sol', last);
		expect(galaxyManager.startDeepScan(last)).toBe(false);
		galaxyManager.tick(last + DAY);
		expect(galaxyManager.startDeepScan(last + DAY)).toBe(false);
		galaxyManager.launch('tau_ceti', last + DAY);
		galaxyManager.tick(last + 2 * DAY);
		expect(galaxyManager.startDeepScan(last + 2 * DAY)).toBe(true);
		expect(galaxyManager.colonies[0].deepScanAt).toBe(last + 2 * DAY);
		expect(galaxyManager.deepScanReady('tau_ceti', last + 3 * DAY)).toBe(false);
		expect(galaxyManager.startDeepScan(last + 3 * DAY)).toBe(false);
		expect(galaxyManager.colonies[0].deepScanAt).toBe(last + 2 * DAY);
	});

	test('the deep scan waits for the last planet to be located even once the mast is ready', () => {
		const pieces = COLONY_PIECES.map(() => ({ at: T, ms: PIECE }));
		galaxyManager.loadState({
			...EMPTY,
			charts: [...STAR_CHART_TARGETS],
			colonies: [{ at: T, pieces, settled: false, star: 'tau_ceti' }],
			location: 'tau_ceti',
			surveyed: { tau_ceti: [CETI.colony, ...STATION_HEARS] },
		});
		const planets = Math.max(...STATION_HEARS.map(index => galaxyManager.locatedAt('tau_ceti', index)!));
		expect(planets).toBeGreaterThan(T + PIECE);
		expect(galaxyManager.deepScanReady('tau_ceti', planets - 1)).toBe(false);
		expect(galaxyManager.deepScanReady('tau_ceti', planets)).toBe(true);
	});

	test('a beam turns until every body it hears is located, then stops', () => {
		stationed();
		const start = galaxyManager.passStart('tau_ceti', 1)!;
		const done = Math.max(...STATION_HEARS.map(index => galaxyManager.locatedAt('tau_ceti', index)!));
		expect(galaxyManager.beams('tau_ceti', start - 1)).toEqual([]);
		expect(galaxyManager.beams('tau_ceti', start)).toEqual([start]);
		expect(galaxyManager.beams('tau_ceti', done - 1)).toEqual([start]);
		expect(galaxyManager.beams('tau_ceti', done)).toEqual([]);
	});

	test('systemProgress is null without a colony, then counts the pieces paid, the bodies surveyed and the settling without a clock', () => {
		expect(galaxyManager.systemProgress('tau_ceti')).toBeNull();
		landAndFound('tau_ceti', T);
		expect(galaxyManager.systemProgress('tau_ceti')).toEqual({ bodies: CETI.bodies.length, pieces: 0, settled: false, surveyed: 1 });
		expect(galaxyManager.systemProgress('epsilon_indi')).toBeNull();
		starlight();
		const last = buildAll(T);
		expect(galaxyManager.systemProgress('tau_ceti')).toEqual({ bodies: CETI.bodies.length, pieces: LAST_PIECE, settled: false, surveyed: 1 });
		galaxyManager.tick(last);
		expect(galaxyManager.systemProgress('tau_ceti')).toEqual({ bodies: CETI.bodies.length, pieces: LAST_PIECE, settled: true, surveyed: 1 });
	});

	test('the Colonists are paid once, when the last piece is ready', () => {
		landAndFound('tau_ceti', T);
		starlight();
		const last = buildAll(T);
		const found = earned();
		galaxyManager.tick(last - 1);
		expect(galaxyManager.systems).toBe(0);
		expect(earned()).toBe(found);
		galaxyManager.tick(last);
		expect(galaxyManager.systems).toBe(1);
		expect(galaxyManager.colonies[0].settled).toBe(true);
		expect(earned()).toBe(found + COLONY_COLONISTS);
		galaxyManager.tick(last + DAY);
		expect(earned()).toBe(found + COLONY_COLONISTS);
		expect(colonists()).toBe(found + COLONY_COLONISTS);
	});

	test('a save before the payment pays once after the reload, a save after it never pays again', () => {
		landAndFound('tau_ceti', T);
		starlight();
		buildAll(T);
		const found = earned();
		const reload = () => {
			storage.set(SAVE_KEY, serializeSaveState(gameManager.getCurrentState()));
			gameManager.resetAll();
			gameManager.loadSaveData(loadSavedState().state!);
		};
		reload();
		expect(galaxyManager.systems).toBe(0);
		expect(earned()).toBe(found);
		galaxyManager.tick(T + 2 * DAY);
		expect(galaxyManager.systems).toBe(1);
		expect(earned()).toBe(found + COLONY_COLONISTS);
		galaxyManager.tick(T + 3 * DAY);
		expect(earned()).toBe(found + COLONY_COLONISTS);

		reload();
		expect(galaxyManager.systems).toBe(1);
		galaxyManager.tick(T + 4 * DAY);
		expect(earned()).toBe(found + COLONY_COLONISTS);
		expect(galaxyManager.colonies[0].settled).toBe(true);
	});

	test('a hop between two colonies takes HOP_MS', () => {
		landAndFound('tau_ceti', T);
		landAndFound('epsilon_indi', T + DAY);
		expect(galaxyManager.flightTime('tau_ceti')).toBe(HOP_MS);
		expect(galaxyManager.launch('tau_ceti', T + 2 * DAY)).toBe(true);
		expect(galaxyManager.flight).toEqual({ arrivesAt: T + 2 * DAY + HOP_MS, departedAt: T + 2 * DAY, from: 'epsilon_indi', to: 'tau_ceti' });
	});

	test.each([
		['Tau Ceti', 'epsilon_indi', 'tau_ceti'],
		['Epsilon Indi', 'tau_ceti', 'epsilon_indi'],
	])('two colonies settle on their own ready times, %s first', (_, second, first) => {
		const [, secondReady] = colonizeBoth(first, second);
		const founded = CETI.bodies[CETI.colony].colonists + INDI.bodies[INDI.colony].colonists;
		expect(galaxyManager.systems).toBe(1);
		expect(galaxyManager.colonies.find(({ star }) => star === first)?.settled).toBe(true);
		expect(galaxyManager.colonies.find(({ star }) => star === second)?.settled).toBe(false);
		expect(earned()).toBe(founded + COLONY_COLONISTS);
		galaxyManager.tick(secondReady - 1);
		expect(galaxyManager.systems).toBe(1);
		galaxyManager.tick(secondReady);
		expect(galaxyManager.systems).toBe(2);
		expect(earned()).toBe(founded + 2 * COLONY_COLONISTS);
	});

	test('one tick settles every finished colony', () => {
		const pieces = COLONY_PIECES.map(() => ({ at: T, ms: PIECE }));
		galaxyManager.loadState({
			...EMPTY,
			charts: [...STAR_CHART_TARGETS],
			colonies: [
				{ at: T, pieces, settled: false, star: 'tau_ceti' },
				{ at: T, pieces, settled: false, star: 'epsilon_indi' },
			],
		});
		galaxyManager.tick(T + DAY);
		expect(galaxyManager.systems).toBe(2);
		expect(earned()).toBe(2 * COLONY_COLONISTS);
	});

	test('the game tick pays the colony from the game clock', () => {
		landAndFound('tau_ceti', T);
		starlight();
		const last = buildAll(T);
		const clock = gameManager.clock;
		try {
			gameManager.clock = () => last;
			gameManager.tick(1000, true, true);
		} finally {
			gameManager.clock = clock;
		}
		expect(galaxyManager.systems).toBe(1);
	});
});

describe('trips', () => {
	test('sendShip is refused at Sol, without a colony, without a station, before the body is located and to a body without a signal', () => {
		readyShip();
		expect(galaxyManager.sendShip(3, T)).toBe(false);
		galaxyManager.launch('tau_ceti', T);
		galaxyManager.tick(T + FIRST_FLIGHT_MS);
		expect(galaxyManager.sendShip(3, T + DAY)).toBe(false);
		galaxyManager.foundColony(T + FIRST_FLIGHT_MS);
		expect(galaxyManager.sendShip(3, T + DAY)).toBe(false);
		starlight();
		galaxyManager.buildPiece(T + DAY);
		const ready = T + DAY + PIECE;
		const located = galaxyManager.locatedAt('tau_ceti', 3)!;
		expect(galaxyManager.sendShip(3, ready - 1)).toBe(false);
		expect(galaxyManager.sendShip(3, located - 1)).toBe(false);
		for (const body of [2, 4, -1, 99, 1.5, Number.NaN]) expect(galaxyManager.sendShip(body, located)).toBe(false);
		expect(galaxyManager.trip).toBeNull();
		expect(galaxyManager.sendShip(3, located)).toBe(true);
		expect(galaxyManager.trip).toEqual({ arrivesAt: located + tripMs(CETI, 2, 3), departedAt: located, from: 2, to: 3 });
	});

	test('sendShip is refused during another trip and during a flight', () => {
		const ready = stationed();
		expect(galaxyManager.sendShip(3, ready)).toBe(true);
		const trip = galaxyManager.trip;
		expect(galaxyManager.sendShip(0, ready + 1)).toBe(false);
		expect(galaxyManager.trip).toBe(trip);

		galaxyManager.launch('sol', ready + 2);
		expect(galaxyManager.sendShip(0, ready + 3)).toBe(false);
		expect(galaxyManager.trip).toBeNull();
	});

	test('a trip lands on the tick that reaches arrivesAt, also the first one after a reload', () => {
		const ready = stationed();
		galaxyManager.sendShip(3, ready);
		const { arrivesAt } = galaxyManager.trip!;
		galaxyManager.tick(arrivesAt - 1);
		expect(galaxyManager.body).toBeNull();
		expect(galaxyManager.trip).not.toBeNull();
		galaxyManager.tick(arrivesAt);
		expect(galaxyManager.body).toBe(3);
		expect(galaxyManager.trip).toBeNull();

		galaxyManager.sendShip(0, arrivesAt);
		const state = structuredClone(galaxyManager.getState());
		gameManager.resetAll();
		galaxyManager.loadState(state);
		expect(galaxyManager.trip).toEqual(state.trip);
		galaxyManager.tick(arrivesAt + 2 * DAY);
		expect(galaxyManager.body).toBe(0);
		expect(galaxyManager.trip).toBeNull();
	});

	test('a clock set back restarts the trip at the new time with the same duration', () => {
		const ready = stationed();
		galaxyManager.sendShip(3, ready);
		const duration = tripMs(CETI, 2, 3);
		const back = ready - DAY;
		galaxyManager.tick(back);
		expect(galaxyManager.trip).toEqual({ arrivesAt: back + duration, departedAt: back, from: 2, to: 3 });
		galaxyManager.tick(back + duration - 1);
		expect(galaxyManager.body).toBeNull();
		galaxyManager.tick(back + duration);
		expect(galaxyManager.body).toBe(3);
	});

	test('the ship can go back to a surveyed body or the colony world for free, and set out again', () => {
		const ready = stationed();
		galaxyManager.sendShip(3, ready);
		const arrival = galaxyManager.trip!.arrivesAt;
		galaxyManager.tick(arrival);
		expect(galaxyManager.sendShip(3, arrival)).toBe(false);
		galaxyManager.survey(3);
		expect(galaxyManager.sendShip(3, arrival)).toBe(false);
		const before = colonists();

		expect(galaxyManager.sendShip(2, arrival)).toBe(true);
		expect(galaxyManager.trip).toEqual({ arrivesAt: arrival + tripMs(CETI, 3, 2), departedAt: arrival, from: 3, to: 2 });
		const home = galaxyManager.trip!.arrivesAt;
		galaxyManager.tick(home);
		expect(galaxyManager.body).toBeNull();
		expect(galaxyManager.trip).toBeNull();
		expect(galaxyManager.sendShip(2, home)).toBe(false);

		expect(galaxyManager.sendShip(3, home)).toBe(true);
		galaxyManager.tick(galaxyManager.trip!.arrivesAt);
		expect(galaxyManager.body).toBe(3);
		expect(colonists()).toBe(before);
	});

	test('sendShip waits for the station and is refused during a flight, even for a surveyed body', () => {
		const ready = stationed();
		galaxyManager.sendShip(3, ready);
		const arrival = galaxyManager.trip!.arrivesAt;
		galaxyManager.tick(arrival);
		galaxyManager.survey(3);
		galaxyManager.launch('sol', arrival);
		expect(galaxyManager.sendShip(2, arrival)).toBe(false);
		expect(galaxyManager.signals(arrival)).toEqual(NOTHING);
	});

	test('launching drops a trip and the body the ship stood on', () => {
		const ready = stationed();
		galaxyManager.sendShip(3, ready);
		const arrival = galaxyManager.trip!.arrivesAt;
		galaxyManager.tick(arrival);
		galaxyManager.sendShip(0, arrival);
		expect(galaxyManager.trip).not.toBeNull();
		expect(galaxyManager.body).toBe(3);
		expect(galaxyManager.launch('sol', arrival + 1)).toBe(true);
		expect(galaxyManager.trip).toBeNull();
		expect(galaxyManager.body).toBeNull();
		expect(galaxyManager.flight?.to).toBe('sol');
	});
});

describe('survey', () => {
	test('is refused for the colony world, during a trip, for a body the ship is not at and for the one it left', () => {
		const ready = stationed();
		expect(galaxyManager.survey(2)).toBe(false);
		galaxyManager.sendShip(3, ready);
		expect(galaxyManager.survey(3)).toBe(false);
		const arrival = galaxyManager.trip!.arrivesAt;
		galaxyManager.tick(arrival);
		expect(galaxyManager.survey(0)).toBe(false);
		galaxyManager.sendShip(0, arrival);
		expect(galaxyManager.survey(3)).toBe(false);
		galaxyManager.tick(galaxyManager.trip!.arrivesAt);
		expect(galaxyManager.body).toBe(0);
		expect(galaxyManager.survey(3)).toBe(false);
		expect(galaxyManager.surveyed).toEqual({ tau_ceti: [2] });
		expect(colonists()).toBe(CETI.bodies[2].colonists);
	});

	test('pays the Colonists of the body once', () => {
		const ready = stationed();
		galaxyManager.sendShip(3, ready);
		const arrival = galaxyManager.trip!.arrivesAt;
		galaxyManager.tick(arrival);
		const before = colonists();
		expect(galaxyManager.survey(3)).toBe(true);
		expect(colonists()).toBe(before + CETI.bodies[3].colonists);
		expect(galaxyManager.surveyed).toEqual({ tau_ceti: [2, 3] });
		expect(galaxyManager.signals(arrival).located).not.toContain(3);
		expect(galaxyManager.survey(3)).toBe(false);
		expect(colonists()).toBe(before + CETI.bodies[3].colonists);
	});

	test('on Epsilon Indi, whose colony is a moon, the sibling moon waits for the Comms mast, not for its giant', () => {
		const ready = stationed('epsilon_indi');
		expect(galaxyManager.signals(ready).located).toContain(3);
		expect(galaxyManager.signals(ready).located).not.toContain(5);
		expect(INDI.colony).toBe(4);
		galaxyManager.sendShip(3, ready);
		const arrival = galaxyManager.trip!.arrivesAt;
		expect(arrival - ready).toBe(tripMs(INDI, 4, 3));
		galaxyManager.tick(arrival);
		galaxyManager.survey(3);
		const found = galaxyManager.signals(arrival + 10 * SWEEP_MS);
		expect([...found.detected, ...found.located]).not.toContain(5);
	});

	test('a whole Tau Ceti run pays every body once and ends with no signal left', () => {
		const now = fullTauCetiRun();
		expect(earned()).toBe(COLONY_COLONISTS + CETI.bodies.reduce((sum, { colonists }) => sum + colonists, 0));
		expect(galaxyManager.signals(now)).toEqual(NOTHING);
		expect(galaxyManager.surveyed.tau_ceti).toHaveLength(CETI.bodies.length);
		expect(galaxyManager.systems).toBe(1);
	});

	test('colonies, surveys, shields and Colonists survive every prestige layer and an Ionize, a full reset empties them', () => {
		galaxyManager.shields = galaxyManager.tested = ['flare_1'];
		fullTauCetiRun();
		expect(galaxyManager.findSun('tau_ceti')).toBe(true);
		const state = structuredClone(galaxyManager.getState());
		const amounts = [colonists(), earned()];
		gameManager.resetLayer(4);
		expect(galaxyManager.getState()).toEqual(state);
		expect([colonists(), earned()]).toEqual(amounts);
		radiationManager.ionizeHold = IONIZE_HOLD_SECONDS;
		expect(gameManager.ionize()).toBe(true);
		expect(galaxyManager.getState()).toEqual(state);
		expect([colonists(), earned()]).toEqual(amounts);
		gameManager.reset();
		expect(galaxyManager.getState()).toEqual(EMPTY);
		expect([colonists(), earned()]).toEqual([0, 0]);
	});
});

describe('what leaving asks to confirm', () => {
	test('the ship has a body to survey only once parked on an unsurveyed one', () => {
		const ready = stationed();
		expect(galaxyManager.toSurvey).toBeNull();
		galaxyManager.sendShip(3, ready);
		expect(galaxyManager.toSurvey).toBeNull();
		const arrival = galaxyManager.trip!.arrivesAt;
		galaxyManager.tick(arrival);
		expect(galaxyManager.toSurvey).toBe(3);
		galaxyManager.sendShip(0, arrival);
		expect(galaxyManager.toSurvey).toBeNull();
		galaxyManager.tick(galaxyManager.trip!.arrivesAt);
		expect(galaxyManager.toSurvey).toBe(0);
		galaxyManager.survey(0);
		expect(galaxyManager.toSurvey).toBeNull();
	});

	test('a launch leaves nothing behind from Sol, and names what is left at a star', () => {
		readyShip();
		expect(galaxyManager.unfinished).toBe('');
		galaxyManager.launch('tau_ceti', T);
		galaxyManager.tick(T + FIRST_FLIGHT_MS);
		expect(galaxyManager.unfinished).toBe('No colony founded here yet.');
		galaxyManager.foundColony(T + FIRST_FLIGHT_MS);
		expect(galaxyManager.unfinished).toBe(`${CETI.bodies.length - 1} worlds left to survey here.`);
		const every = CETI.bodies.map(({ index }) => index);
		galaxyManager.surveyed = { tau_ceti: every.slice(1) };
		expect(galaxyManager.unfinished).toBe('1 world left to survey here.');
		galaxyManager.surveyed = { tau_ceti: every };
		expect(galaxyManager.unfinished).toBe("The colony here isn't finished.");
	});

	test('a finished system asks nothing', () => {
		fullTauCetiRun();
		expect(galaxyManager.unfinished).toBe('');
	});
});

/** Founds Tau Ceti, builds every piece, then sends the ship to each body in turn and surveys it. Returns the clock time at the end. */
function fullTauCetiRun() {
	landAndFound('tau_ceti', T);
	starlight();
	const last = buildAll(T);
	galaxyManager.tick(last);
	const planets = surveyLocated(last);
	expect(galaxyManager.startDeepScan(planets)).toBe(true);
	let now = planets + 2 * SWEEP_MS;
	galaxyManager.tick(now);
	now = surveyLocated(now);
	galaxyManager.tick(now);
	return now;
}

describe('save', () => {
	function build() {
		chartAll();
		grant('truss');
		grant('pulse');
		galaxyManager.pourPart('truss', 0.4);
		galaxyManager.pourPart('pulse', 1);
		galaxyManager.introSeen = true;
		return structuredClone(galaxyManager.getState());
	}

	test('getState and loadState round trip', () => {
		const state = build();
		gameManager.resetAll();
		expect(galaxyManager.getState()).toEqual(EMPTY);
		galaxyManager.loadState(state);
		expect(galaxyManager.getState()).toEqual(state);
		expect(galaxyManager.introSeen).toBe(true);
		expect(galaxyManager.progress.truss).toBeCloseTo(0.4);
	});

	test('survives the game save and reload', () => {
		const state = build();
		storage.set(SAVE_KEY, serializeSaveState(gameManager.getCurrentState()));
		gameManager.resetAll();
		gameManager.loadSaveData(loadSavedState().state!);
		expect(galaxyManager.getState()).toEqual(state);
	});

	test('a colony with its pieces, a surveyed body, the body the ship is at and a trip round trip through both saves', () => {
		const ready = stationed();
		galaxyManager.sendShip(3, ready);
		const arrival = galaxyManager.trip!.arrivesAt;
		galaxyManager.tick(arrival);
		galaxyManager.survey(3);
		galaxyManager.sendShip(0, arrival);
		const state = structuredClone(galaxyManager.getState());
		expect(state.body).toBe(3);
		expect(state.trip).not.toBeNull();
		expect(state.colonies[0].pieces).toHaveLength(1);
		expect(state.surveyed).toEqual({ tau_ceti: [2, 3] });

		gameManager.resetAll();
		galaxyManager.loadState(state);
		expect(galaxyManager.getState()).toEqual(state);

		storage.set(SAVE_KEY, serializeSaveState(gameManager.getCurrentState()));
		gameManager.resetAll();
		gameManager.loadSaveData(loadSavedState().state!);
		expect(galaxyManager.getState()).toEqual(state);
	});

	test('a save from before the shipyard loads as an empty one', () => {
		const old: Record<string, unknown> = JSON.parse(JSON.stringify(gameManager.getCurrentState()));
		delete old.galaxy;
		const { repairs, state } = validateAndRepairGameState(old);
		expect(repairs).toContain('Added missing field: galaxy');
		expect(state?.galaxy).toEqual(EMPTY);
	});

	test('survives every prestige layer', () => {
		const state = build();
		gameManager.resetLayer(4);
		expect(galaxyManager.getState()).toEqual(state);
	});

	test('a full reset empties the shipyard', () => {
		build();
		gameManager.reset();
		expect(galaxyManager.getState()).toEqual(EMPTY);
	});
});

describe('worlds', () => {
	const BODY = 'tau_ceti:3';
	const body = CETI.bodies[3];
	const colony = (star: string): GalaxyColony => ({ at: T, pieces: [{ at: T, ms: PIECE }], settled: false, star });
	const WORLDS: GalaxyState = {
		...EMPTY,
		charts: [...STAR_CHART_TARGETS],
		colonies: [colony('tau_ceti'), colony('epsilon_indi')],
		location: 'tau_ceti',
		surveyed: { epsilon_indi: [4, 3], tau_ceti: [2, 3] },
	};
	const load = (extra: Partial<GalaxyState> = {}) => galaxyManager.loadState({ ...WORLDS, ...extra });
	const loadCeti = (extra: Partial<GalaxyState> = {}) => load({ colonies: [colony('tau_ceti')], surveyed: { tau_ceti: [2] }, ...extra });
	const clickValue = () => gameManager.effects.value('click', 1, gameManager);
	const starlight = () => currenciesManager.getAmount(CurrenciesTypes.STARLIGHT);
	const grantStarlight = (amount: number) => currenciesManager.add(CurrenciesTypes.STARLIGHT, amount);
	const reload = () => {
		storage.set(SAVE_KEY, serializeSaveState(gameManager.getCurrentState()));
		gameManager.resetAll();
		gameManager.loadSaveData(loadSavedState().state!);
	};

	test('worlds add up inside one multiplier per stat on top of the other boosts, and a study level adds one more share', () => {
		const base = clickValue();
		load();
		/** Two click worlds add to 1.04, multiplied they would give 1.0404. */
		expect(clickValue() / base).toBeCloseTo(1.04, 10);
		expect(galaxyManager.effectSources).toHaveLength(1);
		expect(galaxyManager.effectSources[0].id).toBe('galaxy_bodies');
		expect(galaxyManager.effectSources[0].effects.filter(effect => !('target' in effect && effect.target))).toHaveLength(3);

		grantStarlight(bodyStudyCost(body, 0));
		expect(galaxyManager.study(BODY, T)).toBe(true);
		galaxyManager.tick(T + STUDY_MS);
		expect(clickValue() / base).toBeCloseTo(1.06, 10);
	});

	test('a world feeds its generator tier by kind, a study level adds one more share, belts feed none', () => {
		load();
		const feed = worldGenerator(body)!;
		const before = galaxyManager.generatorBoosts.get(feed.tier) ?? 0;
		expect(before).toBeGreaterThanOrEqual(feed.amount);

		grantStarlight(bodyStudyCost(body, 0));
		expect(galaxyManager.study(BODY, T)).toBe(true);
		galaxyManager.tick(T + STUDY_MS);
		expect(galaxyManager.generatorBoosts.get(feed.tier)).toBeCloseTo(before + feed.amount, 10);

		const belt = CETI.bodies.findIndex(({ kind }) => kind === 'belt');
		loadCeti({ surveyed: { tau_ceti: [belt] } });
		expect([...galaxyManager.generatorBoosts]).toEqual([[worldGenerator(CETI.bodies[CETI.colony])!.tier, worldGenerator(CETI.bodies[CETI.colony])!.amount]]);
	});

	describe('Starlight', () => {
		beforeEach(() => {
			gameManager.totalIonizesAllTime = 1;
		});

		test('a surveyed world radiates on top of the sky, from its survey, and a study level counts it twice', () => {
			const sky = cosmosManager.baseStarlight;
			const rate = cosmosManager.starlightPerSecond;
			loadCeti();
			expect(cosmosManager.baseStarlight).toBe(sky + CETI.bodies[2].starlight);
			expect(cosmosManager.starlightPerSecond).toBeCloseTo((rate * (sky + CETI.bodies[2].starlight)) / sky, 4);

			loadCeti({ studies: { 'tau_ceti:2': 1 } });
			expect(cosmosManager.baseStarlight).toBe(sky + 2 * CETI.bodies[2].starlight);
		});

		test('the Ionize flash grows with the worlds like the sky does', () => {
			const sky = cosmosManager.baseStarlight;
			const flash = cosmosManager.flashFor(2, 1, 2);
			loadCeti();
			expect(cosmosManager.flashFor(2, 1, 2) / flash / (cosmosManager.baseStarlight / sky)).toBeCloseTo(1, 10);
			expect(cosmosManager.baseStarlight).toBeGreaterThan(sky);
		});
	});

	describe('study', () => {
		const cost = bodyStudyCost(body, 0);

		test('pays exactly its cost and holds the slot until STUDY_MS has passed', () => {
			load();
			grantStarlight(cost);
			expect(galaxyManager.study(BODY, T)).toBe(true);
			expect(starlight()).toBe(0);
			expect(galaxyManager.studying).toEqual({ at: T, id: BODY });
			galaxyManager.tick(T + STUDY_MS - 1);
			expect(galaxyManager.level(BODY)).toBe(0);
			expect(galaxyManager.studying).not.toBeNull();
			galaxyManager.tick(T + STUDY_MS);
			expect(galaxyManager.level(BODY)).toBe(1);
			expect(galaxyManager.studying).toBeNull();
		});

		test('a second study waits for the first one, and the next level costs more', () => {
			load();
			grantStarlight(cost + bodyStudyCost(body, 1));
			const before = starlight();
			expect(galaxyManager.study(BODY, T)).toBe(true);
			expect(before - starlight()).toBeCloseTo(cost, 3);
			const left = starlight();
			expect(galaxyManager.study(BODY, T)).toBe(false);
			expect(galaxyManager.study('tau_ceti:2', T)).toBe(false);
			expect(starlight()).toBe(left);
			galaxyManager.tick(T + STUDY_MS);
			expect(galaxyManager.study(BODY, T + STUDY_MS)).toBe(true);
			expect(left - starlight()).toBeCloseTo(bodyStudyCost(body, 1), 3);
			expect(bodyStudyCost(body, 1)).toBeGreaterThan(cost);
		});

		test.each(['tau_ceti:0', 'tau_ceti:99', 'sol:0', 'nope'])('refuses %s, with the Starlight and the slot untouched', id => {
			load();
			grantStarlight(1e30);
			expect(galaxyManager.study(id, T)).toBe(false);
			expect(starlight()).toBe(1e30);
			expect(galaxyManager.studying).toBeNull();
		});

		test('refuses a body that is one Starlight short', () => {
			load();
			grantStarlight(cost - 1);
			expect(galaxyManager.study(BODY, T)).toBe(false);
			expect(starlight()).toBe(cost - 1);
			expect(galaxyManager.studying).toBeNull();
		});

		test('runs next to a sky study, each with its own slot', () => {
			gameManager.totalIonizesAllTime = 1;
			load();
			grantStarlight(studyCost(COSMOS_OBJECTS_BY_ID.earth, 0) + cost);
			expect(cosmosManager.study('earth')).toBe(true);
			expect(galaxyManager.study(BODY, T)).toBe(true);
			cosmosManager.advance(STUDY_MS);
			galaxyManager.tick(T + STUDY_MS);
			expect(cosmosManager.level('earth')).toBe(1);
			expect(galaxyManager.level(BODY)).toBe(1);
		});

		test('a tick long after the start finishes it once', () => {
			load();
			grantStarlight(cost);
			galaxyManager.study(BODY, T);
			galaxyManager.tick(T + 2 * DAY);
			expect(galaxyManager.level(BODY)).toBe(1);
			expect(galaxyManager.studying).toBeNull();
			galaxyManager.tick(T + 4 * DAY);
			expect(galaxyManager.level(BODY)).toBe(1);
		});

		test('a clock set back restarts the study at the new time with the same duration', () => {
			load();
			grantStarlight(cost);
			galaxyManager.study(BODY, T);
			const back = T - 3_600_000;
			galaxyManager.tick(back);
			expect(galaxyManager.studying).toEqual({ at: back, id: BODY });
			galaxyManager.tick(back + STUDY_MS - 1);
			expect(galaxyManager.level(BODY)).toBe(0);
			galaxyManager.tick(back + STUDY_MS);
			expect(galaxyManager.level(BODY)).toBe(1);
			expect(galaxyManager.studying).toBeNull();
		});
	});

	describe('save', () => {
		const cost = bodyStudyCost(body, 0);

		test('a study under way is saved as done and has no field of its own, a reload pays it once', () => {
			load();
			grantStarlight(cost);
			galaxyManager.study(BODY, T);
			const state = galaxyManager.getState();
			expect(state.studies[BODY]).toBe(1);
			expect('studying' in state).toBe(false);
			expect(galaxyManager.level(BODY)).toBe(0);

			const held = starlight();
			reload();
			expect(galaxyManager.level(BODY)).toBe(1);
			expect(galaxyManager.studying).toBeNull();
			expect(starlight()).toBe(held);
			galaxyManager.tick(T + DAY);
			expect(galaxyManager.level(BODY)).toBe(1);
		});

		test('a finished study round trips through both saves', () => {
			load({ studies: { [BODY]: 2, 'tau_ceti:2': 1 } });
			const state = structuredClone(galaxyManager.getState());
			expect(state.studies).toEqual({ [BODY]: 2, 'tau_ceti:2': 1 });
			gameManager.resetAll();
			galaxyManager.loadState(state);
			expect(galaxyManager.getState()).toEqual(state);
			reload();
			expect(galaxyManager.getState()).toEqual(state);
		});

		test('studies survive every prestige layer, a full reset empties them', () => {
			load({ studies: { [BODY]: 1 } });
			const state = structuredClone(galaxyManager.getState());
			gameManager.resetLayer(4);
			expect(galaxyManager.getState()).toEqual(state);
			gameManager.reset();
			expect(galaxyManager.getState()).toEqual(EMPTY);
		});
	});

	describe('loadState studies', () => {
		const loaded = (studies: unknown) => {
			load({ studies } as never);
			return galaxyManager.getState().studies;
		};

		test('keeps whole levels above 0 on surveyed bodies, the colony worlds included', () => {
			expect(loaded({ [BODY]: 2, 'epsilon_indi:3': 1, 'tau_ceti:2': 4 })).toEqual({ [BODY]: 2, 'epsilon_indi:3': 1, 'tau_ceti:2': 4 });
		});

		test.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '2', null])('drops the level %p', level => {
			expect(loaded({ [BODY]: level })).toEqual({});
		});

		test('drops bodies that are not surveyed, unknown or at a star without a colony', () => {
			expect(loaded({ 'tau_ceti:0': 1, 'tau_ceti:99': 1, nope: 1, 'sirius:0': 1, 'sol:0': 1, [BODY]: 1 })).toEqual({ [BODY]: 1 });
			loadCeti({ studies: { 'epsilon_indi:3': 1 } });
			expect(galaxyManager.getState().studies).toEqual({});
		});

		test('a missing field gives no studies, and a load drops a study under way', () => {
			const { studies: _, ...old } = WORLDS;
			galaxyManager.loadState(old as GalaxyState);
			expect(galaxyManager.getState().studies).toEqual({});
			load();
			grantStarlight(bodyStudyCost(body, 0));
			galaxyManager.study(BODY, T);
			load();
			expect(galaxyManager.studying).toBeNull();
		});
	});
});

describe('shields', () => {
	const EPSILON = 'epsilon_eridani';
	const withoutLead = () => {
		periodicManager.identified = ALL_ELEMENTS.filter(z => z !== FLARE.element);
	};

	describe('reactor test', () => {
		test('passes after the CPM is held a whole minute in a row', () => {
			floodReactor();
			hold(HOLD - 1);
			expect(galaxyManager.tested).toEqual([]);
			hold(1);
			expect(galaxyManager.tested).toEqual(['flare_1']);
		});

		test('a maxed core with any rods but the last never passes', () => {
			floodReactor(TOP_RODS - 1);
			expect(radiationManager.currentCpm).toBeLessThan(FLARE.cpm);
			hold(2 * HOLD);
			expect(galaxyManager.tested).toEqual([]);
		});

		test('a tick below the CPM restarts the hold', () => {
			floodReactor();
			hold(HOLD - 1);
			radiationManager.mass = 0;
			hold(1);
			radiationManager.mass = 1e6;
			hold(HOLD - 1);
			expect(galaxyManager.tested).toEqual([]);
			hold(1);
			expect(galaxyManager.tested).toEqual(['flare_1']);
		});

		test('a tick that only moves the clock adds no held time', () => {
			floodReactor();
			hold(HOLD - 1);
			galaxyManager.tick(T + 3_600_000);
			expect(galaxyManager.tested).toEqual([]);
			hold(1);
			expect(galaxyManager.tested).toEqual(['flare_1']);
		});

		test('waits for the element to be identified, and a locked shield never blocks the next one', () => {
			withoutLead();
			floodReactor();
			hold(2 * HOLD);
			expect(galaxyManager.tested).not.toContain('flare_1');
			expect(galaxyManager.tested).toEqual(['flare_2', 'binary']);
		});

		test('a reload restarts the hold', () => {
			floodReactor();
			hold(HOLD - 1);
			galaxyManager.loadState(structuredClone(galaxyManager.getState()));
			hold(HOLD - 1);
			expect(galaxyManager.tested).toEqual([]);
			hold(1);
			expect(galaxyManager.tested).toEqual(['flare_1']);
		});

		test('60 real game ticks of a flooded core test the shield', () => {
			floodReactor();
			for (let i = 0; i < HOLD - 1; i++) gameManager.tick(1000, true, true);
			expect(galaxyManager.tested).toEqual([]);
			gameManager.tick(1000, true, true);
			expect(galaxyManager.tested).toEqual(['flare_1']);
		});
	});

	describe('buyShield', () => {
		test('is refused until the reactor test passed', () => {
			currenciesManager.add(CurrenciesTypes.COLONISTS, FLARE.colonists);
			expect(galaxyManager.buyShield('flare_1')).toBe(false);
			expect(colonists()).toBe(FLARE.colonists);
			expect(galaxyManager.shields).toEqual([]);
		});

		test('is refused with one Colonist short and without the element', () => {
			galaxyManager.tested = ['flare_1'];
			currenciesManager.add(CurrenciesTypes.COLONISTS, FLARE.colonists - 1);
			expect(galaxyManager.buyShield('flare_1')).toBe(false);
			currenciesManager.add(CurrenciesTypes.COLONISTS, 1);
			withoutLead();
			expect(galaxyManager.buyShield('flare_1')).toBe(false);
			expect(colonists()).toBe(FLARE.colonists);
			expect(galaxyManager.shields).toEqual([]);
		});

		test('takes exactly its price once, and a second purchase is refused', () => {
			pass();
			expect(galaxyManager.buyShield('flare_1')).toBe(true);
			expect(colonists()).toBe(0);
			expect(galaxyManager.shields).toEqual(['flare_1']);
			currenciesManager.add(CurrenciesTypes.COLONISTS, FLARE.colonists);
			expect(galaxyManager.buyShield('flare_1')).toBe(false);
			expect(colonists()).toBe(FLARE.colonists);
			expect(galaxyManager.shields).toEqual(['flare_1']);
		});
	});

	describe('reach', () => {
		test('an active star opens to the ship once the shield is bought', () => {
			readyShip();
			expect(STAR_CHART_TARGETS).toContain(EPSILON);
			expect(galaxyManager.reachable).not.toContain(EPSILON);
			expect(galaxyManager.canLaunch(EPSILON)).toBe(false);
			expect(galaxyManager.launch(EPSILON, T)).toBe(false);
			pass();
			galaxyManager.buyShield('flare_1');
			expect(galaxyManager.reachable).toContain(EPSILON);
			expect(galaxyManager.canLaunch(EPSILON)).toBe(true);
			expect(galaxyManager.launch(EPSILON, T)).toBe(true);
		});
	});

	describe('save', () => {
		const epsilon = (): GalaxyState => ({
			...EMPTY,
			charts: [...STAR_CHART_TARGETS],
			colonies: [{ at: T, pieces: [], settled: false, star: EPSILON }],
			location: EPSILON,
			shields: ['flare_1'],
			surveyed: { [EPSILON]: [generateSystem(STARS_BY_ID[EPSILON]).colony] },
			tested: ['flare_1'],
		});

		test('both lists round trip through both saves', () => {
			pass();
			galaxyManager.buyShield('flare_1');
			const state = structuredClone(galaxyManager.getState());
			expect(state).toMatchObject({ shields: ['flare_1'], tested: ['flare_1'] });
			gameManager.resetAll();
			galaxyManager.loadState(state);
			expect(galaxyManager.getState()).toEqual(state);

			storage.set(SAVE_KEY, serializeSaveState(gameManager.getCurrentState()));
			gameManager.resetAll();
			gameManager.loadSaveData(loadSavedState().state!);
			expect(galaxyManager.getState()).toEqual(state);
		});

		test('a location and a colony at an active star survive with the shield', () => {
			galaxyManager.loadState(epsilon());
			expect(galaxyManager.getState()).toEqual(epsilon());
		});

		test('the same save without the shield drops the colony and the location', () => {
			galaxyManager.loadState({ ...epsilon(), shields: [], tested: [] });
			expect(galaxyManager.getState()).toEqual({ ...EMPTY, charts: [...STAR_CHART_TARGETS] });
		});

		test('drops unknown ids and duplicates, and a bought shield counts as tested', () => {
			galaxyManager.loadState({ ...EMPTY, shields: ['flare_1', 'flare_1', 'ghost', 7] as never, tested: ['phantom', 'constructor'] as never });
			expect(galaxyManager.shields).toEqual(['flare_1']);
			expect(galaxyManager.tested).toEqual(['flare_1']);
			galaxyManager.loadState({ ...EMPTY, shields: 'flare_1' as never, tested: 'flare_1' as never });
			expect(galaxyManager.getState()).toEqual(EMPTY);
		});

	});
});

describe('findSun', () => {
	test('is refused at Sol, during a flight and at a star without a colony, and pays nothing', () => {
		readyShip();
		expect(galaxyManager.findSun('tau_ceti')).toBe(false);
		galaxyManager.launch('tau_ceti', T);
		galaxyManager.tick(T + FIRST_FLIGHT_MS);
		expect(galaxyManager.findSun('tau_ceti')).toBe(false);
		galaxyManager.foundColony(T + FIRST_FLIGHT_MS);
		galaxyManager.launch('sol', T + FIRST_FLIGHT_MS);
		expect(galaxyManager.findSun('tau_ceti')).toBe(false);
		expect(galaxyManager.sunFound).toEqual([]);
	});

	test('is refused for a star the ship is not parked at', () => {
		landAndFound('tau_ceti', T);
		landAndFound('epsilon_indi', T + DAY);
		expect(galaxyManager.findSun('tau_ceti')).toBe(false);
		expect(galaxyManager.sunFound).toEqual([]);
	});

	test('is accepted once at the colony star the ship is parked at, without paying anything', () => {
		starlight();
		landAndFound('tau_ceti', T);
		const before = [colonists(), currenciesManager.getAmount(CurrenciesTypes.STARLIGHT)];
		expect(galaxyManager.findSun('tau_ceti')).toBe(true);
		expect(galaxyManager.findSun('tau_ceti')).toBe(false);
		expect(galaxyManager.sunFound).toEqual(['tau_ceti']);
		expect([colonists(), currenciesManager.getAmount(CurrenciesTypes.STARLIGHT)]).toEqual(before);
	});

	describe('loadState', () => {
		const withColonies: GalaxyState = {
			...EMPTY,
			charts: [...STAR_CHART_TARGETS],
			colonies: [{ at: T, pieces: [], settled: false, star: 'tau_ceti' }],
			surveyed: { tau_ceti: [2] },
		};
		const loaded = (sunFound: unknown) => {
			galaxyManager.loadState({ ...withColonies, sunFound: sunFound as string[] });
			return galaxyManager.sunFound;
		};

		test('keeps the colony stars once each and drops duplicates, non-strings, stars without a colony and inherited keys', () => {
			expect(loaded(['tau_ceti', 'tau_ceti', 7, null, 'sirius', 'constructor'])).toEqual(['tau_ceti']);
			expect(loaded('tau_ceti')).toEqual([]);
		});

		test('a missing field gives none and a valid list round trips', () => {
			galaxyManager.loadState({ ...withColonies, sunFound: undefined } as unknown as GalaxyState);
			expect(galaxyManager.sunFound).toEqual([]);
			expect(loaded(['tau_ceti'])).toEqual(['tau_ceti']);
			expect(galaxyManager.getState().sunFound).toEqual(['tau_ceti']);
		});
	});
});

describe('hints', () => {
	const hint = (id: string) => HINTS.find(entry => entry.id === id)!;

	test('system:sky waits for a survey beyond the colony world and is done once the Sun is found', () => {
		const sky = hint('system:sky');
		const ready = stationed();
		expect(sky.show!()).toBe(false);
		galaxyManager.sendShip(3, ready);
		galaxyManager.tick(galaxyManager.trip!.arrivesAt);
		expect(sky.show!()).toBe(false);
		expect(galaxyManager.survey(3)).toBe(true);
		expect(sky.show!()).toBe(true);
		expect(sky.done!()).toBe(false);
		galaxyManager.findSun('tau_ceti');
		expect(sky.done!()).toBe(true);
	});

	test('system:colony shows once the ship has landed at a star without a colony and is done when one is founded', () => {
		const colony = hint('system:colony');
		readyShip();
		expect(colony.show!()).toBe(false);
		galaxyManager.launch('tau_ceti', T);
		expect(colony.show!()).toBe(false);
		galaxyManager.tick(T + FIRST_FLIGHT_MS);
		expect(colony.show!()).toBe(true);
		expect(colony.done!()).toBe(false);
		galaxyManager.foundColony(T + FIRST_FLIGHT_MS);
		expect(colony.done!()).toBe(true);
		expect(colony.show!()).toBe(false);
	});

	test('system:build is done by a paid piece, not by a refused one', () => {
		const build = hint('system:build');
		landAndFound('tau_ceti', T);
		expect(build.show!()).toBe(true);
		expect(galaxyManager.buildPiece(T)).toBe(false);
		expect(build.done!()).toBe(false);
		starlight();
		expect(galaxyManager.buildPiece(T)).toBe(true);
		expect(build.done!()).toBe(true);
		expect(build.show!()).toBe(false);
	});

	test('system:survey shows once a station is paid and is done by a survey beyond the colony worlds, not by the trip', () => {
		const survey = hint('system:survey');
		landAndFound('tau_ceti', T);
		landAndFound('epsilon_indi', T + DAY);
		expect(galaxyManager.surveyedBodies).toHaveLength(2);
		expect(survey.done!()).toBe(false);
		expect(survey.show!()).toBe(false);
		const ready = stationed('tau_ceti', T + 2 * DAY);
		expect(survey.show!()).toBe(true);
		galaxyManager.sendShip(3, ready);
		galaxyManager.tick(galaxyManager.trip!.arrivesAt);
		expect(survey.done!()).toBe(false);
		expect(galaxyManager.survey(3)).toBe(true);
		expect(survey.done!()).toBe(true);
	});

	test('map:harsh waits until every reachable star has a colony and is done by a shield', () => {
		const harsh = hint('map:harsh');
		chartAll();
		landAndFound('tau_ceti', T);
		expect(harsh.show!()).toBe(false);
		landAndFound('epsilon_indi', T + DAY);
		expect(harsh.show!()).toBe(true);
		expect(harsh.done!()).toBe(false);
		pass();
		expect(galaxyManager.buyShield('flare_1')).toBe(true);
		expect(harsh.done!()).toBe(true);
	});

	test('ship:shield needs the reactor test of Flare shield I passed, not another shield, and is done by the shield', () => {
		const shield = hint('ship:shield');
		galaxyManager.tested = ['flare_2'];
		expect(shield.show!()).toBe(false);
		galaxyManager.tested = [];
		expect(shield.show!()).toBe(false);
		floodReactor();
		hold(HOLD);
		expect(shield.show!()).toBe(true);
		expect(shield.done!()).toBe(false);
		pass();
		galaxyManager.buyShield('flare_1');
		expect(shield.done!()).toBe(true);
	});
});

describe('galaxy achievements', () => {
	const holds = (id: string) => ACHIEVEMENTS[id].condition(gameManager);

	test('galaxy_systems_1 holds from the clock time the last piece is ready, not before', () => {
		landAndFound('tau_ceti', T);
		starlight();
		const last = buildAll(T);
		galaxyManager.tick(last - 1);
		expect(holds('galaxy_systems_1')).toBe(false);
		galaxyManager.tick(last);
		expect(holds('galaxy_systems_1')).toBe(true);
		expect(holds('galaxy_systems_2')).toBe(false);
	});

	test('galaxy_bodies counts the surveyed worlds of every colony, the colony worlds included', () => {
		fullTauCetiRun();
		expect(CETI.bodies.length).toBeGreaterThanOrEqual(10);
		expect(CETI.bodies.length).toBeLessThan(15);
		expect(holds('galaxy_bodies_5')).toBe(true);
		expect(holds('galaxy_bodies_10')).toBe(true);
		expect(holds('galaxy_bodies_15')).toBe(false);
	});

	test('the top galaxy_bodies tier is the largest multiple of 5 the three reachable systems hold', () => {
		const total = ['epsilon_eridani', 'epsilon_indi', 'tau_ceti'].reduce((sum, id) => sum + generateSystem(STARS_BY_ID[id]).bodies.length, 0);
		const tiers = Object.keys(ACHIEVEMENTS)
			.filter(id => id.startsWith('galaxy_bodies_'))
			.map(id => Number(id.slice('galaxy_bodies_'.length)));
		expect(Math.max(...tiers)).toBe(5 * Math.floor(total / 5));
	});

	test('galaxy_shield_flare_1 needs the shield bought, a passed test is not enough', () => {
		pass();
		expect(holds('galaxy_shield_flare_1')).toBe(false);
		galaxyManager.buyShield('flare_1');
		expect(holds('galaxy_shield_flare_1')).toBe(true);
	});

	test('galaxy_sun_found needs the Sun found from a colony, a load without a colony there drops it', () => {
		landAndFound('tau_ceti', T);
		expect(holds('galaxy_sun_found')).toBe(false);
		galaxyManager.findSun('tau_ceti');
		expect(holds('galaxy_sun_found')).toBe(true);
		galaxyManager.loadState({ ...EMPTY, sunFound: ['sirius'] });
		expect(holds('galaxy_sun_found')).toBe(false);
	});

	test('a settled system survives every prestige layer', () => {
		landAndFound('tau_ceti', T);
		starlight();
		galaxyManager.tick(buildAll(T));
		gameManager.resetLayer(4);
		expect(holds('galaxy_systems_1')).toBe(true);
	});
});

describe('loadState sanitising', () => {
	test('drops unknown parts and the charts entry of a parts record', () => {
		galaxyManager.loadState({ ...EMPTY, parts: { charts: 3, hull: 5, truss: 5, warp: 9 } as GalaxyState['parts'] });
		expect(galaxyManager.parts).toEqual({ truss: 5 });
	});

	test('clamps a paid amount to the price and treats negative and non-finite ones as nothing', () => {
		galaxyManager.loadState({ ...EMPTY, parts: { pulse: -5, rtg: Number.NaN, truss: price('truss').amount * 10 } });
		expect(galaxyManager.parts).toEqual({ truss: price('truss').amount });
		galaxyManager.loadState({ ...EMPTY, parts: { pulse: Number.NEGATIVE_INFINITY, truss: Number.POSITIVE_INFINITY } });
		expect(galaxyManager.parts).toEqual({});
	});

	test('keeps only chart targets, once each, in saved order', () => {
		const [t0, t1] = STAR_CHART_TARGETS;
		galaxyManager.loadState({ ...EMPTY, charts: [t1, t1, 'dev-x', '', 7 as never, 'sol', t0] });
		expect(galaxyManager.charts).toEqual([t1, t0]);
	});

	describe('flight and location', () => {
		const flight = { arrivesAt: T + 200, departedAt: T + 100, from: 'sol', to: 'tau_ceti' };
		const charted = { ...EMPTY, charts: [...STAR_CHART_TARGETS] };

		test('keeps a sound flight as saved, times included', () => {
			galaxyManager.loadState({ ...charted, flight });
			expect(galaxyManager.flight).toEqual(flight);
			expect(galaxyManager.location).toBe('sol');
			expect(galaxyManager.landed).toBeNull();
		});

		test.each([
			['an unknown star', { ...flight, to: 'nowhere' }],
			['the star it left', { ...flight, from: 'sol', to: 'sol' }],
			['an arrival that is not a number', { ...flight, arrivesAt: Number.NaN }],
			['a departure that is not finite', { ...flight, departedAt: Number.POSITIVE_INFINITY }],
			['an arrival before the departure', { ...flight, arrivesAt: T + 50 }],
			['another origin than the location', { ...flight, from: 'tau_ceti', to: 'epsilon_indi' }],
			['a star too harsh for the hull', { ...flight, to: 'sirius' }],
		])('drops a flight to %s', (_, bad) => {
			galaxyManager.loadState({ ...charted, flight: bad });
			expect(galaxyManager.flight).toBeNull();
		});

		test('drops a flight to a star that is not measured', () => {
			galaxyManager.loadState({ ...EMPTY, flight });
			expect(galaxyManager.flight).toBeNull();
		});

		test('keeps a flight home, and a location that is a measured star', () => {
			galaxyManager.loadState({ ...charted, flight: { ...flight, from: 'tau_ceti', to: 'sol' }, location: 'tau_ceti' });
			expect(galaxyManager.location).toBe('tau_ceti');
			expect(galaxyManager.flight?.to).toBe('sol');
		});

		test('a location that is not measured, or not a string, becomes Sol', () => {
			galaxyManager.loadState({ ...EMPTY, location: 'barnards_star' });
			expect(galaxyManager.location).toBe('sol');
			galaxyManager.loadState({ ...charted, location: 7 as never });
			expect(galaxyManager.location).toBe('sol');
		});

		test('a save without either field gives no flight and Sol', () => {
			galaxyManager.loadState({ charts: [], introSeen: false, parts: {} } as unknown as GalaxyState);
			expect(galaxyManager.flight).toBeNull();
			expect(galaxyManager.location).toBe('sol');
		});
	});

	describe('colonies, surveys, body and trip', () => {
		const charted: GalaxyState = { ...EMPTY, charts: [...STAR_CHART_TARGETS] };
		const colony = (extra: Partial<GalaxyColony> = {}): GalaxyColony => ({ at: T, pieces: [{ at: T, ms: PIECE }], settled: false, star: 'tau_ceti', ...extra });
		const withColony: GalaxyState = { ...charted, colonies: [colony()], location: 'tau_ceti', surveyed: { tau_ceti: [2] } };
		const flight = { arrivesAt: T + 200, departedAt: T + 100, from: 'tau_ceti', to: 'sol' };
		const staying: GalaxyState = { ...withColony, body: 3, surveyed: { tau_ceti: [2, 3] }, trip: { arrivesAt: T + 200, departedAt: T + 100, from: 3, to: 0 } };
		const loaded = (state: GalaxyState) => {
			galaxyManager.loadState(state);
			return galaxyManager.getState();
		};

		test('a measured star too harsh for the hull is not a location', () => {
			galaxyManager.loadState({ ...charted, location: 'sirius' });
			expect(galaxyManager.location).toBe('sol');
		});

		test('keeps a sound state as saved', () => {
			expect(loaded(staying)).toEqual(staying);
			const fromColony = { ...staying.trip!, from: 2, to: 3 };
			expect(loaded({ ...staying, body: null, surveyed: { tau_ceti: [2] }, trip: fromColony }).trip).toEqual(fromColony);
		});

		test('keeps a trip back to the colony world or to another surveyed body', () => {
			const home = { ...staying.trip!, to: 2 };
			expect(loaded({ ...staying, trip: home }).trip).toEqual(home);
			expect(loaded({ ...staying, surveyed: { tau_ceti: [2, 3, 0] } }).trip).toEqual(staying.trip);
		});

		test('drops colonies of unknown, harsh or unmeasured stars, with a time that is not finite, or that are not objects', () => {
			const bad = [colony({ star: 'nowhere' }), colony({ star: 'sirius' }), colony({ at: Number.NaN }), colony({ at: '5' as never }), null, 7, 'tau_ceti'];
			expect(loaded({ ...charted, colonies: bad as never }).colonies).toEqual([]);
			expect(loaded({ ...EMPTY, colonies: [colony()] }).colonies).toEqual([]);
		});

		test('keeps the first colony of a star, in saved order', () => {
			const colonies = [colony(), colony({ at: T + 5 }), colony({ at: T + 1, star: 'epsilon_indi' })];
			expect(loaded({ ...charted, colonies }).colonies).toEqual([colony(), colony({ at: T + 1, star: 'epsilon_indi' })]);
		});

		const piece = (at: number, ms = PIECE) => ({ at, ms });
		const allPieces = COLONY_PIECES.map(() => piece(T));

		test.each([
			['not an object', [piece(T + 5), 'x', piece(T + 9)], [piece(T + 5)]],
			['without a finite start', [piece(Number.NaN), piece(T)], []],
			['without a finite duration', [piece(T), piece(T, Number.POSITIVE_INFINITY), piece(T + 9)], [piece(T)]],
			['without a duration above 0', [piece(T, 0), piece(T)], []],
			['with a negative duration', [piece(T, -5), piece(T)], []],
			['a fifth', [...allPieces, piece(T + 9)], allPieces],
			['not a list', 'abc', []],
		])('cuts the pieces of a colony at the first one that is %s', (_, saved, kept) => {
			expect(loaded({ ...charted, colonies: [colony({ pieces: saved as never })] }).colonies[0].pieces).toEqual(kept);
		});

		test.each([
			['true and all the pieces', true, allPieces, true],
			['true and some of the pieces', true, allPieces.slice(0, 3), false],
			['the string true and all the pieces', 'true', allPieces, false],
			['1 and all the pieces', 1, allPieces, false],
			['missing and all the pieces', undefined, allPieces, false],
		])('a colony saved settled as %s loads settled: %s', (_, settled, pieces, expected) => {
			expect(loaded({ ...charted, colonies: [colony({ pieces, settled: settled as never })] }).colonies[0].settled).toBe(expected);
		});

		test('a load never pays a finished colony', () => {
			galaxyManager.loadState({ ...charted, colonies: [colony({ pieces: allPieces })] });
			expect(galaxyManager.systems).toBe(0);
			expect(earned()).toBe(0);
		});

		test('keeps the surveyed indices that are whole, in range, unique and open, with the colony world first', () => {
			const load = (surveyed: Record<string, unknown>, colonies = [colony()]) => loaded({ ...charted, colonies, surveyed } as never).surveyed;
			expect(load({ tau_ceti: [2, CETI.bodies.length, -1, 1.5, '2', 2] })).toEqual({ tau_ceti: [2] });
			expect(load({ tau_ceti: [3] })).toEqual({ tau_ceti: [2, 3] });
			expect(load({ tau_ceti: 'x' })).toEqual({ tau_ceti: [2] });
			expect(load({})).toEqual({ tau_ceti: [2] });
			expect(load({ tau_ceti: [2], epsilon_indi: [4], sirius: [0] })).toEqual({ tau_ceti: [2] });
			const indi = [colony({ star: 'epsilon_indi' })];
			expect(load({ epsilon_indi: [4] }, indi)).toEqual({ epsilon_indi: [4] });
			expect(load({ epsilon_indi: [3] }, indi)).toEqual({ epsilon_indi: [4, 3] });
			expect(load({ epsilon_indi: [4, 5] }, indi)).toEqual({ epsilon_indi: [4, 5] });
		});

		test('keeps every survey of a built colony or of one saved before the scanner, a moon and an asteroid included', () => {
			const list = [2, 3, 4, INNER_BELT, ASTEROID, OUTER_BELT, DWARF, COMET];
			for (const pieces of [allPieces, allPieces.slice(0, 1)]) {
				expect(loaded({ ...charted, colonies: [colony({ pieces })], surveyed: { tau_ceti: list } }).surveyed.tau_ceti).toEqual(list);
			}
		});

		test('drops a body and a trip to a deep body at a colony that never launched its deep scan, keeps them with it', () => {
			const at = (extra: Partial<GalaxyColony>) =>
				loaded({ ...withColony, body: OUTER_BELT, colonies: [colony(extra)], surveyed: { tau_ceti: [2, OUTER_BELT] }, trip: { arrivesAt: T + 200, departedAt: T + 100, from: OUTER_BELT, to: COMET } });
			expect(at({ pieces: allPieces }).body).toBeNull();
			expect(at({ pieces: allPieces, deepScanAt: T })).toMatchObject({ body: OUTER_BELT, trip: { to: COMET } });
		});

		test.each([
			['kept with every piece', T + 7, allPieces, T + 7],
			['dropped without every piece', T + 7, allPieces.slice(0, 3), undefined],
			['dropped when not finite', Number.NaN, allPieces, undefined],
			['dropped when not a number', '5', allPieces, undefined],
			['unset stays unset', undefined, allPieces, undefined],
		])('a deep scan time is %s', (_, deepScanAt, pieces, expected) => {
			const [kept] = loaded({ ...charted, colonies: [colony({ deepScanAt: deepScanAt as never, pieces })] }).colonies;
			expect(kept.deepScanAt).toBe(expected);
			expect('deepScanAt' in kept).toBe(expected !== undefined);
		});

		test('a clock set back moves a deep scan launched in the future to the new time', () => {
			galaxyManager.loadState({ ...charted, colonies: [colony({ deepScanAt: T + DAY, pieces: allPieces })], location: 'tau_ceti' });
			galaxyManager.tick(T + DAY - 1);
			expect(galaxyManager.colonies[0].deepScanAt).toBe(T + DAY - 1);
			galaxyManager.tick(T + DAY + 5);
			expect(galaxyManager.colonies[0].deepScanAt).toBe(T + DAY - 1);
		});

		test.each([
			['at Sol', { location: 'sol' }],
			['in a flight', { flight }],
			['at a star without a colony', { colonies: [] }],
			['the colony world', { body: 2 }],
			['a moon before the deep scan', { body: 4, surveyed: { tau_ceti: [2] } }],
			['an asteroid before the deep scan', { body: ASTEROID, surveyed: { tau_ceti: [2] } }],
			['out of range', { body: 11 }],
			['negative', { body: -1 }],
			['not whole', { body: 1.5 }],
			['a string', { body: '3' }],
			['not a number', { body: Number.NaN }],
		])('drops a body that is %s', (_, change) => {
			const state = loaded({ ...staying, ...change } as GalaxyState);
			expect(state.body).toBeNull();
			expect(state.trip).toBeNull();
		});

		test.each([
			['from another body than the ship is at', { from: 2 }],
			['arriving before it departs', { arrivesAt: T + 50 }],
			['departing at a time that is not finite', { departedAt: Number.POSITIVE_INFINITY }],
			['to the body it leaves', { to: 3 }],
			['out of range', { to: 11 }],
			['to a string', { to: '0' }],
		])('drops a trip %s', (_, change) => {
			const state = loaded({ ...staying, trip: { ...staying.trip!, ...change } as never });
			expect(state.trip).toBeNull();
			expect(state.body).toBe(3);
		});

		test.each([
			['at Sol', { location: 'sol' }],
			['in a flight', { flight }],
			['at a star without a colony', { colonies: [] }],
			['to a moon before the Comms mast is paid', { body: null, surveyed: { tau_ceti: [2] }, trip: { arrivesAt: T + 200, departedAt: T + 100, from: 2, to: 4 } }],
		])('drops a trip %s', (_, change) => {
			expect(loaded({ ...staying, ...change } as GalaxyState).trip).toBeNull();
		});
	});

	test('introSeen is true only for a literal true', () => {
		galaxyManager.loadState({ ...EMPTY, introSeen: true });
		expect(galaxyManager.introSeen).toBe(true);
		for (const value of [1, 'true', null, undefined]) {
			galaxyManager.loadState({ ...EMPTY, introSeen: value as never });
			expect(galaxyManager.introSeen).toBe(false);
		}
	});

	test('a state missing a field still loads', () => {
		galaxyManager.loadState({ parts: { rtg: 4 } } as GalaxyState);
		expect(galaxyManager.getState()).toEqual({ ...EMPTY, parts: { rtg: 4 } });
		galaxyManager.loadState({ charts: [STAR_CHART_TARGETS[0]] } as GalaxyState);
		expect(galaxyManager.getState()).toEqual({ ...EMPTY, charts: [STAR_CHART_TARGETS[0]] });
		galaxyManager.loadState({ introSeen: true } as GalaxyState);
		expect(galaxyManager.getState()).toEqual({ ...EMPTY, introSeen: true });
		galaxyManager.loadState({} as GalaxyState);
		expect(galaxyManager.getState()).toEqual(EMPTY);
	});
});

describe('speed-ups', () => {
	const levels = (family: string, count: number) => Array.from({ length: count }, (_, i) => `${family}_${i + 1}`);
	const FLIGHT = [...levels('proton_pulse_yield', 5), ...levels('electron_drive_tuning', 3)];
	const PREFAB = levels('electron_prefab_modules', 2);
	const FASTEST = 0.9 ** 5 * 0.85 ** 3;

	const buy = (id: string) => {
		const { cost } = UPGRADES[id];
		currenciesManager.add(cost.currency, cost.amount);
		expect(gameManager.purchaseUpgrade(id)).toBe(true);
	};

	test('are hidden until the shipyard is unlocked and bought one level after the other', () => {
		periodicManager.identified = [SHIPYARD_ELEMENTS[0]];
		for (const id of [...FLIGHT, ...PREFAB]) expect(UPGRADES[id].condition!(gameManager)).toBe(false);
		periodicManager.identified = ALL_ELEMENTS;
		expect(UPGRADES.proton_pulse_yield_1.condition!(gameManager)).toBe(true);
		expect(UPGRADES.proton_pulse_yield_2.condition!(gameManager)).toBe(false);
		buy('proton_pulse_yield_1');
		expect(UPGRADES.proton_pulse_yield_2.condition!(gameManager)).toBe(true);
	});

	test('every flight level shortens Tau Ceti to the floor of the audit, and a hop home stays HOP_MS', () => {
		readyShip();
		expect(galaxyManager.flightTime('tau_ceti')).toBe(FIRST_FLIGHT_MS);
		FLIGHT.forEach(buy);
		expect(galaxyManager.flightTime('tau_ceti')).toBe(Math.round(FIRST_FLIGHT_MS * FASTEST));
		expect(galaxyManager.flightTimeFrom('sol', 'tau_ceti')).toBe(galaxyManager.flightTime('tau_ceti'));
		landAndFound('tau_ceti', T);
		expect(galaxyManager.flightTime('sol')).toBe(HOP_MS);
		expect(galaxyManager.flightTime('epsilon_indi')).toBe(Math.round(DRIVE.msPerLy * starDistance('tau_ceti', 'epsilon_indi') * FASTEST));
	});

	test('a flight under way keeps its arrival when a level is bought, through a save and a load too', () => {
		readyShip();
		galaxyManager.launch('tau_ceti', T);
		const { arrivesAt } = galaxyManager.flight!;
		FLIGHT.forEach(buy);
		expect(galaxyManager.flight!.arrivesAt).toBe(arrivesAt);
		const state = structuredClone(galaxyManager.getState());
		gameManager.resetLayer(4);
		galaxyManager.loadState(state);
		expect(galaxyManager.flight!.arrivesAt).toBe(arrivesAt);
		galaxyManager.tick(T + 2 * DAY);
		expect(galaxyManager.landed).toEqual({ at: arrivesAt, star: 'tau_ceti' });
	});

	test('a piece bought after both Prefab Modules takes a quarter of the time, an earlier one keeps its own, and the Colonists are paid once', () => {
		landAndFound('tau_ceti', T);
		starlight();
		expect(galaxyManager.buildPiece(T)).toBe(true);
		PREFAB.forEach(buy);
		const times = [T + PIECE, T + PIECE * 1.25, T + PIECE * 1.5];
		times.forEach(at => expect(galaxyManager.buildPiece(at)).toBe(true));
		expect(galaxyManager.colonies[0].pieces.map(({ ms }) => ms)).toEqual([PIECE, PIECE / 4, PIECE / 4, PIECE / 4]);
		const found = earned();
		const last = times[2] + PIECE / 4;
		galaxyManager.tick(last - 1);
		expect(galaxyManager.systems).toBe(0);
		galaxyManager.tick(last);
		galaxyManager.tick(last + DAY);
		expect(galaxyManager.systems).toBe(1);
		expect(earned()).toBe(found + COLONY_COLONISTS);
	});

	test('survive every prestige layer, and the pieces of the build hint follow the live time', () => {
		readyShip();
		PREFAB.forEach(buy);
		FLIGHT.forEach(buy);
		currenciesManager.add(CurrenciesTypes.PROTONS, ELECTRONS_PROTONS_REQUIRED);
		expect(gameManager.electronize()).toBe(true);
		expect(galaxyManager.pieceTime()).toBe(PIECE * 0.25);
		expect(galaxyManager.flightTimeFrom('sol', 'tau_ceti')).toBe(Math.round(FIRST_FLIGHT_MS * FASTEST));
		expect(HINTS.find(({ id }) => id === 'system:build')!.text).toContain(formatDuration(PIECE / 4));
	});

	test('the ship-speed hint shows for an affordable level once the shipyard is open and is done once one is owned', () => {
		const hint = HINTS.find(({ id }) => id === 'atoms:ship-speed')!;
		periodicManager.identified = [];
		currenciesManager.add(CurrenciesTypes.ELECTRONS, UPGRADES.electron_prefab_modules_1.cost.amount);
		expect(hint.show!()).toBe(false);
		periodicManager.identified = ALL_ELEMENTS;
		expect(hint.show!()).toBe(true);
		expect(hint.done!()).toBe(false);
		buy('electron_prefab_modules_1');
		expect(hint.done!()).toBe(true);
	});
});

describe('stars measured from the map', () => {
	/** Within `CHART_RANGE` of Sol and not one of the ship's own targets. */
	const NEAR = 'wolf_359';
	const priceFromSol = 1e13 * starDistance('sol', NEAR) ** 2;

	test("wait for the ship's own charts, then cost Starlight by the square of the distance to the nearest observatory", () => {
		currenciesManager.add(CurrenciesTypes.STARLIGHT, priceFromSol);
		buildTelescope();
		expect(galaxyManager.measurable(NEAR)).toBe(false);
		chartAll();
		expect(galaxyManager.measurable(NEAR)).toBe(true);
		expect(galaxyManager.chartPrice(NEAR)).toBeCloseTo(priceFromSol, 0);
		expect(galaxyManager.measure(NEAR)).toBe(true);
		expect(currenciesManager.getAmount(CurrenciesTypes.STARLIGHT)).toBeCloseTo(0, 0);
		expect(galaxyManager.charts).toContain(NEAR);
		expect(galaxyManager.shipCharts).toBe(CHARTS_NEEDED);
		expect(galaxyManager.progress.charts).toBe(1);
		expect(galaxyManager.measure(NEAR)).toBe(false);
	});

	test('never measure Sol, a ship target or a star the Starlight held does not cover', () => {
		chartAll();
		expect(galaxyManager.measurable('sol')).toBe(false);
		expect(galaxyManager.measurable('tau_ceti')).toBe(false);
		expect(galaxyManager.measure(NEAR)).toBe(false);
		expect(galaxyManager.charts).not.toContain(NEAR);
	});

	test('a settled colony is an observatory, which lowers the price of the stars around it', () => {
		colonizeBoth('tau_ceti', 'epsilon_indi');
		galaxyManager.tick(T + 3 * DAY);
		expect(galaxyManager.observatories).toEqual(['sol', 'tau_ceti', 'epsilon_indi']);
		const nearest = Math.min(...galaxyManager.observatories.map(home => starDistance(home, NEAR)));
		expect(galaxyManager.chartPrice(NEAR)).toBeCloseTo(1e13 * nearest ** 2, 0);
	});
});

describe('drives', () => {
	const GAS = CETI.bodies.find(({ archetype }) => archetype === 'gas')!.index;
	const DAEDALUS = DRIVES.daedalus;
	const fuel = () => {
		landAndFound('tau_ceti', T);
		galaxyManager.surveyed = { tau_ceti: [CETI.colony, GAS] };
	};

	test('Daedalus waits for a gas giant surveyed and its Colonists, then flies ten times faster and twice as far', () => {
		currenciesManager.add(CurrenciesTypes.COLONISTS, DAEDALUS.price);
		readyShip();
		expect(galaxyManager.canBuyDrive('daedalus')).toBe(false);
		fuel();
		const held = colonists();
		expect(galaxyManager.buyDrive('daedalus')).toBe(true);
		expect(colonists()).toBe(held - DAEDALUS.price);
		expect(galaxyManager.drive).toBe(DAEDALUS);
		expect(galaxyManager.flightTime('epsilon_eridani')).toBe(Math.round(DAEDALUS.msPerLy * starDistance('tau_ceti', 'epsilon_eridani')));
		expect(DAEDALUS.msPerLy * 10).toBeCloseTo(DRIVE.msPerLy, 6);
		expect(galaxyManager.buyDrive('daedalus')).toBe(false);
	});

	test('the reach of Daedalus links Epsilon Eridani to Epsilon Indi, past what Orion reaches', () => {
		expect(starDistance('epsilon_indi', 'epsilon_eridani')).toBeGreaterThan(DRIVE.reach);
		expect(starDistance('epsilon_indi', 'epsilon_eridani')).toBeLessThanOrEqual(DAEDALUS.reach);
		galaxyManager.drives = ['daedalus'];
		galaxyManager.shields = ['flare_1'];
		chartAll();
		expect(galaxyManager.reachableFrom('epsilon_indi')).toContain('epsilon_eridani');
	});

	test('ship:daedalus shows once a gas giant is surveyed and is done by the drive, map:measure by a star measured', () => {
		const daedalus = HINTS.find(({ id }) => id === 'ship:daedalus')!;
		const measure = HINTS.find(({ id }) => id === 'map:measure')!;
		readyShip();
		expect(daedalus.show!()).toBe(false);
		fuel();
		expect(daedalus.show!()).toBe(true);
		currenciesManager.add(CurrenciesTypes.COLONISTS, DAEDALUS.price);
		expect(galaxyManager.buyDrive('daedalus')).toBe(true);
		expect(daedalus.done!()).toBe(true);

		expect(measure.show!()).toBe(false);
		galaxyManager.colonies = galaxyManager.colonies.map(colony => ({ ...colony, settled: true }));
		/** A reachable star still without a colony comes first. */
		expect(measure.show!()).toBe(false);
		galaxyManager.colonies = galaxyManager.frontier.filter(star => star !== 'sol').map(star => ({ at: T, pieces: [], settled: true, star }));
		expect(measure.show!()).toBe(true);
		expect(measure.done!()).toBe(false);
		currenciesManager.add(CurrenciesTypes.STARLIGHT, galaxyManager.chartPrice('wolf_359'));
		expect(galaxyManager.measure('wolf_359')).toBe(true);
		expect(measure.done!()).toBe(true);
	});

	test('a load keeps the drives bought and measured stars, and drops unknown ids and Orion', () => {
		fuel();
		galaxyManager.loadState({ ...galaxyManager.getState(), charts: [...STAR_CHART_TARGETS, 'wolf_359', 'sol', 'nowhere'], drives: ['daedalus', 'orion', 'warp'] as GalaxyState['drives'] });
		expect(galaxyManager.drives).toEqual(['daedalus']);
		expect(galaxyManager.charts).toEqual([...STAR_CHART_TARGETS, 'wolf_359']);
		galaxyManager.loadState({ ...galaxyManager.getState(), drives: undefined as unknown as GalaxyState['drives'] });
		expect(galaxyManager.drives).toEqual([]);
	});
});

describe('colonies past the first three', () => {
	const STARS = ['tau_ceti', 'epsilon_indi', 'epsilon_eridani', 'omicron2_eridani', '82_g_eridani'];
	const settle = (stars: readonly string[]) => {
		galaxyManager.colonies = stars.map(star => ({ at: 0, pieces: COLONY_PIECES.map(() => ({ at: 0, ms: 1 })), settled: true, star }));
		galaxyManager.surveyed = Object.fromEntries(stars.map(star => [star, [generateSystem(STARS_BY_ID[star]).colony]]));
	};

	test('pay the listed price once more than the colony before them', () => {
		const base = COLONY_PIECES[1].price.amount;
		expect([0, 1, 2, 3, 4].map(index => colonyPiecePrice(index, 1).amount)).toEqual([base, base, base, 2 * base, 3 * base]);
		galaxyManager.colonies = STARS.slice(0, 4).map((star, index) => ({ at: 0, pieces: index === 3 ? [] : COLONY_PIECES.map(() => ({ at: 0, ms: 1 })), settled: index < 3, star }));
		expect(galaxyManager.nextPiecePrice('omicron2_eridani')).toEqual({ ...COLONY_PIECES[0].price, amount: 2 * COLONY_PIECES[0].price.amount });
		expect(galaxyManager.nextPiecePrice('tau_ceti')).toBeNull();
	});

	test('add their worlds at 1/sqrt of their rank past the first three, the first three in full', () => {
		settle(STARS);
		const worldOf = (star: string) => generateSystem(STARS_BY_ID[star]).bodies[generateSystem(STARS_BY_ID[star]).colony];
		const expected = STARS.reduce((sum, star, index) => sum + worldOf(star).starlight * (index < 3 ? 1 : 1 / Math.sqrt(index - 1)), 0);
		expect(galaxyManager.bodyStarlight).toBeCloseTo(expected, 6);
		expect(STARS.map(star => galaxyManager.weightOf(worldOf(star).id))).toEqual([1, 1, 1, 1 / Math.SQRT2, 1 / Math.sqrt(3)]);
	});
});
