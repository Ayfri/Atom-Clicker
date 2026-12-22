import { CurrenciesTypes } from '#data/currencies.js';
import { FeatureTypes } from '#data/features.js';
import { GENERATORS, GENERATOR_TYPES, type GeneratorType } from '#data/generators.js';
import { GENERATOR_ICON_NAMES } from '#data/iconNames.js';
import { add, mul } from '#helpers/effects.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { OVERDRIVE_COST, OVERDRIVE_MULTIPLIER, OVERDRIVE_PERIOD_MS } from '#lib/constants.js';
import type { SkillBranch, SkillUpgrade } from '#lib/types/game.js';

const SKILL_GRID = {
	x: 550,
	y: 264,
};

export const SKILL_NODE_SIZE = { height: 160, width: 340 };

export const SKILL_BRANCH_COLORS: Record<SkillBranch, string> = {
	automation: '#fb923c',
	boosts: '#4a90e2',
	core: '#facc15',
	idle: '#2dd4bf',
	realms: '#b57bff',
};

function gridPos(x: number, y: number) {
	return {
		x: x * SKILL_GRID.x,
		y: y * SKILL_GRID.y,
	};
}

/** Lays out the i-th node in tight rows of 3 that alternate direction like bricks, odd rows shifted half a node right. */
function brickPos(startX: number, startY: number, i: number) {
	const row = Math.floor(i / 3);
	const column = row % 2 === 0 ? i % 3 : 2 - (i % 3);
	return gridPos(startX + column * 0.7 + (row % 2) * 0.35, startY + row * 0.75);
}

/** Prices in Decay events and the Systems each skill needs never go up once released, the leaderboard audit charges them as written. */
const systemSkill = (systems: number): Pick<SkillUpgrade, 'condition' | 'systems'> => ({ condition: () => galaxyManager.systems >= systems, systems });

/**
 * Every skill unlocks a mechanic, stat boosts live in `UPGRADES` and the photon shops.
 * Branches leave Unlock Levels by theme: currency boosts north, realms west, automation south, idle play (offline, stability) east.
 */
