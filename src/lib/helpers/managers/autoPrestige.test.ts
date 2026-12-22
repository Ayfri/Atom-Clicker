import { beforeEach, describe, expect, test } from 'bun:test';
import { CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
import { HINTS } from '#data/hints.js';
import { SKILL_UPGRADES, SYSTEM_SKILLS } from '#data/skillTree.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { MIN_AUTO_RUN_MS, PLATEAU_RUN_MS } from '#helpers/managers/autoPrestige.js';
import { PROTONS_ATOMS_REQUIRED } from '#lib/constants.js';

const PROTONIZE = 'colonyAutoProtonize';
const ELECTRONIZE = 'colonyAutoElectronize';

const hold = (currency: CurrencyName, amount: number) => (currenciesManager.currencies[currency].amount = amount);
/** Atoms for a Protonize that gives exactly `gain` Protons. */
const withProtonGain = (gain: number) => hold(CurrenciesTypes.ATOMS, gain ** 2 * PROTONS_ATOMS_REQUIRED);
/** A tick on a run old enough for an automatic prestige. */
const tick = () => {
	gameManager.runStartedAt = gameManager.clock() - MIN_AUTO_RUN_MS;
	gameManager.tick(1000, true, true);
};

beforeEach(() => {
	gameManager.resetAll();
	gameManager.skillUpgrades = [PROTONIZE, ELECTRONIZE];
	gameManager.settings.automation.protonize = gameManager.settings.automation.electronize = true;
});

describe('auto Protonize', () => {
	test('fires once the gain reaches 5x the one the run started from, not before', () => {
		withProtonGain(10);
		tick();
		for (const gain of [20, 49]) {
			withProtonGain(gain);
			tick();
		}
		expect(gameManager.totalProtonisesAllTime).toBe(0);

		withProtonGain(50);
		tick();
		expect(gameManager.totalProtonisesAllTime).toBe(1);
		expect(gameManager.protons).toBe(50);
	});

	test('the next one waits for 5x the gain of the last Protonize, a manual one included', () => {
		withProtonGain(20);
		tick();
		withProtonGain(100);
		gameManager.protonise();
		withProtonGain(400);
		tick();
		expect(gameManager.totalProtonisesAllTime).toBe(1);
		withProtonGain(500);
		tick();
		expect(gameManager.totalProtonisesAllTime).toBe(2);
	});

	test('a load restarts from the gain the run holds, so a reload never fires one', () => {
		withProtonGain(10);
		tick();
		withProtonGain(30);
		gameManager.loadSaveData(gameManager.getCurrentState());
		tick();
		expect(gameManager.totalProtonisesAllTime).toBe(0);
		withProtonGain(150);
		tick();
		expect(gameManager.totalProtonisesAllTime).toBe(1);
	});

	test('never ends a run younger than MIN_AUTO_RUN_MS, whatever the gain', () => {
		withProtonGain(1);
		tick();
		withProtonGain(1000);
		gameManager.runStartedAt = gameManager.clock() - MIN_AUTO_RUN_MS + 60_000;
		gameManager.tick(1000, true, true);
		expect(gameManager.totalProtonisesAllTime).toBe(0);
		tick();
		expect(gameManager.totalProtonisesAllTime).toBe(1);
	});

	test('after PLATEAU_RUN_MS a run ends on any gain above the last one, so a plateau never stops prestiges', () => {
		withProtonGain(100);
		tick();
		withProtonGain(120);
		tick();
		expect(gameManager.totalProtonisesAllTime).toBe(0);
		gameManager.runStartedAt = gameManager.clock() - PLATEAU_RUN_MS;
		gameManager.tick(1000, true, true);
		expect(gameManager.totalProtonisesAllTime).toBe(1);
	});

	test('does nothing with the toggle off or the skill missing', () => {
		withProtonGain(1);
		tick();
		withProtonGain(1000);
		gameManager.settings.automation.protonize = false;
		tick();
		gameManager.settings.automation.protonize = true;
		gameManager.skillUpgrades = [];
		tick();
		expect(gameManager.totalProtonisesAllTime).toBe(0);
	});

	test('an Ionize restarts both gains from 0, so the next run Protonizes at the first gain', () => {
		withProtonGain(1000);
		tick();
		gameManager.autoPrestige.ionized();
		withProtonGain(1);
		tick();
		expect(gameManager.totalProtonisesAllTime).toBe(1);
	});
});

describe('auto Electronize', () => {
	const withProtons = (protons: number) => hold(CurrenciesTypes.PROTONS, protons);

	test('fires at 5x the last Electron gain and then lets the next Protonize fire at any gain', () => {
		withProtons(1e10);
		withProtonGain(10);
		tick();
		expect(gameManager.totalElectronizesAllTime).toBe(0);

		withProtons(1e17);
		tick();
		expect(gameManager.totalElectronizesAllTime).toBe(0);

		withProtons(1e18);
		tick();
		expect(gameManager.totalElectronizesAllTime).toBe(1);
		expect(gameManager.totalProtonisesAllTime).toBe(0);
		expect(gameManager.electrons).toBe(10);

		withProtonGain(3);
		tick();
		expect(gameManager.totalProtonisesAllTime).toBe(1);
	});

	test('does nothing below 5x the last gain, with the toggle off or the skill missing', () => {
		withProtons(1e10);
		tick();
		withProtons(1e17);
		tick();
		expect(gameManager.totalElectronizesAllTime).toBe(0);

		withProtons(1e18);
		gameManager.settings.automation.electronize = false;
		tick();
		gameManager.settings.automation.electronize = true;
		gameManager.skillUpgrades = [PROTONIZE];
		tick();
		expect(gameManager.totalElectronizesAllTime).toBe(0);
	});
});

describe('forecast', () => {
	const forecast = (runMs: number) => {
		gameManager.runStartedAt = gameManager.clock() - runMs;
		return gameManager.autoPrestige.forecast(gameManager, 'protonize');
	};

	test('counts down to the shortest run at 5x the last gain and to the plateau above it', () => {
		gameManager.autoPrestige.protonized(100);
		withProtonGain(500);
		expect(forecast(MIN_AUTO_RUN_MS - 90_500)).toStartWith('Next in 1m 30s.');
		expect(forecast(PLATEAU_RUN_MS)).toStartWith('Next in 0s.');
		withProtonGain(200);
		expect(forecast(PLATEAU_RUN_MS - 90_500)).toBe('Next in 1m 30s, sooner at 5x the last gain (now 2x).');
	});

	test('names no time while nothing would fire', () => {
		expect(forecast(0)).toBe('Waiting for a first gain.');
		gameManager.autoPrestige.protonized(100);
		withProtonGain(50);
		expect(forecast(PLATEAU_RUN_MS)).toBe('Waiting to beat the last gain (now 0.5x).');
	});
});

describe('colony skills', () => {
	const hint = (id: string) => HINTS.find(entry => entry.id === id)!;
	const settle = (count: number) =>
		(galaxyManager.colonies = Array.from({ length: count }, (_, i) => ({ at: 0, pieces: [], settled: true, star: `star${i}` })));

	test('each skill needs its settled Systems and is paid in Decay events', () => {
		gameManager.skillUpgrades = ['autoClicker'];
		currenciesManager.add(CurrenciesTypes.DECAY_EVENTS, 1e9);
		expect(SYSTEM_SKILLS.map(({ id, systems }) => [id, systems])).toEqual([
			[PROTONIZE, 1],
			[ELECTRONIZE, 2],
			['colonyReactorAutopilot', 3],
			['colonySystemAutopilot', 4],
			['colonyShipAutopilot', 8],
		]);
		expect(gameManager.purchaseSkill(PROTONIZE)).toBe(false);
		settle(1);
		expect(gameManager.purchaseSkill(PROTONIZE)).toBe(true);
		expect(gameManager.purchaseSkill(ELECTRONIZE)).toBe(false);
		expect(currenciesManager.getAmount(CurrenciesTypes.DECAY_EVENTS)).toBe(1e9 - SKILL_UPGRADES[PROTONIZE].cost.amount);
		settle(2);
		expect(gameManager.purchaseSkill(ELECTRONIZE)).toBe(true);
	});

	test('atoms:colony-automation shows with a settled System and is done once every colony skill is owned', () => {
		const colony = hint('atoms:colony-automation');
		gameManager.skillUpgrades = ['autoClicker'];
		expect(colony.show!()).toBe(false);
		settle(1);
		expect(colony.show!()).toBe(true);
		expect(colony.done!()).toBe(false);

		gameManager.skillUpgrades = ['autoClicker', PROTONIZE];
		expect(colony.show!()).toBe(false);
		expect(colony.done!()).toBe(false);
		settle(2);
		expect(colony.show!()).toBe(true);
		gameManager.skillUpgrades = ['autoClicker', ...SYSTEM_SKILLS.map(({ id }) => id)];
		expect(colony.done!()).toBe(true);
	});

	test('atoms:auto-toggle shows for a skill with its toggle off and points at its button and is done once every toggle is on', () => {
		const toggle = hint('atoms:auto-toggle');
		gameManager.settings.automation.protonize = gameManager.settings.automation.electronize = false;
		gameManager.skillUpgrades = ['autoClicker'];
		expect(toggle.show!()).toBe(false);
		gameManager.skillUpgrades = ['autoClicker', PROTONIZE];
		expect(toggle.show!()).toBe(true);
		expect(toggle.done!()).toBe(false);

		gameManager.settings.automation.protonize = true;
		expect(toggle.show!()).toBe(false);
		expect(toggle.done!()).toBe(false);

		gameManager.settings.automation.reactor = false;
		gameManager.skillUpgrades = ['autoClicker', PROTONIZE, ELECTRONIZE, 'colonyReactorAutopilot'];
		gameManager.settings.automation.electronize = true;
		expect(toggle.show!()).toBe(true);
		expect(toggle.targets).toContain('#nav-ionize');
		gameManager.settings.automation.reactor = true;
		expect(toggle.done!()).toBe(true);
	});
});
