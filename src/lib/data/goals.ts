import { COSMOS_OBJECTS, SPECTROSCOPE_ID } from '#data/cosmos.js';
import { CurrenciesTypes } from '#data/currencies.js';
import { ELEMENT_COUNT } from '#data/elements.js';
import { FeatureTypes } from '#data/features.js';
import { GENERATOR_TYPES, GENERATORS } from '#data/generators.js';
import {
	atColonyStep,
	colonyStep,
	cosmosStep,
	daedalusStep,
	elementsStep,
	familyStep,
	type GoalPlace,
	type GoalStep,
	inSolSky,
	ionizeStep,
	partStep,
	rodsStep,
	shieldStep,
	skillStep,
	tableStep,
} from '#data/goalSteps.js';
import { familyProgress } from '#data/hints.js';
import { RealmTypes } from '#data/realms.js';
import { TOP_RODS } from '#data/rods.js';
import { STARS_BY_ID } from '#data/stars.js';
import { CHARTS_NEEDED, SHIPYARD_ELEMENTS, STAR_CHART_TARGETS, survivableKinds } from '#data/starship.js';
import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
import { ELECTRONS_PROTONS_REQUIRED, PROTONS_ATOMS_REQUIRED } from '#lib/constants.js';

export interface Goal {
	/** Reads only what survives every prestige, so a goal never comes back once passed. */
	done: () => boolean;
	id: string;
	/** Its timing varies against its neighbours, so it never blocks: shown when everything before it is passed, skipped once any later main goal is done. */
	side?: true;
	step: () => GoalStep;
	title: string;
}

const FIRST_GENERATOR = GENERATORS[GENERATOR_TYPES[0]];

const ATOM_REALM: GoalPlace = { realm: RealmTypes.ATOMS };

const owns = (skill: string) => gameManager.skillUpgrades.includes(skill);

const protonizeStep = (): GoalStep =>
	gameManager.atoms >= PROTONS_ATOMS_REQUIRED ?
		{ label: 'Protonize now', place: { modal: 'protonise' } }
	:	{ label: 'Gather Atoms to Protonize', place: ATOM_REALM, progress: { current: gameManager.atoms, currency: CurrenciesTypes.ATOMS, target: PROTONS_ATOMS_REQUIRED } };

/** Protons only come from Protonizing, so the Protonize reset is where to go while they run short. */
const electronizeStep = (): GoalStep => {
	if (gameManager.protons >= ELECTRONS_PROTONS_REQUIRED) return { label: 'Electronize now', place: { modal: 'electronize' } };
	return {
		label: 'Protonize for more Protons to Electronize',
		place: gameManager.atoms >= PROTONS_ATOMS_REQUIRED ? { modal: 'protonise' } : ATOM_REALM,
		progress: { current: gameManager.protons, currency: CurrenciesTypes.PROTONS, target: ELECTRONS_PROTONS_REQUIRED },
	};
};

const hasStudy = () => Object.keys(cosmosManager.studies).length > 0 || cosmosManager.studying !== null;
const FLARE_KINDS = survivableKinds(['flare_1']);
/** The ship's own chart targets Flare shield I opens: a star measured from the map or opened by a later shield must not undo a goal already passed. */
const FLARE_TARGETS = STAR_CHART_TARGETS.filter(star => FLARE_KINDS.includes(STARS_BY_ID[star].kind));
const allSettled = () =>
	galaxyManager.shipCharts === CHARTS_NEEDED && FLARE_TARGETS.every(star => galaxyManager.colonies.some(colony => colony.star === star && colony.settled));

/**
 * In the order a player meets them, from the first click to the end of the current content. A done main goal passes every goal before it, so a main goal
 * has to come strictly after the ones it can never precede, and anything that can finish out of order is a side goal.
 */
