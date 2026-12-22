import { beforeEach, describe, expect, test } from 'bun:test';
import { CHROMATIC_UPGRADES } from '#data/chromatic.js';
import { CurrenciesTypes } from '#data/currencies.js';
import { reactorCeiling, TOP_RODS } from '#data/rods.js';
import { SHIELD_HOLD_MS, SHIELDS } from '#data/starship.js';
import { chromaticManager } from '#helpers/managers/ChromaticManager.svelte.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
import { IONIZE_HOLD_SECONDS, radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
import { reactorTarget, steerReactor } from '#helpers/managers/reactorAutopilot.js';

const STEP_MS = 1000;
const tick = () => gameManager.tick(STEP_MS, true, true);
const electrons = (amount: number) => (currenciesManager.currencies[CurrenciesTypes.ELECTRONS].amount = amount);

beforeEach(() => {
	gameManager.resetAll();
	radiationManager.unlock();
	radiationManager.random = () => 1;
	/** 11,000 CPM of cap, over the first ionization line of 10,000. */
	radiationManager.upgradeLevels = { coolant_pumps: 20 };
	gameManager.skillUpgrades = ['colonyReactorAutopilot'];
	gameManager.settings.automation.reactor = true;
});

describe('steering', () => {
	test('fuels the core with the whole Electron count that puts it 20% over the line and holds the output just over it', () => {
		const held = 1_000_000;
		electrons(held);
		steerReactor(gameManager);

		const line = radiationManager.ionizeCpm;
		expect(radiationManager.currentCpm).toBeGreaterThanOrEqual(line);
		expect(radiationManager.currentCpm).toBeLessThanOrEqual(line * 1.03 + 1e-6);
		/** The 12,000 CPM level needs 1,200 mass at full rods, 12,000 Electrons at 0.1 mass each. */
		expect(held - gameManager.electrons).toBeGreaterThanOrEqual(12_000);
		expect(held - gameManager.electrons).toBeLessThanOrEqual(12_001);
	});

	test('falls back to the smaller count that holds the line when the player cannot pay the full one', () => {
		electrons(11_000);
		steerReactor(gameManager);
		expect(11_000 - gameManager.electrons).toBeGreaterThanOrEqual(10_300);
		expect(11_000 - gameManager.electrons).toBeLessThanOrEqual(10_301);
		expect(radiationManager.currentCpm).toBeGreaterThanOrEqual(radiationManager.ionizeCpm);
	});

	test('lowers the rods instead of adding fuel when the core already holds more than the line needs', () => {
		radiationManager.mass = 5000;
		electrons(1000);
		steerReactor(gameManager);
		expect(gameManager.electrons).toBe(1000);
		expect(radiationManager.controlRodLevel).toBeLessThan(1);
		expect(radiationManager.currentCpm).toBeCloseTo(radiationManager.ionizeCpm * 1.03);
	});

	test('adds nothing without the whole count, never a partial one', () => {
		electrons(10_000);
		const rods = radiationManager.controlRodLevel;
		steerReactor(gameManager);
		expect(gameManager.electrons).toBe(10_000);
		expect(radiationManager.mass).toBe(0);
		expect(radiationManager.controlRodLevel).toBe(rods);
	});

	test('leaves the core alone with the toggle off or the skill missing', () => {
		electrons(1_000_000);
		gameManager.settings.automation.reactor = false;
		tick();
		gameManager.settings.automation.reactor = true;
		gameManager.skillUpgrades = [];
		tick();
		expect(radiationManager.mass).toBe(0);
		expect(gameManager.electrons).toBe(1_000_000);

		gameManager.skillUpgrades = ['colonyReactorAutopilot'];
		tick();
		expect(radiationManager.mass).toBeGreaterThan(0);
	});

	test('does nothing when the cap sits under the line', () => {
		radiationManager.upgradeLevels = {};
		electrons(1_000_000);
		steerReactor(gameManager);
		expect(radiationManager.mass).toBe(0);
	});
});

describe('the hold', () => {
	test('refuels in occasional bursts, never on consecutive ticks while the core stays over the line', () => {
		electrons(1_000_000);
		const inserts: number[] = [];
		for (let second = 0; second < 40; second++) {
			const seq = radiationManager.lastBombard.seq;
			tick();
			if (radiationManager.lastBombard.seq !== seq) inserts.push(second);
			if (second > 0) expect(radiationManager.currentCpm).toBeGreaterThanOrEqual(radiationManager.ionizeCpm);
		}
		expect(inserts.length).toBeGreaterThanOrEqual(2);
		expect(inserts.length).toBeLessThanOrEqual(6);
		for (let i = 1; i < inserts.length; i++) expect(inserts[i] - inserts[i - 1]).toBeGreaterThan(3);
	});

	test('keeps the line past the minute an Ionize needs, and never Ionizes', () => {
		electrons(1_000_000);
		for (let second = 0; second <= IONIZE_HOLD_SECONDS; second++) tick();
		expect(radiationManager.ionizeReady).toBe(true);
		expect(gameManager.totalIonizesAllTime).toBe(0);

		for (let second = 0; second < 5 * IONIZE_HOLD_SECONDS; second++) {
			tick();
			expect(radiationManager.currentCpm).toBeGreaterThanOrEqual(radiationManager.ionizeCpm);
		}
		expect(gameManager.totalIonizesAllTime).toBe(0);
	});

	test('holds the ceiling of the fitted rods once the line is out of their reach for good', () => {
		electrons(1e9);
		radiationManager.ionizes = 1000;
		tick();
		expect(radiationManager.mass).toBe(0);

		radiationManager.upgradeLevels = { coolant_pumps: 20, fusion_ignition: 10 };
		chromaticManager.upgradeLevels = { blue_coolant: CHROMATIC_UPGRADES.blue_coolant.maxLevel };
		for (let second = 0; second < 30; second++) tick();
		expect(radiationManager.currentCpm).toBeCloseTo(reactorCeiling(radiationManager.rods));
	});

	test('an Ionize still empties the Electrons and the core, so the next run starts from nothing', () => {
		electrons(1_000_000);
		for (let second = 0; second <= IONIZE_HOLD_SECONDS; second++) tick();
		expect(gameManager.ionize()).toBe(true);
		expect(gameManager.electrons).toBe(0);
		tick();
		expect(radiationManager.mass).toBe(0);
	});
});

describe('the shield test', () => {
	const core = (mass: number) => {
		periodicManager.identified = [SHIELDS.flare_1.element];
		radiationManager.upgradeLevels = { coolant_pumps: 300 };
		radiationManager.rods = TOP_RODS;
		radiationManager.mass = mass;
		radiationManager.setControlRodLevel(1);
	};

	test('holds the shield CPM, not the line, while the core can reach it', () => {
		core(1_000_000);
		tick();
		expect(galaxyManager.testing).toBe('flare_1');
		expect(reactorTarget()).toBe(SHIELDS.flare_1.cpm);

		for (let second = 0; second < SHIELD_HOLD_MS / STEP_MS; second++) tick();
		expect(galaxyManager.tested).toEqual(['flare_1']);
	});

	test('keeps to the ionization line when the core cannot reach the shield', () => {
		core(100);
		electrons(1_000_000);
		tick();
		expect(galaxyManager.testing).toBe('flare_1');
		expect(reactorTarget()).toBe(radiationManager.ionizeCpm);
		expect(radiationManager.currentCpm).toBeGreaterThanOrEqual(radiationManager.ionizeCpm);
	});
});
