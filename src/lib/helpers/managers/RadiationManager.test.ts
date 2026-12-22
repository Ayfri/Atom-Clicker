import { beforeEach, describe, expect, test } from 'bun:test';
import { CurrenciesTypes } from '#data/currencies.js';
import { RADIATION_UPGRADES } from '#data/radiationUpgrades.js';
import { ROD_MATERIALS } from '#data/rods.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { IONIZE_CPM, IONIZE_CPM_STEP, IONIZE_HOLD_SECONDS, MASS_PER_ELECTRON, radiationManager } from '#helpers/managers/RadiationManager.svelte.js';

beforeEach(() => {
	gameManager.resetAll();
	radiationManager.unlock();
	radiationManager.random = () => 1;
});

describe('fuel', () => {
	test('turns electrons into mass and counts it for the daily quest', () => {
		currenciesManager.add(CurrenciesTypes.ELECTRONS, 100);
		expect(gameManager.injectFuel(40)).toBe(true);
		expect(gameManager.electrons).toBe(60);
		expect(radiationManager.mass).toBeCloseTo(40 * MASS_PER_ELECTRON);
		expect(gameManager.dailyStats.fuelInjected).toBeCloseTo(40 * MASS_PER_ELECTRON);
	});

	test('refuses more than the bank, nothing, negative and NaN amounts', () => {
		currenciesManager.add(CurrenciesTypes.ELECTRONS, 10);
		for (const amount of [11, 0, -100, NaN]) expect(gameManager.injectFuel(amount), `${amount}`).toBe(false);
		expect(radiationManager.mass).toBe(0);
		expect(gameManager.electrons).toBe(10);
		expect(gameManager.dailyStats.fuelInjected).toBe(0);
	});
});

describe('reactor', () => {
	test('output follows mass and control, capped by the coolant', () => {
		radiationManager.mass = 10;
		radiationManager.setControlRodLevel(0.5);
		expect(radiationManager.currentCpm).toBe(50);
		expect(radiationManager.radiationMultiplier).toBe(2);
		radiationManager.mass = 1e9;
		expect(radiationManager.currentCpm).toBe(radiationManager.maxCpm);
		radiationManager.setControlRodLevel(7);
		expect(radiationManager.controlRodLevel).toBe(1);
	});

	test('the offline closed form lands where many small ticks do', () => {
		radiationManager.upgradeLevels = { breeder_reactor: 5 };
		radiationManager.setControlRodLevel(0.8);
		radiationManager.mass = 500;
		const startMass = radiationManager.mass;
		for (let i = 0; i < 36_000; i++) radiationManager.tick(100);
		const ticked = radiationManager.mass;

		radiationManager.mass = startMass;
		radiationManager.tickOffline(3600);
		expect(radiationManager.mass / ticked).toBeCloseTo(1, 2);
	});

	test('an unfuelled or locked core never moves', () => {
		expect(radiationManager.tickOffline(3600)).toBe(1);
		radiationManager.tick(1000);
		expect(radiationManager.mass).toBe(0);
	});
});

describe('upgrades', () => {
	const ID = 'coolant_pumps';

	test('buying the maximum gets the levels announced and leaves less than the next price', () => {
		currenciesManager.add(CurrenciesTypes.ELECTRONS, 500);
		const announced = radiationManager.affordableLevels(ID);
		expect(announced).toBeGreaterThan(1);
		expect(radiationManager.purchaseMaxUpgrade(ID)).toBe(announced);
		expect(radiationManager.upgradeLevels[ID]).toBe(announced);
		expect(gameManager.electrons).toBeGreaterThanOrEqual(0);
		expect(radiationManager.affordableLevels(ID)).toBe(0);
	});

	test('buying the maximum stops at the last level', () => {
		currenciesManager.add(CurrenciesTypes.ELECTRONS, 1e12);
		const { maxLevel } = RADIATION_UPGRADES[ID];
		expect(radiationManager.affordableLevels(ID)).toBe(maxLevel);
		expect(radiationManager.purchaseMaxUpgrade(ID)).toBe(maxLevel);
		expect(radiationManager.purchaseMaxUpgrade(ID)).toBe(0);
	});
});

describe('control rods', () => {
	test('the tier is kept through a reset and an Ionize', () => {
		radiationManager.rods = 2;
		radiationManager.reset();
		expect(radiationManager.rods).toBe(2);

		radiationManager.upgradeLevels = { coolant_pumps: 20 };
		radiationManager.setControlRodLevel(1);
		for (let i = 0; i < IONIZE_HOLD_SECONDS; i++) {
			radiationManager.mass = 1e6;
			radiationManager.tick(1000);
		}
		expect(gameManager.ionize()).toBe(true);
		expect(radiationManager.rods).toBe(2);
		expect(radiationManager.getState().rods).toBe(2);
	});

	test('a loaded tier that is not a whole tier of the ladder falls back to steel', () => {
		const state = { controlRodLevel: 0.5, mass: 0, unlocked: true };
		for (const rods of [-1, 2.5, ROD_MATERIALS.length, 99, NaN, 'x', null, undefined]) {
			radiationManager.loadState({ ...state, rods: rods as number });
			expect(radiationManager.rods, `${rods}`).toBe(0);
		}
		radiationManager.loadState({ ...state, rods: ROD_MATERIALS.length - 1 });
		expect(radiationManager.rods).toBe(ROD_MATERIALS.length - 1);
	});
});

describe('ionize', () => {
	/** A flooded core runs at its coolant cap: 20 pump levels reach 11,000 CPM, 17 stop at 9,500, under the first line. */
	const holdAt = (coolantPumps: number, seconds: number) => {
		radiationManager.upgradeLevels = { coolant_pumps: coolantPumps };
		radiationManager.setControlRodLevel(1);
		for (let i = 0; i < seconds; i++) {
			radiationManager.mass = 1e6;
			radiationManager.tick(1000);
		}
	};

	test('needs the line held for a full minute without a break', () => {
		holdAt(20, IONIZE_HOLD_SECONDS - 1);
		expect(radiationManager.currentCpm).toBeGreaterThanOrEqual(IONIZE_CPM);
		expect(gameManager.ionize()).toBe(false);
		holdAt(17, 1);
		expect(radiationManager.ionizeHold).toBe(0);
	});

	test('resets the run, empties electrons and the core, keeps photon upgrades and raises the line', () => {
		gameManager.photonUpgrades = { photon_efficiency: 1 };
		gameManager.skillUpgrades = ['unlockLevels'];
		gameManager.radiationUpgrades = { fuel: 1 };
		currenciesManager.add(CurrenciesTypes.ELECTRONS, 50);
		currenciesManager.add(CurrenciesTypes.PHOTONS, 50);
		holdAt(20, IONIZE_HOLD_SECONDS);
		expect(radiationManager.ionizeReady).toBe(true);

		expect(gameManager.ionize()).toBe(true);
		expect(gameManager.totalIonizesAllTime).toBe(1);
		expect(gameManager.electrons).toBe(0);
		expect(gameManager.photons).toBe(0);
		expect(radiationManager.mass).toBe(0);
		expect(radiationManager.ionizeHold).toBe(0);
		expect(radiationManager.ionizeCpm).toBe(IONIZE_CPM + IONIZE_CPM_STEP);
		expect(gameManager.photonUpgrades).toEqual({ photon_efficiency: 1 });
		expect(gameManager.radiationUpgrades).toEqual({});
		expect(gameManager.skillUpgrades).toEqual(['unlockLevels']);
	});
});
