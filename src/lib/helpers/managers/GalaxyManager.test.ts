import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { zs } from '#data/elements.js';
import { CHARTS_NEEDED, PAID_PART_IDS, PAID_PARTS, type PaidPartId, PART_IDS } from '#data/starship.js';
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

beforeEach(() => {
	gameManager.resetAll();
	periodicManager.identified = zs('U Po Fe Ti');
});

const price = (id: PaidPartId) => PAID_PARTS[id].price;
const held = (id: PaidPartId) => currenciesManager.getAmount(price(id).currency);
const grant = (id: PaidPartId, times = 1) => currenciesManager.add(price(id).currency, price(id).amount * times);
const chartAll = () => ['a', 'b', 'c', 'd', 'e', 'f'].forEach(id => galaxyManager.chart(id));

describe('unlock', () => {
	test('needs Uranium and Polonium both identified', () => {
		periodicManager.identified = zs('U');
		expect(galaxyManager.unlocked).toBe(false);
		periodicManager.identified = zs('Po Fe Ti');
		expect(galaxyManager.unlocked).toBe(false);
		periodicManager.identified = zs('U Po');
		expect(galaxyManager.unlocked).toBe(true);
	});

	test('a locked shipyard takes no payment and no chart', () => {
		periodicManager.identified = zs('U Fe Ti');
		grant('pulse');
		expect(galaxyManager.pourPart('pulse', 1)).toBe(0);
		expect(galaxyManager.chart('a')).toBe(false);
		expect(held('pulse')).toBe(price('pulse').amount);
		expect(galaxyManager.getState()).toEqual({ charts: [], parts: {} });
	});
});

describe('pourPart', () => {
	test('refuses a part whose elements are not all identified', () => {
		periodicManager.identified = zs('U Po Fe');
		grant('hull');
		expect(galaxyManager.pourPart('hull', 1)).toBe(0);
		expect(held('hull')).toBe(price('hull').amount);
		periodicManager.identified = zs('U Po Fe Ti');
		expect(galaxyManager.pourPart('hull', 1)).toBe(1);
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

	test.each(PAID_PART_IDS)('%s spends its own resource and no other', id => {
		for (const part of PAID_PART_IDS) grant(part);
		galaxyManager.pourPart(id, 0.5);
		for (const part of PAID_PART_IDS) expect(held(part)).toBe(part === id ? price(part).amount / 2 : price(part).amount);
	});
});

describe('chart', () => {
	test('takes six distinct stars, refuses a repeat and a seventh', () => {
		for (let i = 1; i <= CHARTS_NEEDED; i++) {
			expect(galaxyManager.chart(`star-${i}`)).toBe(true);
			expect(galaxyManager.progress.charts).toBe(i / CHARTS_NEEDED);
			expect(galaxyManager.chart(`star-${i}`)).toBe(false);
		}
		expect(galaxyManager.chart('star-7')).toBe(false);
		expect(galaxyManager.charts).toEqual(Array.from({ length: CHARTS_NEEDED }, (_, i) => `star-${i + 1}`));
	});
});

describe('shipReady', () => {
	test('only once the three paid parts and the charts are all complete', () => {
		expect(PART_IDS.every(id => galaxyManager.progress[id] === 0)).toBe(true);
		for (const id of PAID_PART_IDS) {
			grant(id);
			galaxyManager.pourPart(id, 1);
			expect(galaxyManager.shipReady).toBe(false);
		}
		for (const id of ['a', 'b', 'c', 'd', 'e']) galaxyManager.chart(id);
		expect(galaxyManager.shipReady).toBe(false);
		galaxyManager.chart('f');
		expect(galaxyManager.shipReady).toBe(true);
	});

	test('stays false with the charts done and one part half paid', () => {
		chartAll();
		for (const id of PAID_PART_IDS) {
			grant(id);
			galaxyManager.pourPart(id, id === 'rtg' ? 0.5 : 1);
		}
		expect(galaxyManager.shipReady).toBe(false);
	});
});

describe('save', () => {
	function build() {
		chartAll();
		grant('hull');
		grant('pulse');
		galaxyManager.pourPart('hull', 0.4);
		galaxyManager.pourPart('pulse', 1);
		return structuredClone(galaxyManager.getState());
	}

	test('getState and loadState round trip', () => {
		const state = build();
		gameManager.resetAll();
		expect(galaxyManager.getState()).toEqual({ charts: [], parts: {} });
		galaxyManager.loadState(state);
		expect(galaxyManager.getState()).toEqual(state);
		expect(galaxyManager.progress.hull).toBeCloseTo(0.4);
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
		expect(state?.galaxy).toEqual({ charts: [], parts: {} });
	});

	test('survives every prestige layer', () => {
		const state = build();
		gameManager.resetLayer(4);
		expect(galaxyManager.getState()).toEqual(state);
	});

	test('a full reset empties the shipyard', () => {
		build();
		gameManager.reset();
		expect(galaxyManager.getState()).toEqual({ charts: [], parts: {} });
	});
});

describe('loadState sanitising', () => {
	test('drops unknown parts and the charts entry of a parts record', () => {
		galaxyManager.loadState({ charts: [], parts: { charts: 3, hull: 5, warp: 9 } as GalaxyState['parts'] });
		expect(galaxyManager.parts).toEqual({ hull: 5 });
	});

	test('clamps a paid amount to the price and treats negative and non-finite ones as nothing', () => {
		galaxyManager.loadState({ charts: [], parts: { hull: price('hull').amount * 10, pulse: -5, rtg: Number.NaN } });
		expect(galaxyManager.parts).toEqual({ hull: price('hull').amount });
		galaxyManager.loadState({ charts: [], parts: { hull: Number.POSITIVE_INFINITY, pulse: Number.NEGATIVE_INFINITY } });
		expect(galaxyManager.parts).toEqual({});
	});

	test('deduplicates charts, cuts them to the number needed and drops empty or non-string ids', () => {
		galaxyManager.loadState({ charts: ['a', 'a', 'b', '', 7 as never, 'c', 'd', 'e', 'f', 'g', 'h'], parts: {} });
		expect(galaxyManager.charts).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
	});

	test('a state missing a field still loads', () => {
		galaxyManager.loadState({ parts: { rtg: 4 } } as GalaxyState);
		expect(galaxyManager.getState()).toEqual({ charts: [], parts: { rtg: 4 } });
		galaxyManager.loadState({ charts: ['a'] } as GalaxyState);
		expect(galaxyManager.getState()).toEqual({ charts: ['a'], parts: {} });
		galaxyManager.loadState({} as GalaxyState);
		expect(galaxyManager.getState()).toEqual({ charts: [], parts: {} });
	});
});
