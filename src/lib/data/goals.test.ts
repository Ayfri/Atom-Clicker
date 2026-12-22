import { beforeEach, describe, expect, test } from 'bun:test';
import { COSMOS_INSTRUMENTS, COSMOS_OBJECTS, COSMOS_OBJECTS_BY_ID, SPECTROSCOPE_ID } from '#data/cosmos.js';
import { CurrenciesTypes } from '#data/currencies.js';
import { ELEMENT_COUNT, ELEMENTS, zs } from '#data/elements.js';
import { elementStep, skillStep } from '#data/goalSteps.js';
import { currentGoal, type Goal, GOALS } from '#data/goals.js';
import { getRadiationUpgradeCost, RADIATION_UPGRADES } from '#data/radiationUpgrades.js';
import { RealmTypes } from '#data/realms.js';
import { SKILL_UPGRADES } from '#data/skillTree.js';
import { PAID_PART_IDS, PAID_PARTS, SHIELD_HOLD_MS, SHIELD_IDS, SHIELDS, SHIPYARD_ELEMENTS, STAR_CHART_TARGETS } from '#data/starship.js';
import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
import { IONIZE_CPM, IONIZE_HOLD_SECONDS, radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
import { PROTONS_ATOMS_REQUIRED } from '#lib/constants.js';
import { floodReactor, payEveryPart } from '../../../tests/galaxyFixtures.js';
import { playHonestRun } from '../../../tests/simulatedRun.js';

const ALL_SKILLS = Object.keys(SKILL_UPGRADES);
const HALOGENS = ELEMENTS.filter(({ family }) => family === 'halogen').map(({ z }) => z);
const PART_ELEMENTS = [...new Set(PAID_PART_IDS.flatMap(id => PAID_PARTS[id].elements))];

beforeEach(() => {
	gameManager.resetAll();
});

/** Everything the goals before the Ionize ask for, each side goal passed by a later main goal or owned. */
function passElectronize() {
	gameManager.totalGeneratorsPurchasedAllTime = 1;
	gameManager.totalUpgradesPurchasedAllTime = 1;
	gameManager.skillUpgrades = ALL_SKILLS;
	gameManager.totalProtonisesAllTime = 1;
	gameManager.totalElectronizesAllTime = 1;
	radiationManager.unlock();
}

/** The Spectroscope owned, an element read and a family complete: the next main goal is the shipyard. */
function passTable() {
	passElectronize();
	radiationManager.ionizes = 1;
	cosmosManager.discovered = [COSMOS_OBJECTS.find(({ given }) => !given)!.id];
	cosmosManager.instruments = [SPECTROSCOPE_ID];
	periodicManager.identified = [...SHIPYARD_ELEMENTS, ...HALOGENS];
}

const synthetic = (done: boolean[], sides: number[] = []): Goal[] =>
	done.map((isDone, index) => ({ done: () => isDone, id: `g${index}`, side: sides.includes(index) ? true : undefined, step: () => ({ label: `g${index}` }), title: `g${index}` }));

describe('currentGoal', () => {
	test('starts on the first generator, with its cost as the target', () => {
		const goal = currentGoal();
		expect(goal.id).toBe('atoms:generator');
		expect(goal.step().progress).toMatchObject({ current: 0, currency: CurrenciesTypes.ATOMS, target: 20 });
	});

	test('a done main goal passes every goal before it, a side goal only shows after the last done main goal', () => {
		expect(currentGoal(synthetic([true, false, true, false], [1])).id).toBe('g3');
		expect(currentGoal(synthetic([true, false, true, false])).id).toBe('g3');
		expect(currentGoal(synthetic([true, true, false, false], [2])).id).toBe('g2');
		expect(currentGoal(synthetic([true, false, true, false], [2])).id).toBe('g1');
		expect(currentGoal(synthetic([false, true, false], [1])).id).toBe('g0');
		expect(currentGoal(synthetic([true, true, true], [2])).id).toBe('g2');
	});

	test('a save whose early all-time counters read 0 starts after its furthest main goal', () => {
		passTable();
		gameManager.totalGeneratorsPurchasedAllTime = 0;
		gameManager.totalUpgradesPurchasedAllTime = 0;
		gameManager.totalProtonisesAllTime = 0;
		gameManager.totalElectronizesAllTime = 0;
		expect(currentGoal().id).toBe('galaxy:ship');
	});

	test('replaying the measured late-game order never moves the goal back, and every side goal is current once its predecessors are passed', () => {
		const ids = GOALS.map(({ id }) => id);
		const finished = new Set<string>();
		const replay = GOALS.map((goal): Goal => ({ ...goal, done: () => finished.has(goal.id) }));
		const current = () => currentGoal(replay).id;

		GOALS.forEach(({ id, side }, index) => {
			if (!side) return;
			finished.clear();
			ids.slice(0, index).forEach(before => finished.add(before));
			expect(current(), id).toBe(id);
		});

		finished.clear();
		let furthest = 0;
		const timeline = [
			...ids.slice(0, ids.indexOf('galaxy:colony')),
			...['galaxy:colony', 'radiation:rods', 'galaxy:settle', 'galaxy:survey', 'galaxy:shield', 'galaxy:colonies', 'cosmos:sky', 'table:all', 'galaxy:daedalus', 'galaxy:shields'],
		];
		const expected: Record<string, string> = {
			'galaxy:colonies': 'cosmos:sky',
			'galaxy:colony': 'galaxy:settle',
			'galaxy:daedalus': 'galaxy:shields',
			'galaxy:shields': 'end',
			'galaxy:settle': 'galaxy:survey',
			'galaxy:shield': 'galaxy:colonies',
			'galaxy:survey': 'galaxy:body-study',
			'radiation:rods': 'galaxy:settle',
			'table:all': 'galaxy:daedalus',
		};
		for (const id of timeline) {
			finished.add(id);
			const next = current();
			expect(ids.indexOf(next), id).toBeGreaterThanOrEqual(furthest);
			furthest = ids.indexOf(next);
			if (expected[id]) expect(next, id).toBe(expected[id]);
		}
	});

	test('Every reachable star is only done once the Flare shield, which widens the reach, is owned', () => {
		const goal = GOALS.find(({ id }) => id === 'galaxy:colonies')!;
		const settleReachable = () => (galaxyManager.colonies = galaxyManager.reachable.map(star => ({ at: 0, pieces: [], settled: true, star })));
		galaxyManager.charts = [...STAR_CHART_TARGETS];
		settleReachable();
		expect(goal.done()).toBe(false);
		galaxyManager.shields = ['flare_1'];
		settleReachable();
		expect(goal.done()).toBe(true);
	});

	test('stays on the Photon Realm for a player past Protonize and Offline Progress with 5B Atoms', () => {
		gameManager.totalGeneratorsPurchasedAllTime = 1;
		gameManager.totalUpgradesPurchasedAllTime = 1;
		gameManager.skillUpgrades = ['offlineProgress', 'unlockLevels'];
		gameManager.totalProtonisesAllTime = 1;
		currenciesManager.add(CurrenciesTypes.ATOMS, 5e9);
		const goal = currentGoal();
		expect(goal.id).toBe('skill:purpleRealm');
		expect(goal.step().progress).toMatchObject({ current: 5e9, target: 10e9 });
	});

	test('with the Ionize reached, the goal moves through the Cosmos to the shipyard, the ship and the first colony', () => {
		passTable();
		periodicManager.identified = [...HALOGENS];
		expect(currentGoal().id).toBe('galaxy:shipyard');
		periodicManager.identified = [...SHIPYARD_ELEMENTS, ...HALOGENS];
		const ship = currentGoal();
		expect(ship.id).toBe('galaxy:ship');
		expect(ship.step()).toMatchObject({
			label: expect.stringContaining('Truss'),
			place: 'ship',
			progress: { currency: CurrenciesTypes.STARLIGHT, target: PAID_PARTS.truss.price.amount },
		});

		periodicManager.identified = [...new Set([...PART_ELEMENTS, ...HALOGENS])];
		payEveryPart();
		STAR_CHART_TARGETS.forEach(id => galaxyManager.chart(id));
		const colony = currentGoal();
		expect(colony.id).toBe('galaxy:colony');
		expect(colony.step()).toMatchObject({ label: expect.stringContaining('Launch toward'), place: 'map' });
	});

	test('never moves back over an honest run, and every step reads its state without throwing', () => {
		let furthest = 0;
		playHonestRun('balanced', 6, () => {
			const goal = currentGoal();
			goal.step();
			const index = GOALS.indexOf(goal);
			expect(index).toBeGreaterThanOrEqual(furthest);
			furthest = index;
		});
		expect(furthest).toBeGreaterThanOrEqual(GOALS.findIndex(({ id }) => id === 'skill:collider'));
	}, 60_000);
});

describe('skillStep', () => {
	test('names the first missing requirement on the way to a skill, then the skill itself', () => {
		gameManager.skillUpgrades = ['unlockLevels'];
		expect(skillStep('stabilityField').label).toContain(SKILL_UPGRADES.offlineProgress.name);
		gameManager.skillUpgrades = ['unlockLevels', 'offlineProgress'];
		expect(skillStep('stabilityField')).toMatchObject({
			label: expect.stringContaining(SKILL_UPGRADES.stabilityField.name),
			progress: { currency: CurrenciesTypes.PROTONS, target: SKILL_UPGRADES.stabilityField.cost.amount },
		});
	});

	test('opens the Skill Tree once the skill is affordable, and points at the Atom Realm until then', () => {
		expect(skillStep('unlockLevels').place).toEqual({ realm: 'atoms' });
		currenciesManager.add(CurrenciesTypes.ATOMS, SKILL_UPGRADES.unlockLevels.cost.amount);
		expect(skillStep('unlockLevels').place).toEqual({ modal: 'skill-tree' });
	});
});

describe('Ionize goal', () => {
	beforeEach(() => {
		passElectronize();
	});

	test('follows the reactor from fuel to cap, line, hold and the Ionize modal', () => {
		const step = () => {
			const goal = currentGoal();
			expect(goal.id).toBe('radiation:ionize');
			return goal.step();
		};
		expect(step().label).toContain('core mass');

		radiationManager.mass = 10;
		radiationManager.setControlRodLevel(1);
		const pumps = getRadiationUpgradeCost(RADIATION_UPGRADES.coolant_pumps, 0);
		expect(step()).toMatchObject({ label: expect.stringContaining('Electronize for Coolant Pumps'), progress: { currency: CurrenciesTypes.ELECTRONS, target: pumps } });
		currenciesManager.add(CurrenciesTypes.ELECTRONS, pumps);
		expect(step()).toMatchObject({ label: expect.stringContaining('Buy Coolant Pumps'), place: { realm: RealmTypes.RADIATION } });

		radiationManager.upgradeLevels = { coolant_pumps: 18 };
		expect(step()).toMatchObject({ label: expect.stringContaining('past the line'), progress: { target: IONIZE_CPM } });

		floodReactor();
		radiationManager.ionizeHold = 23;
		expect(step()).toMatchObject({ label: 'Hold the line', progress: { current: 23, target: IONIZE_HOLD_SECONDS } });

		radiationManager.ionizeHold = IONIZE_HOLD_SECONDS;
		expect(step()).toEqual({ label: 'Ionize now', place: { modal: 'ionize' } });
	});

	test('asks for the Radiation Realm skill while the reactor is closed', () => {
		radiationManager.unlocked = false;
		expect(currentGoal().step().label).toContain('Buy');
	});
});

describe('elementStep', () => {
	beforeEach(() => {
		radiationManager.ionizes = 1;
		cosmosManager.instruments = [SPECTROSCOPE_ID];
	});

	test('a source locked behind a Cosmos object names it in the Cosmos', () => {
		const [be] = zs('Be');
		const step = elementStep(be);
		expect(step.label).toContain(COSMOS_OBJECTS_BY_ID.cosmic_rays.name);
		expect(step.place).toHaveProperty('cosmos');
	});

	test('a forged element opens the Table on it, with the share already paid', () => {
		periodicManager.sites = { bigbang: { index: 1, level: 0, progress: 0 } };
		periodicManager.paid = { 1: 0.25 };
		expect(elementStep(1)).toMatchObject({ label: 'Read Hydrogen', place: { table: 1 }, progress: { share: 0.25 } });
	});

	test('every element leads to something to do and never loops, whatever the Table holds', () => {
		for (let z = 1; z <= ELEMENT_COUNT; z++) expect(elementStep(z).label, ELEMENTS[z - 1].name).toBeString();
		periodicManager.active = ['bigbang'];
		for (let z = 1; z <= ELEMENT_COUNT; z++) expect(elementStep(z).label, ELEMENTS[z - 1].name).toBeString();
	});
});

describe('shield goal', () => {
	test('walks from the rods and the reactor cap to the hold and the purchase', () => {
		passTable();
		periodicManager.identified = [...new Set([...PART_ELEMENTS, ...HALOGENS, ...zs('Pb')])];
		payEveryPart();
		STAR_CHART_TARGETS.forEach(id => galaxyManager.chart(id));
		galaxyManager.colonies = [{ at: 0, pieces: [], settled: true, star: 'tau_ceti' }];
		galaxyManager.surveyed = { tau_ceti: [0, 1] };
		radiationManager.rods = 4;
		const goal = GOALS.find(({ id }) => id === 'galaxy:shield')!;
		expect(goal.step().label).toContain('reactor cap');
		floodReactor();
		expect(goal.step()).toMatchObject({ label: expect.stringContaining('Hold 300K CPM'), progress: { leftMs: SHIELD_HOLD_MS, totalMs: SHIELD_HOLD_MS } });
		radiationManager.mass = 100;
		expect(goal.step()).toMatchObject({ progress: { current: radiationManager.currentCpm, target: 300_000 } });
		galaxyManager.tested = ['flare_1'];
		const colonists = { current: 0, currency: CurrenciesTypes.COLONISTS, target: SHIELDS.flare_1.colonists };
		expect(goal.step()).toMatchObject({ label: expect.stringContaining('Launch toward'), place: 'map', progress: colonists });
		galaxyManager.colonies = [{ at: 0, pieces: [], settled: false, star: 'tau_ceti' }];
		expect(goal.step()).toMatchObject({ label: expect.stringContaining('Fly back to'), progress: colonists });
		currenciesManager.add(CurrenciesTypes.COLONISTS, SHIELDS.flare_1.colonists);
		expect(goal.step()).toMatchObject({ label: 'Fit Flare shield I', place: 'ship' });
	});

	test('once the reactor upgrades are maxed, the cap is raised by Blue Coolant in the Prism', () => {
		periodicManager.identified = [...PART_ELEMENTS, ...zs('Pb')];
		radiationManager.rods = 4;
		radiationManager.upgradeLevels = { coolant_pumps: 20, fusion_ignition: 10 };
		const goal = GOALS.find(({ id }) => id === 'galaxy:shield')!;
		expect(goal.step()).toMatchObject({ label: expect.stringContaining('Blue Coolant'), place: { realm: 'photons' } });
	});

	test('a later shield opens new stars without undoing the goal of the ones Flare shield I opened', () => {
		const goal = GOALS.find(({ id }) => id === 'galaxy:colonies')!;
		galaxyManager.charts = [...STAR_CHART_TARGETS];
		galaxyManager.shields = ['flare_1'];
		galaxyManager.colonies = ['tau_ceti', 'epsilon_indi'].map(star => ({ at: 0, pieces: [], settled: true, star }));
		expect(goal.done()).toBe(false);
		galaxyManager.colonies = [...galaxyManager.colonies, { at: 0, pieces: [], settled: true, star: 'epsilon_eridani' }];
		expect(goal.done()).toBe(true);
		galaxyManager.shields = ['flare_1', 'flare_2'];
		expect(galaxyManager.frontier).toContain('barnards_star');
		expect(goal.done()).toBe(true);
	});

	test('after Daedalus, the ladder names the next shield to test, then its Colonists, until every kind of star is shielded', () => {
		const goal = GOALS.find(({ id }) => id === 'galaxy:shields')!;
		periodicManager.identified = [...new Set([...PART_ELEMENTS, ...HALOGENS, ...zs('Pb'), ...zs('B')])];
		radiationManager.rods = 4;
		floodReactor();
		galaxyManager.tested = ['flare_1'];
		galaxyManager.shields = ['flare_1'];
		expect(goal.step().label).toContain('Hold 300K CPM');
		galaxyManager.tested = ['flare_1', 'flare_2'];
		currenciesManager.add(CurrenciesTypes.COLONISTS, SHIELDS.flare_2.colonists);
		expect(goal.step()).toMatchObject({ label: 'Fit Flare shield II', place: 'ship' });
		galaxyManager.shields = [...SHIELD_IDS];
		expect(goal.done()).toBe(false);
		galaxyManager.drives = ['daedalus'];
		expect(goal.done()).toBe(true);
	});
});

describe('colonyStep', () => {
	const NOW = 10_000_000;
	const colony = (pieces: { at: number; ms: number }[]) => {
		gameManager.tickTime = NOW;
		galaxyManager.colonies = [{ at: 0, pieces, settled: false, star: 'tau_ceti' }];
		return GOALS.find(({ id }) => id === 'galaxy:settle')!.step();
	};
	const built = { at: NOW - 600_000, ms: 300_000 };

	test('counts the last piece down before settling, wherever the ship is', () => {
		expect(colony([built, built, built, { at: NOW - 100_000, ms: 300_000 }])).toMatchObject({ label: expect.stringContaining('Building'), progress: { leftMs: 200_000 } });
	});

	test('settles once every piece is built, and never sends the ship back to a colony that is fully paid', () => {
		const step = colony([built, built, built, built]);
		expect(step.label).toContain('Settling');
		expect(step.place).toBeUndefined();
	});

	test('sends the ship back only to pay a piece', () => {
		expect(colony([built])).toMatchObject({ label: expect.stringContaining('Fly back to'), place: 'map' });
		galaxyManager.location = 'tau_ceti';
		expect(GOALS.find(({ id }) => id === 'galaxy:settle')!.step().label).toContain('Build');
	});
});

describe('cosmosStep', () => {
	test('the last instrument reaches every object the sky can show, so "Every object found" is real', () => {
		const reach = Math.max(...COSMOS_INSTRUMENTS.filter(({ tool }) => !tool).map(instrument => instrument.reach));
		const faintest = Math.max(...COSMOS_OBJECTS.filter(({ given }) => !given).map(({ magnitude }) => magnitude));
		expect(reach).toBeGreaterThanOrEqual(faintest);
		for (const { era, id } of COSMOS_OBJECTS.filter(({ given }) => !given)) {
			expect(COSMOS_INSTRUMENTS.some(instrument => instrument.era === era), id).toBe(true);
		}
	});
});

test('the first reset goal points at the Protonize modal once the atoms are there', () => {
	currenciesManager.add(CurrenciesTypes.ATOMS, PROTONS_ATOMS_REQUIRED);
	gameManager.totalGeneratorsPurchasedAllTime = 1;
	gameManager.totalUpgradesPurchasedAllTime = 1;
	gameManager.skillUpgrades = ['offlineProgress', 'unlockLevels'];
	const goal = currentGoal();
	expect(goal.id).toBe('atoms:protonize');
	expect(goal.step().place).toEqual({ modal: 'protonise' });
});