export const GOALS: Goal[] = [
	{
		done: () => gameManager.totalGeneratorsPurchasedAllTime > 0,
		id: 'atoms:generator',
		step: () => ({
			label: gameManager.canAfford(FIRST_GENERATOR.cost) ? `Buy a ${FIRST_GENERATOR.name}` : 'Click the atom',
			place: ATOM_REALM,
			progress: { current: gameManager.atoms, currency: FIRST_GENERATOR.cost.currency, target: FIRST_GENERATOR.cost.amount },
		}),
		title: 'First generator',
	},
	{
		done: () => gameManager.totalUpgradesPurchasedAllTime > 0,
		id: 'atoms:upgrade',
		step: () => ({ label: 'Buy an upgrade', place: ATOM_REALM }),
		title: 'Upgrades',
	},
	{ done: () => owns('unlockLevels'), id: 'skill:unlockLevels', step: () => skillStep('unlockLevels'), title: 'Skill Tree & Levels' },
	{ done: () => owns('offlineProgress'), id: 'skill:offlineProgress', side: true, step: () => skillStep('offlineProgress'), title: 'Offline progress' },
	{
		done: () => gameManager.totalProtonisesAllTime > 0,
		id: 'atoms:protonize',
		step: protonizeStep,
		title: 'Protonize',
	},
	{ done: () => gameManager.features[FeatureTypes.PURPLE_REALM], id: 'skill:purpleRealm', step: () => skillStep('purpleRealm'), title: 'Photon Realm' },
	{ done: () => owns('stabilityField'), id: 'skill:stabilityField', side: true, step: () => skillStep('stabilityField'), title: 'Stability Field' },
	{ done: () => owns('collider'), id: 'skill:collider', side: true, step: () => skillStep('collider'), title: 'The Collider' },
	{
		done: () => owns('higgsOverdrive'),
		id: 'skill:higgsOverdrive',
		side: true,
		step: () =>
			currenciesManager.getEarnedAllTime(CurrenciesTypes.HIGGS_BOSON) > 0 ?
				skillStep('higgsOverdrive')
			:	{ ...skillStep('higgsOverdrive'), label: 'Catch the Higgs Boson bonus', place: ATOM_REALM },
		title: 'Overdrive',
	},
	{
		done: () => gameManager.totalElectronizesAllTime > 0,
		id: 'atoms:electronize',
		step: electronizeStep,
		title: 'Electronize',
	},
	{ done: () => gameManager.features[FeatureTypes.RADIATION_REALM], id: 'skill:radiationRealm', step: () => skillStep('radiationRealm'), title: 'Radiation Realm' },
	{ done: () => gameManager.totalIonizesAllTime > 0, id: 'radiation:ionize', step: ionizeStep, title: 'Ionize' },
	{ done: () => cosmosManager.discovered.length > 0, id: 'cosmos:observe', step: cosmosStep, title: 'The Cosmos' },
	{
		done: hasStudy,
		id: 'cosmos:study',
		side: true,
		step: () => inSolSky({ label: 'Study an object for more Starlight', place: { cosmos: null } }),
		title: 'Studies',
	},
	{ done: () => cosmosManager.instruments.includes(SPECTROSCOPE_ID), id: 'cosmos:spectroscope', step: cosmosStep, title: 'Spectroscope' },
	{ done: () => periodicManager.identified.length > 0, id: 'table:identify', step: tableStep, title: 'Periodic Table' },
	{ done: () => galaxyManager.unlocked, id: 'galaxy:shipyard', step: () => elementsStep(SHIPYARD_ELEMENTS, 'Aluminium and Titanium'), title: 'Shipyard' },
	{ done: () => familyProgress().some(({ lit, size }) => lit === size), id: 'table:family', side: true, step: familyStep, title: 'Element families' },
	{ done: () => galaxyManager.shipReady, id: 'galaxy:ship', step: partStep, title: 'Starship' },
	{ done: () => galaxyManager.colonies.length > 0, id: 'galaxy:colony', step: colonyStep, title: 'First colony' },
	{ done: () => galaxyManager.colonies.some(({ settled }) => settled), id: 'galaxy:settle', step: colonyStep, title: 'Colony' },
	{
		done: () => galaxyManager.surveyedBodies.length > galaxyManager.colonies.length,
		id: 'galaxy:survey',
		side: true,
		step: () => atColonyStep('Tap a signal, send the ship, hold to survey'),
		title: 'Survey',
	},
	{
		done: () => Object.keys(galaxyManager.studies).length > 0 || galaxyManager.studying !== null,
		id: 'galaxy:body-study',
		side: true,
		step: () => atColonyStep('Study a surveyed world from its colony'),
		title: 'World studies',
	},
	{
		done: () => galaxyManager.sunFound.length > 0,
		id: 'galaxy:sun',
		side: true,
		step: () => atColonyStep("Find the Sun from your colony's sky"),
		title: 'A new sky',
	},
	/** The tiers come with the Lead and absorbers a player identifies, hafnium before the first colony and europium oxide around it. */
	{ done: () => radiationManager.rods === TOP_RODS, id: 'radiation:rods', side: true, step: rodsStep, title: 'Control rods' },
	{ done: () => galaxyManager.shields.includes('flare_1'), id: 'galaxy:shield', step: () => shieldStep('flare_1'), title: 'Flare shield I' },
	/** The shield widens the reach, so the stars it adds are part of the goal: it never reads done before the shield and never comes back. */
	{ done: () => galaxyManager.shields.includes('flare_1') && allSettled(), id: 'galaxy:colonies', step: colonyStep, title: 'Every reachable star' },
	{
		done: () => cosmosManager.nextInstrument === null && COSMOS_OBJECTS.every(({ given, id }) => given || cosmosManager.discovered.includes(id)),
		id: 'cosmos:sky',
		side: true,
		step: cosmosStep,
		title: 'The whole sky',
	},
	{
		done: () => periodicManager.complete,
		id: 'table:all',
		side: true,
		step: () => {
			const step = tableStep();
			return { ...step, label: `${periodicManager.identified.length}/${ELEMENT_COUNT}: ${step.label}` };
		},
		title: 'All 118 elements',
	},
	/** After the whole sky and the Table, which are side goals: whichever the player finishes first, the drive never moves the goal back. */
	{ done: () => galaxyManager.drives.includes('daedalus'), id: 'galaxy:daedalus', step: daedalusStep, title: 'Daedalus drive' },
	/**
	 * One goal for the whole ladder, its step names the next shield: a player may fit them in any order, so one main goal per shield could pass a
	 * later one first. It needs the drive too, so a ladder finished first never passes the drive's goal.
	 */
	{
		done: () => galaxyManager.drives.includes('daedalus') && galaxyManager.nextShield === undefined,
		id: 'galaxy:shields',
		step: () => {
			const shield = galaxyManager.nextShield;
			return shield ? shieldStep(shield) : daedalusStep();
		},
		title: 'Every kind of star',
	},
	{ done: () => false, id: 'end', step: () => ({ label: 'More of the universe is on its way' }), title: 'Everything found' },
];

/**
 * First goal not done after the last done main goal: everything before it is passed, done or not, because saves from older versions started
 * some all-time counters low and read as never having done the early goals. The last goal never completes.
 */
export function currentGoal(goals: readonly Goal[] = GOALS): Goal {
	const done = goals.map(goal => goal.done());
	const lastMain = done.findLastIndex((isDone, index) => isDone && !goals[index].side);
	return goals.find((_, index) => index > lastMain && !done[index]) ?? goals[goals.length - 1];
}
