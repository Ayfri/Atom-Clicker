import { CurrenciesTypes } from '#data/currencies.js';
import { CHARTS_NEEDED, COLONY_PIECES, FIRST_FLIGHT_MS, PAID_PART_IDS, PAID_PARTS, STAR_CHART_TARGETS } from '#data/starship.js';
import { ELEMENTS } from '#data/elements.js';
import { HINTS } from '#data/hints.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
import { autopilotPlan, flyShip, settleSystem } from '#helpers/managers/shipAutopilot.js';
import { beforeEach, describe, expect, test } from 'bun:test';

const T = 1_700_000_000_000;
const SECOND = 1000;

/** Plays `hours` of one-second ticks until `done`, and returns the clock it stopped at. */
function play(from: number, hours: number, step: (now: number) => void, done: () => boolean) {
	let now = from;
	for (const end = from + hours * 3_600_000; now < end && !done(); now += SECOND) {
		galaxyManager.tick(now, SECOND);
		step(now);
	}
	return now;
}

beforeEach(() => {
	gameManager.resetAll();
	periodicManager.identified = ELEMENTS.map(({ z }) => z);
	galaxyManager.parts = Object.fromEntries(PAID_PART_IDS.map(id => [id, PAID_PARTS[id].price.amount]));
	galaxyManager.charts = STAR_CHART_TARGETS.slice(0, CHARTS_NEEDED);
	currenciesManager.add(CurrenciesTypes.STARLIGHT, 1e18);
});

describe('system autopilot', () => {
	test('builds, surveys and deep scans the colony the ship is at, and never flies away', () => {
		galaxyManager.launch('tau_ceti', T);
		galaxyManager.tick(T + FIRST_FLIGHT_MS);
		galaxyManager.foundColony(T + FIRST_FLIGHT_MS);
		play(T + FIRST_FLIGHT_MS, 12, settleSystem, () => galaxyManager.systemDone);
		expect(galaxyManager.systemDone).toBe(true);
		expect(galaxyManager.colonies[0].pieces).toHaveLength(COLONY_PIECES.length);
		expect(galaxyManager.location).toBe('tau_ceti');
		expect(galaxyManager.flight).toBeNull();
	});

	test('founds nothing by itself', () => {
		galaxyManager.launch('tau_ceti', T);
		galaxyManager.tick(T + FIRST_FLIGHT_MS);
		settleSystem(T + FIRST_FLIGHT_MS);
		expect(galaxyManager.colonies).toHaveLength(0);
	});
});

describe('ship autopilot', () => {
	test('leaves Sol, founds the colony, then waits for the system to be done', () => {
		const landed = play(T, 40, flyShip, () => galaxyManager.colonies.length === 1);
		expect(galaxyManager.colonies).toHaveLength(1);
		const { location } = galaxyManager;
		play(landed, 2, flyShip, () => false);
		expect(galaxyManager.location).toBe(location);
		expect(galaxyManager.flight).toBeNull();
	});

	test('with both on, settles every measured star the ship survives and measures none', () => {
		const { charts } = galaxyManager;
		const reachable = galaxyManager.frontier.length;
		const both = (now: number) => {
			settleSystem(now);
			flyShip(now);
		};
		play(T, 200, both, () => galaxyManager.systems === reachable && galaxyManager.systemDone);
		expect(reachable).toBeGreaterThan(1);
		expect(galaxyManager.systems).toBe(reachable);
		expect(galaxyManager.nextLeg()).toBeNull();
		expect(galaxyManager.flight).toBeNull();
		expect(galaxyManager.charts).toBe(charts);
	});

	test('stays home while the ship is not finished', () => {
		galaxyManager.parts = {};
		flyShip(T);
		expect(galaxyManager.flight).toBeNull();
	});
});

describe('autopilot plan', () => {
	const labels = (now: number, on: { ship: boolean; system: boolean }) => autopilotPlan(now, on).map(({ label }) => label);
	const BOTH = { ship: true, system: true };

	test('tells the flight with its arrival, then what follows the landing', () => {
		galaxyManager.launch('tau_ceti', T);
		const [now, ...next] = autopilotPlan(T + SECOND, BOTH);
		expect(now).toEqual({ active: true, at: T + FIRST_FLIGHT_MS, label: 'Flying to Tau Ceti' });
		expect(next.map(({ label }) => label)).toEqual(['Found the colony', 'Build the Orbital station', 'Deep scan']);
		expect(next.some(({ active }) => active)).toBe(false);
	});

	test('at a colony, lists what runs first and never more than four steps', () => {
		galaxyManager.launch('tau_ceti', T);
		const landed = T + FIRST_FLIGHT_MS;
		galaxyManager.tick(landed);
		expect(labels(landed, { ship: false, system: true })).toEqual(['Waiting for you to found the colony']);
		galaxyManager.foundColony(landed);
		galaxyManager.buildPiece(landed);
		expect(labels(landed, BOTH)[0]).toBe('Building the Orbital station');
		expect(labels(landed, { ship: true, system: false })[0]).toBe('Waiting for this system to be done');
		play(landed, 12, now => {
			const plan = autopilotPlan(now, BOTH);
			expect(plan.length).toBeGreaterThan(0);
			expect(plan.length).toBeLessThanOrEqual(4);
			expect(new Set(plan.map(({ label }) => label)).size).toBe(plan.length);
			settleSystem(now);
		}, () => galaxyManager.systemDone);
		expect(labels(landed + 12 * 3_600_000, { ship: false, system: true })).toEqual(['Everything here is done']);
	});

	test('says what it saves for when the Starlight is short, and nothing with both off', () => {
		galaxyManager.launch('tau_ceti', T);
		galaxyManager.tick(T + FIRST_FLIGHT_MS);
		galaxyManager.foundColony(T + FIRST_FLIGHT_MS);
		currenciesManager.currencies[CurrenciesTypes.STARLIGHT].amount = 0;
		expect(labels(T + FIRST_FLIGHT_MS, BOTH)[0]).toBe('Saving Starlight for the Orbital station');
		expect(labels(T, { ship: false, system: false })).toEqual([]);
	});
});

describe('toggles', () => {
	test('the game tick runs an autopilot only once its skill is owned and its toggle is on', () => {
		const tick = () => gameManager.tick(SECOND);
		gameManager.settings.automation.ship = true;
		gameManager.skillUpgrades = [];
		tick();
		expect(galaxyManager.flight).toBeNull();
		gameManager.settings.automation.ship = false;
		gameManager.skillUpgrades = ['colonyShipAutopilot'];
		tick();
		expect(galaxyManager.flight).toBeNull();
		gameManager.settings.automation.ship = true;
		tick();
		expect(galaxyManager.flight).not.toBeNull();
	});

	test('system:auto shows while an owned autopilot is off and is done once both are on', () => {
		const hint = HINTS.find(({ id }) => id === 'system:auto')!;
		const { automation } = gameManager.settings;
		automation.ship = automation.system = false;
		gameManager.skillUpgrades = [];
		expect(hint.show!()).toBe(false);
		gameManager.skillUpgrades = ['colonySystemAutopilot'];
		expect(hint.show!()).toBe(true);
		automation.system = true;
		expect(hint.show!()).toBe(false);
		expect(hint.done!()).toBe(false);
		automation.ship = true;
		expect(hint.done!()).toBe(true);
	});
});