export const SKILL_UPGRADES: Record<string, SkillUpgrade> = {
	unlockLevels: {
		branch: 'core',
		cost: { amount: 10_000, currency: CurrenciesTypes.ATOMS },
		description: 'Unlock the leveling system',
		effects: [],
		feature: FeatureTypes.LEVELS,
		icon: 'level',
		id: 'unlockLevels',
		name: 'Unlock Levels',
		position: gridPos(0, 0),
	},

	boostAssignAll: {
		branch: 'boosts',
		cost: { amount: 100, currency: CurrenciesTypes.PROTONS },
		description: 'Adds a button to each currency boost that assigns every free point at once',
		effects: [],
		feature: FeatureTypes.BOOST_ASSIGN_ALL,
		icon: 'boostMax',
		id: 'boostAssignAll',
		name: 'Boost Dump',
		position: gridPos(-0.35, -1.1),
		requires: ['unlockLevels'],
	},

	boostEvenSplit: {
		branch: 'boosts',
		cost: { amount: 500, currency: CurrenciesTypes.PROTONS },
		description: 'Adds a Balance button that spreads your boost points evenly across every currency you have earned',
		effects: [],
		feature: FeatureTypes.BOOST_EVEN_SPLIT,
		icon: 'balance',
		id: 'boostEvenSplit',
		name: 'Boost Balancer',
		position: gridPos(0.35, -1.1),
		requires: ['boostAssignAll'],
	},

	collider: {
		branch: 'boosts',
		cost: { amount: 1_000_000, currency: CurrenciesTypes.PROTONS },
		description: 'Unlock the Collider, shared by every player: inject a particle once a minute, every 1,000 injected boosts production by 0.1%',
		effects: [mul('global', manager => 1 + manager.colliderBonus)],
		feature: FeatureTypes.COLLIDER,
		icon: 'collider',
		id: 'collider',
		name: 'Collider',
		position: gridPos(0, -1.85),
		requires: ['boostEvenSplit'],
	},

	higgsOverdrive: {
		branch: 'boosts',
		cost: { amount: 20, currency: CurrenciesTypes.HIGGS_BOSON },
		description: `Overdrive any generator for ${OVERDRIVE_MULTIPLIER}x production, at ${OVERDRIVE_COST} Higgs Boson every ${OVERDRIVE_PERIOD_MS / 60_000} minutes each.`,
		effects: [],
		feature: FeatureTypes.OVERDRIVE,
		icon: 'overdrive',
		id: 'higgsOverdrive',
		name: 'Higgs Overdrive',
		position: gridPos(-0.7, -1.85),
		requires: ['boostAssignAll'],
	},

	purpleRealm: {
		branch: 'realms',
		cost: { amount: 10_000_000_000, currency: CurrenciesTypes.ATOMS },
		description: 'Unlock the mysterious Photon Realm',
		effects: [],
		feature: FeatureTypes.PURPLE_REALM,
		icon: 'photon',
		id: 'purpleRealm',
		name: 'Photon Realm',
		position: gridPos(-1.2, 0.2),
		requires: ['unlockLevels'],
	},

	hoverCollection: {
		branch: 'realms',
		condition: manager => Object.keys(manager.photonUpgrades).length >= 1,
		cost: { amount: 1_000, currency: CurrenciesTypes.PHOTONS },
		description: 'Collect photons by hovering over them or touching them',
		effects: [],
		feature: FeatureTypes.HOVER_COLLECTION,
		icon: 'magnet',
		id: 'hoverCollection',
		name: 'Quantum Magnetism',
		position: gridPos(-1.2, -0.55),
		requirement: 'Own 1 photon upgrade',
		requires: ['purpleRealm'],
	},

	radiationRealm: {
		branch: 'realms',
		cost: { amount: 100, currency: CurrenciesTypes.ELECTRONS },
		description: 'Unlock the Radiation Realm and harness nuclear decay',
		effects: [],
		feature: FeatureTypes.RADIATION_REALM,
		icon: 'radiation',
		id: 'radiationRealm',
		name: 'Radiation Realm',
		position: gridPos(-2.3, 0.5),
		requires: ['purpleRealm'],
	},

	autoClicker: {
		branch: 'automation',
		cost: { amount: 31, currency: CurrenciesTypes.PROTONS },
		description: 'Automatically clicks the atom once per second',
		effects: [add('auto_click', 1)],
		icon: 'click',
		id: 'autoClicker',
		name: 'Auto Clicker',
		position: gridPos(0, 1.1),
		requires: ['unlockLevels'],
	},

	autoUpgrade: {
		branch: 'automation',
		cost: { amount: 25, currency: CurrenciesTypes.ELECTRONS },
		description: 'Automatically buys the cheapest available upgrade every 30 seconds, sooner with Faster Auto Upgrade',
		effects: [add('auto_upgrade', 0)],
		icon: 'upgrade',
		id: 'autoUpgrade',
		name: 'Auto Upgrade',
		position: gridPos(-0.7, 1.1),
		requires: ['autoClicker'],
	},

	...Object.fromEntries(
		GENERATOR_TYPES.map((generatorType: GeneratorType, i): [string, SkillUpgrade] => {
			const { name } = GENERATORS[generatorType];
			const id = `${generatorType}AutoBuy`;
			return [
				id,
				{
					branch: 'automation',
					cost: { amount: 2 + i, currency: CurrenciesTypes.ELECTRONS },
					description: `Automatically buys ${name} every 30 seconds, sooner with Faster Auto ${name}`,
					effects: [add('auto_buy', 0, generatorType)],
					icon: GENERATOR_ICON_NAMES[generatorType],
					id,
					name: `Auto ${name}`,
					position: brickPos(-0.35, 2.05, i),
					requires: [i === 0 ? 'autoClicker' : `${GENERATOR_TYPES[i - 1]}AutoBuy`],
				},
			];
		}),
	),

	colonyAutoProtonize: {
		...systemSkill(1),
		branch: 'automation',
		cost: { amount: 300_000, currency: CurrenciesTypes.DECAY_EVENTS },
		description: 'Auto toggle: fires after 10 min at 5x the last gain, or after 1 h at any better gain',
		effects: [],
		feature: FeatureTypes.AUTO_PROTONIZE,
		icon: 'proton',
		id: 'colonyAutoProtonize',
		name: 'Auto Protonize',
		position: gridPos(0.35, 4.5),
		requires: ['autoClicker'],
	},

	colonyAutoElectronize: {
		...systemSkill(2),
		branch: 'automation',
		cost: { amount: 500_000, currency: CurrenciesTypes.DECAY_EVENTS },
		description: 'Auto toggle: fires after 10 min at 5x the last gain, or after 1 h at any better gain',
		effects: [],
		feature: FeatureTypes.AUTO_ELECTRONIZE,
		icon: 'electron',
		id: 'colonyAutoElectronize',
		name: 'Auto Electronize',
		position: gridPos(0.35, 5.35),
		requires: ['colonyAutoProtonize'],
	},

	colonyReactorAutopilot: {
		...systemSkill(3),
		branch: 'automation',
		cost: { amount: 600_000, currency: CurrenciesTypes.DECAY_EVENTS },
		description: 'Autopilot toggle: holds the core on the ionization or shield test line, never Ionizes',
		effects: [],
		feature: FeatureTypes.REACTOR_AUTOPILOT,
		icon: 'radiation',
		id: 'colonyReactorAutopilot',
		name: 'Reactor Autopilot',
		position: gridPos(0.35, 6.2),
		requires: ['colonyAutoElectronize'],
	},

	colonySystemAutopilot: {
		...systemSkill(4),
		branch: 'automation',
		cost: { amount: 900_000, currency: CurrenciesTypes.DECAY_EVENTS },
		description: 'Auto system toggle: builds the colony, then flies to every signal and surveys it',
		effects: [],
		feature: FeatureTypes.SYSTEM_AUTOPILOT,
		icon: 'radar',
		id: 'colonySystemAutopilot',
		name: 'System Autopilot',
		position: gridPos(0.35, 7.05),
		requires: ['colonyReactorAutopilot'],
	},

	colonyShipAutopilot: {
		...systemSkill(8),
		branch: 'automation',
		cost: { amount: 1_500_000, currency: CurrenciesTypes.DECAY_EVENTS },
		description: 'Auto flight toggle: leaves for the nearest measured star once a system is done',
		effects: [],
		feature: FeatureTypes.SHIP_AUTOPILOT,
		icon: 'rocket',
		id: 'colonyShipAutopilot',
		name: 'Ship Autopilot',
		position: gridPos(0.35, 7.9),
		requires: ['colonySystemAutopilot'],
	},

	offlineProgress: {
		branch: 'idle',
		cost: { amount: 2_000_000, currency: CurrenciesTypes.ATOMS },
		description: 'Keep producing atoms while you are away',
		effects: [],
		feature: FeatureTypes.OFFLINE_PROGRESS,
		icon: 'offline',
		id: 'offlineProgress',
		name: 'Offline Progress',
		position: gridPos(1.2, -0.1),
		requires: ['unlockLevels'],
	},

	offlineAutoUpgrades: {
		branch: 'idle',
		cost: { amount: 120, currency: CurrenciesTypes.PROTONS },
		description: 'Auto-upgrade keeps buying while you are away, at 1/120 speed',
		effects: [],
		feature: FeatureTypes.OFFLINE_AUTO_UPGRADE,
		icon: 'moon',
		id: 'offlineAutoUpgrades',
		name: 'Offline Auto-upgrades',
		position: gridPos(2.2, -0.45),
		requires: ['offlineProgress'],
	},

	offlineAutoClick: {
		branch: 'idle',
		cost: { amount: 250, currency: CurrenciesTypes.PROTONS },
		description: 'The auto-clicker keeps clicking while you are away, at 1/120 speed',
		effects: [],
		feature: FeatureTypes.OFFLINE_AUTO_CLICK,
		icon: 'moonStar',
		id: 'offlineAutoClick',
		name: 'Offline Auto-click',
		position: gridPos(1.2, 0.75),
		requires: ['autoClicker', 'offlineProgress'],
	},

	stabilityField: {
		branch: 'idle',
		cost: { amount: 250, currency: CurrenciesTypes.PROTONS },
		description: 'Unlock the Stability Field, a production bonus that builds up while you do not click and resets when you do',
		effects: [],
		feature: FeatureTypes.STABILITY_FIELD,
		icon: 'stabilityField',
		id: 'stabilityField',
		name: 'Stability Field',
		position: gridPos(1.3, -1.1),
		requires: ['offlineProgress'],
	},

	stableAutomation: {
		branch: 'idle',
		cost: { amount: 50, currency: CurrenciesTypes.ELECTRONS },
		description: 'The Atom Realm auto-clicker no longer resets the Stability Field',
		effects: [],
		feature: FeatureTypes.STABLE_ATOM_AUTO_CLICK,
		icon: 'shieldCog',
		id: 'stableAutomation',
		name: 'Steady Auto-clicker',
		position: gridPos(0.95, -1.95),
		requires: ['stabilityField'],
	},

	stableManipulation: {
		branch: 'idle',
		cost: { amount: 400, currency: CurrenciesTypes.ELECTRONS },
		description: 'Clicking the atom no longer resets the Stability Field',
		effects: [],
		feature: FeatureTypes.STABLE_ATOM_CLICK,
		icon: 'shieldCheck',
		id: 'stableManipulation',
		name: 'Steady Hands',
		position: gridPos(0.95, -2.7),
		requires: ['stableAutomation'],
	},

	stableQuantumFlux: {
		branch: 'idle',
		cost: { amount: 100, currency: CurrenciesTypes.ELECTRONS },
		description: 'The Photon Realm auto-clicker no longer resets the Stability Field',
		effects: [],
		feature: FeatureTypes.STABLE_PHOTON_AUTO_CLICK,
		icon: 'shieldCog',
		id: 'stableQuantumFlux',
		name: 'Steady Photon Auto-clicker',
		position: gridPos(2, -1.8),
		requires: ['stabilityField'],
	},

	stableInteraction: {
		branch: 'idle',
		cost: { amount: 250, currency: CurrenciesTypes.ELECTRONS },
		description: 'Clicking in the Photon Realm no longer resets the Stability Field',
		effects: [],
		feature: FeatureTypes.STABLE_PHOTON_CLICK,
		icon: 'shieldCheck',
		id: 'stableInteraction',
		name: 'Steady Photon Hands',
		position: gridPos(2, -2.55),
		requires: ['stableQuantumFlux'],
	},

	stableAnomalies: {
		branch: 'idle',
		cost: { amount: 500, currency: CurrenciesTypes.ELECTRONS },
		description: 'Catching a Higgs Boson power-up no longer resets the Stability Field',
		effects: [],
		feature: FeatureTypes.STABLE_BONUS_CLICK,
		icon: 'shieldPlus',
		id: 'stableAnomalies',
		name: 'Steady Catch',
		position: gridPos(1.475, -3.5),
		requires: ['stableInteraction', 'stableManipulation'],
	},
};

export const SYSTEM_SKILLS = Object.values(SKILL_UPGRADES).flatMap(({ id, systems }) => (systems ? [{ id, systems }] : []));

if (import.meta.env.DEV) {
	const byPosition = Map.groupBy(Object.entries(SKILL_UPGRADES), ([, { position }]) => `${position.x},${position.y}`);
	for (const [pos, skills] of byPosition) {
		if (skills.length > 1) {
			console.warn(`[SkillTree] Duplicate position at ${pos}: ${skills.map(([id]) => id).join(', ')}`);
		}
	}
}
