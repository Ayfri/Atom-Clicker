import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { CurrenciesTypes } from '#data/currencies.js';
import { CHARTS_NEEDED, CHARTS_PART, PAID_PART_IDS, PAID_PARTS, type PaidPartId, PART_IDS, SHIPYARD_ELEMENTS, STAR_CHART_TARGETS } from '#data/starship.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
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

const EMPTY: GalaxyState = { charts: [], introSeen: false, parts: {} };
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
