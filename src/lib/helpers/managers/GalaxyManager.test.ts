import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { CurrenciesTypes } from '#data/currencies.js';
import { HINTS } from '#data/hints.js';
import { NEARBY_STARS, starDistance } from '#data/stars.js';
import {
	CHARTS_NEEDED,
	CHARTS_PART,
	DRIVE,
	FIRST_FLIGHT_MS,
	HOP_MS,
	PAID_PART_IDS,
	PAID_PARTS,
	type PaidPartId,
	PART_IDS,
	SHIPYARD_ELEMENTS,
	STAR_CHART_TARGETS,
} from '#data/starship.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
import { loadSavedState, SAVE_KEY, serializeSaveState, validateAndRepairGameState } from '#helpers/save/saves.js';
import type { GalaxyState } from '#lib/types/game.js';

const storage = new Map<string, string>();

beforeAll(() => {
	spyOn(console, 'log').mockImplementation(() => {});
	spyOn(console, 'error').mockImplementation(() => {});
	globalThis.localStorage = {
		clear: () => storage.clear(),
		getItem: key => storage.get(key) ?? null,
		key: index => [...storage.keys()][index] ?? null,
		get length() {
			return storage.size;
		},
		removeItem: key => void storage.delete(key),
		setItem: (key, value) => void storage.set(key, value),
	};
});

/** Bun shares globals between test files, so the spies and the storage shim must not outlive this one. */
afterAll(() => {
	mock.restore();
	Reflect.deleteProperty(globalThis, 'localStorage');
});

afterEach(() => storage.clear());

const EMPTY: GalaxyState = { charts: [], flight: null, introSeen: false, location: 'sol', parts: {} };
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
	for (const id of PAID_PART_IDS) {
		grant(id);
		galaxyManager.pourPart(id, 1);
	}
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

describe('reachable', () => {
	test('is empty before the charts, then the two Sun-like targets in catalogue order', () => {
		expect(galaxyManager.reachable).toEqual([]);
		chartAll();
		expect(galaxyManager.reachable).toEqual(['epsilon_indi', 'tau_ceti']);
		expect(NEARBY_STARS.map(star => star.id).filter(id => galaxyManager.reachable.includes(id))).toEqual(galaxyManager.reachable);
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
