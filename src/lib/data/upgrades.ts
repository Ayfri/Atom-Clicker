import { CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
import { FeatureTypes } from '#data/features.js';
import { GENERATOR_TYPES, GENERATORS, type GeneratorType } from '#data/generators.js';
import { GENERATOR_ICON_NAMES, type IconName } from '#data/iconNames.js';
import { add, mul, sum } from '#helpers/effects.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import type { GameManager } from '#helpers/managers/GameManager.svelte.js';
import { clamp } from '#helpers/math.js';
import type { Effect, Upgrade } from '#lib/types/game.js';
import { capitalize, formatNumber, shortNumberText } from '#lib/utils.js';

/** Panel sections in display order. */
export const UPGRADE_CATEGORIES = ['Generators', 'Click', 'Production', 'Utility', 'Stability Field', 'Electrons', 'Automation', 'Starship'] as const;

export type UpgradeCategory = (typeof UPGRADE_CATEGORIES)[number];

/** Matter Retention keeps generators through Protonize, Deep Retention through Electronize too. */
export const KEEP_GENERATOR_UPGRADES = ['electron_keep_generators', 'electron_keep_generators_deep'] as const;

interface CreateUpgradesOptions {
	category: UpgradeCategory;
	/** Hides the upgrade while false. */
	condition?: (index: number, manager: GameManager) => boolean;
	cost: (index: number) => number;
	count: number;
	currency?: CurrencyName;
	description: (index: number) => string;
	effects: (index: number) => Effect[];
	familyName: string;
	/** Closes levels of a visible family: purchases need it like `condition`, the panel shows `reason` where the cost goes. */
	gate?: {
		open: (index: number, manager: GameManager) => boolean;
		reason: (index: number, manager: GameManager) => string;
	};
	icon?: IconName;
	id: string;
	idForIndex?: (index: number) => string;
	name: (index: number) => string;
}

function createUpgrades(options: CreateUpgradesOptions): Upgrade[] {
	const { gate } = options;
	const upgrades: Upgrade[] = [];
	for (let i = 1; i <= options.count; i++) {
		upgrades.push({
			category: options.category,
			condition: state => options.condition?.(i, state) !== false && (gate?.open(i, state) ?? true),
			cost: {
				amount: options.cost(i),
				currency: options.currency ?? CurrenciesTypes.ATOMS,
			},
			get description() {
				return options.description(i);
			},
			effects: options.effects(i),
			family: options.id,
			familyName: options.familyName,
			...(gate && { gate: { open: state => gate.open(i, state), reason: state => gate.reason(i, state) } }),
			icon: options.icon,
			id: options.idForIndex?.(i) ?? `${options.id}_${i}`,
			name: options.name(i),
		});
	}
	return upgrades;
}

const achievementCount = (manager: GameManager) => manager.achievements.length;
const playerLevel = (manager: GameManager) => manager.playerLevel;

const GENERATOR_BOOST_TIERS = 22;
/** Boost tiers 6-10, 11-15, 16-20 and 21-22 each need one more protonise, so early runs stay limited to the first few tiers. */
const GENERATOR_BOOST_TIERS_PER_PROTONISE = 5;

function boostTierProtonises(tier: number): number {
	return Math.floor((tier - 1) / GENERATOR_BOOST_TIERS_PER_PROTONISE);
}

/** Boost tiers of unlocked generators that the next protonise opens, so the panel can say why the atom list ran dry. */
export function boostTiersUnlockedByNextProtonise(manager: GameManager): number {
	const unlockedGenerators = GENERATOR_TYPES.filter(type => manager.generators[type]?.unlocked).length;
	const remaining = GENERATOR_BOOST_TIERS - GENERATOR_BOOST_TIERS_PER_PROTONISE * (manager.totalProtonisesAllTime + 1);
	return unlockedGenerators * clamp(remaining, 0, GENERATOR_BOOST_TIERS_PER_PROTONISE);
}

const isGeneratorUnlocked = (generatorType: GeneratorType) => (state: GameManager) => state.generators[generatorType]?.unlocked === true;

function createGeneratorUpgrades(generatorType: GeneratorType, index: number): Upgrade[] {
	const generator = GENERATORS[generatorType];
	const icon = GENERATOR_ICON_NAMES[generatorType];
	const id = generatorType.toLowerCase();
	const levels = (manager: GameManager) => manager.generators[generatorType]?.level ?? 0;
	return [
		...createUpgrades({
			category: 'Generators',
			condition: (_, state) => isGeneratorUnlocked(generatorType)(state),
			count: GENERATOR_BOOST_TIERS,
			familyName: `${generator.name} Boost`,
			gate: {
				open: (i, state) => state.totalProtonisesAllTime >= boostTierProtonises(i),
				/** A gate opens tiers up to 5 x (protonises + 1), so the first closed tier always needs exactly one more. */
				reason: () => 'More levels after your next Protonize',
			},
			icon,
			id,
			name: i => `${generator.name} Boost ${i}`,
			description: i => `${capitalize(shortNumberText(1 + Math.ceil(i / 5)))} ${generator.name} production`,
			cost: i => generator.cost.amount * 10 ** (0.8 * i + 0.05 * i * i),
			effects: i => [mul('generator', 1 + Math.ceil(i / 5), generatorType)],
		}),
		{
			category: 'Generators',
			condition: state => (state.generators[generatorType]?.count ?? 0) >= 100,
			cost: { amount: 1_000_000 * 10 ** index, currency: CurrenciesTypes.ATOMS },
			description: `2x ${generator.name} production, needs 100 ${generator.name}`,
			effects: [mul('generator', 2, generatorType)],
			icon,
			id: `${id}_multiplier`,
			name: `${generator.name} Multiplier`,
		},
		{
			category: 'Generators',
			condition: isGeneratorUnlocked(generatorType),
			/** 30x per generator so the last masteries wait for later protonise runs instead of all landing at 5e14 atoms. */
			cost: { amount: 5_000_000 * 30 ** index, currency: CurrenciesTypes.ATOMS },
			description: `+10% ${generator.name} production per ${generator.name} level`,
			effects: [mul('generator', manager => 1 + levels(manager) * 0.1, generatorType)],
			icon: 'generator',
			id: `${id}_level_mastery`,
			name: `${generator.name} Level Mastery`,
		},
	];
}

/** Boosts shared by a few neighbouring generator tiers, shown once the first tier they boost is unlocked. */
function createGeneratorGroupUpgrades(): Upgrade[] {
	const groups: { amount: number; cost: number; id: string; name: string; targets: GeneratorType[] }[] = [
		{ amount: 1.5, cost: 100_000, id: 'atomic_stability', name: 'Atomic Bonding', targets: ['molecule', 'crystal', 'nanostructure'] },
		{ amount: 3, cost: 1_000_000, id: 'molecular_boost', name: 'Molecular Boost', targets: ['molecule', 'crystal'] },
		{ amount: 2.5, cost: 2_500_000, id: 'nano_enhancement', name: 'Nano Enhancement', targets: ['nanostructure'] },
		{ amount: 2.5, cost: 5_000_000, id: 'biological_amplifier', name: 'Biological Amplifier', targets: ['microorganism'] },
		{ amount: 2, cost: 15_000_000, id: 'geological_force', name: 'Geological Force', targets: ['rock', 'planet'] },
	];
	return groups.map(({ amount, cost, id, name, targets }) => ({
		category: 'Generators',
		condition: isGeneratorUnlocked(targets[0]),
		cost: { amount: cost, currency: CurrenciesTypes.ATOMS },
		description: `${amount}x ${new Intl.ListFormat('en').format(targets.map(type => GENERATORS[type].name))} production`,
		effects: targets.map(type => mul('generator', amount, type)),
		icon: GENERATOR_ICON_NAMES[targets[0]],
		id,
		name,
	}));
}

function createClickPowerUpgrades() {
	return [
		...createUpgrades({
			category: 'Click',
			count: 20,
			familyName: 'Click Power',
			icon: 'click',
			id: 'click_power_mul',
			name: i => `Click Power ${i}`,
			description: i => `${i < 6 ? '1.5x' : '2x'} click power`,
			cost: i => {
				const baseCost = 10 * 2 ** (i * 3);
				return i > 8 ? baseCost * i ** 6.5 : baseCost;
			},
			effects: i => [mul('click', i < 6 ? 1.5 : 2)],
		}),
		...createUpgrades({
			category: 'Click',
			count: 15,
			familyName: 'Click Value',
			icon: 'click',
			id: 'click_power_val',
			name: i => `Click Value ${i}`,
			description: i => `+${formatNumber(Math.ceil(10 ** i / 10))} base value per click`,
			cost: i => {
				const baseCost = 4 ** (i * 2) * 10;
				return i > 6 ? baseCost * i ** 3.5 * 1.1 : baseCost * 1.1;
			},
			effects: i => [add('click', Math.ceil(10 ** i / 10))],
		}),
		...createUpgrades({
			category: 'Click',
			count: 7,
			familyName: 'Global Click Power',
			icon: 'trendingUp',
			id: 'click_power_aps',
			name: i => `Global Click Power ${Math.ceil(i / 2)}`,
			description: i => `+${Math.ceil(i / 2)}% of your Atoms per second per click`,
			cost: i => {
				const baseCost = 10 * 2 ** (i * 10);
				return i > 3 ? baseCost * i ** 8 * 1.1 : baseCost * 1.1;
			},
			effects: i => [add('click_aps', Math.ceil(i / 2) / 100)],
		}),
	];
}

function createGlobalUpgrades(): Upgrade[] {
	return [
		{
			category: 'Production',
			cost: { amount: 5_000, currency: CurrenciesTypes.ATOMS },
			description: '2x all production',
			effects: [mul('global', 2)],
			icon: 'globe',
			id: 'global_multiplier',
			name: 'Global Multiplier',
		},
		{
			category: 'Production',
			cost: { amount: 250_000, currency: CurrenciesTypes.ATOMS },
			description: '+10% production per 100 clicks this run',
			effects: [mul('global', manager => 1 + Math.floor(manager.totalClicksRun / 100) * 0.1)],
			icon: 'click',
			id: 'click_mastery',
			name: 'Click Mastery',
		},
		{
			category: 'Production',
			condition: state => state.features[FeatureTypes.LEVELS],
			cost: { amount: 500_000, currency: CurrenciesTypes.ATOMS },
			description: '+20% production per 10 levels',
			effects: [mul('global', manager => 1 + Math.floor(manager.playerLevel / 10) * 0.2)],
			icon: 'level',
			id: 'level_mastery',
			name: 'Level Mastery',
		},
		{
			category: 'Utility',
			cost: { amount: 10_000_000, currency: CurrenciesTypes.ATOMS },
			description: '0.9x power-up interval, 1.1x power-up duration',
			effects: [mul('power_up_interval', 0.9), mul('power_up_duration', 1.1)],
			icon: 'higgsBoson',
			id: 'power_up_mastery',
			name: 'Power-up Mastery',
		},
		...createUpgrades({
			category: 'Production',
			id: 'global_boost',
			count: 50,
			familyName: 'Global Boost',
			icon: 'globe',
			name: i => `Global Boost ${i}`,
			description: i => `${formatNumber(1 + i / 100)}x all production`,
			cost: i => {
				const baseCost = 1.25 * 10 ** (i * 1.1);
				if (i > 40) {
					return baseCost * i ** 9.5;
				}
				if (i > 30) {
					return baseCost * i ** 7.5;
				}
				return i > 20 ? baseCost * i ** 5.5 : baseCost;
			},
			effects: i => [mul('global', 1 + i / 100)],
		}),
		...createUpgrades({
			category: 'Production',
			id: 'global_achievements_mul',
			count: 11,
			familyName: 'Atom Soup',
			gate: {
				open: (i, state) => i === 1 || state.achievements.length > 10 * i,
				reason: i => `Next level at ${10 * i + 1} achievements`,
			},
			icon: 'trophy',
			name: i => `Atom Soup ${i}`,
			description: i => `+${Math.ceil(i / 5)}% production per achievement`,
			cost: i => Math.pow(10, i * 3 + 2),
			effects: i => [sum('global', achievementCount, Math.ceil(i / 5) / 100)],
		}),
	];
}

function createOfflineCapUpgrades() {
	const isUnlocked = (state: GameManager) => state.features[FeatureTypes.OFFLINE_PROGRESS] === true;
	const caps = [
		{
			cost: 50_000_000,
			description: 'Increase offline cap to 12 hours',
			id: 'offline_cap_12h',
			name: 'Offline Cap 12h',
		},
		{
			cost: 750_000_000,
			description: 'Increase offline cap to 1 day',
			id: 'offline_cap_1d',
			name: 'Offline Cap 1d',
		},
		{
			cost: 25_000_000_000,
			description: 'Increase offline cap to 1.5 days',
			id: 'offline_cap_1_5d',
			name: 'Offline Cap 1.5d',
		},
		{
			cost: 500_000_000_000,
			description: 'Increase offline cap to 2 days',
			id: 'offline_cap_2d',
			name: 'Offline Cap 2d',
		},
		{
			cost: 10_000_000_000_000,
			description: 'Increase offline cap to 3 days',
			id: 'offline_cap_3d',
			name: 'Offline Cap 3d',
		},
	];

	return createUpgrades({
		category: 'Utility',
		condition: (_, state) => isUnlocked(state),
		cost: (index) => caps[index - 1]?.cost ?? 0,
		count: caps.length,
		currency: CurrenciesTypes.ATOMS,
		description: (index) => caps[index - 1]?.description ?? '',
		effects: () => [],
		familyName: 'Offline Cap',
		icon: 'offline',
		id: 'offline_cap',
		idForIndex: (index) => caps[index - 1]?.id ?? `offline_cap_${index}`,
		name: (index) => caps[index - 1]?.name ?? `Offline Cap ${index}`,
	});
}

function createPowerUpIntervalUpgrades() {
	return createUpgrades({
		category: 'Utility',
		condition: (_, state) => (state.currencies[CurrenciesTypes.HIGGS_BOSON]?.earnedAllTime ?? 0) > 0,
		familyName: 'Power-up Interval',
		icon: 'higgsBoson',
		id: 'power_up_interval',
		count: 15,
		name: i => `Power-up Interval ${i + 1}`,
		description: i => `${i > 5 ? '0.9x' : '0.8x'} power-up interval`,
		cost: i => {
			const baseCost = 15_000 * 2 ** (i * 10);
			return i > 5 ? baseCost * i ** 3 * 1.1 : baseCost * 1.1;
		},
		effects: i => [mul('power_up_interval', i > 5 ? 0.9 : 0.8)],
	});
}

function createLevelBoostUpgrades() {
	return createUpgrades({
		category: 'Production',
		condition: (_, state) => state.features[FeatureTypes.LEVELS] === true,
		cost: i => 1e5 * 2_500_000 ** (i - 1),
		count: 10,
		description: i => `+${1 + Math.ceil(i / 2)}% production per level`,
		effects: i => [sum('global', playerLevel, (1 + Math.ceil(i / 2)) / 100)],
		familyName: 'Level Boost',
		icon: 'level',
		id: 'level_boost',
		name: i => `Level Boost ${i}`,
	});
}

function createProtonUpgrades(): Upgrade[] {
	const isStabilityUnlocked = (_: number, state: GameManager) => state.features[FeatureTypes.STABILITY_FIELD] === true;

	return [
		...createUpgrades({
			category: 'Production',
			id: 'proton_boost',
			count: 10,
			currency: CurrenciesTypes.PROTONS,
			familyName: 'Proton Power',
			icon: 'proton',
			name: i => `Proton Power ${i}`,
			description: i => `${2 + i}x all production`,
			cost: i => {
				const baseCost = Math.ceil(2 ** (i * 2.1));
				return i > 2 ? baseCost * i ** 4.1 : baseCost;
			},
			effects: i => [mul('global', 2 + i)],
		}),
		{
			category: 'Electrons',
			family: 'proton_electron_boost',
			familyName: 'Electron Yield',
			id: 'proton_electron_boost_1',
			name: 'Double Electrons',
			description: '2x electrons gained from Electronize',
			icon: 'electron',
			cost: {
				amount: 8_000_000_000,
				currency: CurrenciesTypes.PROTONS,
			},
			effects: [mul('electron_gain', 2)],
		},
		{
			category: 'Electrons',
			family: 'proton_electron_boost',
			familyName: 'Electron Yield',
			id: 'proton_electron_boost_2',
			name: 'Double Electrons II',
			description: '2x electrons gained from Electronize',
			condition: state => state.upgrades.includes('proton_electron_boost_1'),
			icon: 'electron',
			cost: {
				amount: 350_000_000_000,
				currency: CurrenciesTypes.PROTONS,
			},
			effects: [mul('electron_gain', 2)],
		},
		{
			category: 'Electrons',
			family: 'proton_electron_boost',
			familyName: 'Electron Yield',
			id: 'proton_electron_boost_3',
			name: 'Triple Electrons',
			description: '3x electrons gained from Electronize',
			icon: 'electron',
			cost: {
				amount: 20_000_000_000_000,
				currency: CurrenciesTypes.PROTONS,
			},
			effects: [mul('electron_gain', 3)],
		},
		{
			category: 'Electrons',
			id: 'proton_electron_boost_total_protonises',
			name: 'Electron Residue',
			description: '+1 electron per Protonize',
			icon: 'electron',
			cost: {
				amount: 125_000_000_000_000,
				currency: CurrenciesTypes.PROTONS,
			},
			effects: [add('electron_gain', manager => manager.totalProtonisesRun)],
		},
		...createUpgrades({
			category: 'Production',
			id: 'protonise_boost',
			count: 5,
			currency: CurrenciesTypes.PROTONS,
			familyName: 'Protonize Master',
			icon: 'proton',
			name: i => `Protonize Master ${i}`,
			description: i => `+${25 * i}% production per Protonize`,
			cost: i => {
				const baseCost = Math.ceil(5 * 3 ** (i + 2.1));
				return i > 3 ? baseCost * i ** 5.1 : baseCost;
			},
			effects: i => [mul('global', manager => 1 + manager.totalProtonisesRun * 0.25 * i)],
		}),
		...createUpgrades({
			category: 'Utility',
			id: 'protonise_start',
			count: 3,
			currency: CurrenciesTypes.PROTONS,
			familyName: 'Quick Start',
			icon: 'atom',
			name: i => `Quick Start ${i}`,
			description: i => `Start with ${formatNumber(10 ** (3 + i))} atoms after a Protonize`,
			cost: i => {
				const baseCost = Math.ceil(3 * 2 ** (i + 1.1));
				return i > 2 ? baseCost * i ** 3.1 : baseCost;
			},
			effects: i => [add('start_atoms', 10 ** (3 + i))],
		}),
		/** Level 1 is the Auto Clicker skill, these start at level 2. */
		...createUpgrades({
			category: 'Click',
			id: 'proton_auto_click',
			count: 4,
			condition: (_, state) => state.skillUpgrades.includes('autoClicker'),
			currency: CurrenciesTypes.PROTONS,
			familyName: 'Auto Clicker Speed',
			icon: 'click',
			idForIndex: i => `proton_auto_click_${i + 1}`,
			name: i => `Auto Clicker Speed ${i + 1}`,
			description: i => `Automatically clicks ${Math.ceil((i + 1) / 2)} more time${Math.ceil((i + 1) / 2) > 1 ? 's' : ''} per second`,
			cost: i => Math.ceil(3 * 3 ** (i + 2.1)) * (i + 1) ** 4.1,
			effects: i => [add('auto_click', Math.ceil((i + 1) / 2))],
		}),
		...createUpgrades({
			category: 'Click',
			condition: (_, state) => state.totalIonizesAllTime >= 3,
			cost: i => 1e20 * 8000 ** (i - 1),
			count: 5,
			currency: CurrenciesTypes.PROTONS,
			description: () => '2x damage to colored photons',
			effects: () => [mul('chromatic_damage', 2)],
			familyName: 'Chromatic Lens',
			icon: 'whiteLight',
			id: 'proton_chromatic_lens',
			name: i => `Chromatic Lens ${i}`,
		}),
		{
			category: 'Production',
			cost: { amount: 1_000, currency: CurrenciesTypes.PROTONS },
			description: '+1% production per thousand registered players',
			effects: [mul('global', manager => 1 + manager.totalUsers / 100_000)],
			icon: 'players',
			id: 'proton_community_power',
			name: 'Community Power',
		},
		{
			category: 'Electrons',
			cost: { amount: 2_500, currency: CurrenciesTypes.PROTONS },
			description: '2x electrons gained from Electronize',
			effects: [mul('electron_gain', 2)],
			icon: 'electron',
			id: 'proton_electron_harvester',
			name: 'Electron Harvester',
		},
		{
			category: 'Production',
			cost: { amount: 25_000, currency: CurrenciesTypes.PROTONS },
			description: '1.5x protons gained from Protonize',
			effects: [mul('proton_gain', 1.5)],
			icon: 'proton',
			id: 'proton_collector',
			name: 'Proton Collector',
		},
		{
			category: 'Production',
			cost: { amount: 250_000, currency: CurrenciesTypes.PROTONS },
			description: '+1% production per Electronize',
			effects: [mul('global', manager => 1 + manager.totalElectronizesAllTime * 0.01)],
			icon: 'electron',
			id: 'proton_prestige_bonus',
			name: 'Prestige Bonus',
		},
		{
			category: 'Production',
			cost: { amount: 2_500_000, currency: CurrenciesTypes.PROTONS },
			description: '+20% production per 100 generators owned',
			effects: [mul('global', manager => 1 + Math.floor(manager.generatorTotals.count / 100) * 0.2)],
			icon: 'generator',
			id: 'proton_quantum_resonance',
			name: 'Quantum Resonance',
		},
		{
			category: 'Generators',
			condition: state => (state.generators.star?.count ?? 0) >= 5,
			cost: { amount: 25_000_000, currency: CurrenciesTypes.PROTONS },
			description: '2x Star, Neutron Star and Black Hole production',
			effects: [mul('generator', 2, 'star'), mul('generator', 2, 'neutronStar'), mul('generator', 2, 'blackHole')],
			icon: 'star',
			id: 'proton_stellar_core',
			name: 'Stellar Core',
		},
		{
			category: 'Production',
			cost: { amount: 250_000_000, currency: CurrenciesTypes.PROTONS },
			description: '+25% production per Protonize',
			effects: [mul('global', manager => 1 + manager.totalProtonisesRun * 0.25)],
			icon: 'proton',
			id: 'proton_particle_accelerator',
			name: 'Particle Accelerator',
		},
		...createUpgrades({
			category: 'Stability Field',
			id: 'stability_boost',
			count: 5,
			currency: CurrenciesTypes.PROTONS,
			familyName: 'Field Strength',
			icon: 'stabilityField',
			name: i => `Field Strength ${i}`,
			description: i => `+${25 * i}% Stability Field bonus`,
			condition: isStabilityUnlocked,
			cost: i => Math.ceil(140 * 2.05 ** i),
			effects: () => [add('stability_boost', 0.25)],
		}),
		...createUpgrades({
			category: 'Stability Field',
			id: 'stability_speed',
			count: 10,
			currency: CurrenciesTypes.PROTONS,
			familyName: 'Field Coherence',
			icon: 'stabilityField',
			name: i => `Field Coherence ${i}`,
			description: () => `The Stability Field grows 10% faster`,
			condition: isStabilityUnlocked,
			cost: i => Math.ceil(100 * 2.25 ** i),
			effects: () => [add('stability_speed', 0.1)],
		}),
		...createUpgrades({
			category: 'Stability Field',
			id: 'stability_expansion',
			count: 5,
			currency: CurrenciesTypes.PROTONS,
			familyName: 'Temporal Expansion',
			icon: 'stabilityField',
			name: i => `Temporal Expansion ${i}`,
			description: () => `+220% Stability Field max bonus, but it takes 220% longer to fill`,
			condition: isStabilityUnlocked,
			cost: i => Math.ceil(500 * 3 ** i),
			effects: () => [add('stability_capacity', 2.2)],
		}),
	];
}

function createElectronUpgrades(): Upgrade[] {
	return [
		...GENERATOR_TYPES.map((generatorType, index): Upgrade => {
			const generator = GENERATORS[generatorType];
			return {
				category: 'Automation',
				id: `electron_auto_buy_speed_${generatorType}`,
				name: `Faster Auto ${generator.name}`,
				description: `Reduces ${generator.name} auto-buy interval by 5 seconds`,
				condition: state => state.skillUpgrades.includes(`${generatorType}AutoBuy`),
				cost: {
					amount: 3 + index,
					currency: CurrenciesTypes.ELECTRONS,
				},
				icon: GENERATOR_ICON_NAMES[generatorType],
				effects: [add('auto_buy', -5000, generatorType)],
			};
		}),
		/** Level 1 is the Auto Upgrade skill, these start at level 2. */
		...createUpgrades({
			category: 'Automation',
			id: 'electron_auto_upgrade',
			count: 3,
			currency: CurrenciesTypes.ELECTRONS,
			familyName: 'Faster Auto Upgrade',
			icon: 'upgrade',
			idForIndex: i => `electron_auto_upgrade_${i + 1}`,
			name: i => `Faster Auto Upgrade ${i + 1}`,
			description: () => 'Reduces auto-upgrade interval by 5 seconds',
			condition: (i, state) => (i === 1 ? state.skillUpgrades.includes('autoUpgrade') : state.upgrades.includes(`electron_auto_upgrade_${i}`)),
			cost: i => 25 + i * 15,
			effects: () => [add('auto_upgrade', -5000)],
		}),
		...createUpgrades({
			category: 'Utility',
			id: 'electron_power_up_interval',
			count: 4,
			currency: CurrenciesTypes.ELECTRONS,
			familyName: 'Faster Power-ups',
			icon: 'higgsBoson',
			name: i => `${i === 1 ? 'Faster' : 'Even Faster'} Power-ups ${i > 1 ? i : ''}`,
			description: i => `Reduces power-up spawn interval by ${i * 10}%`,
			condition: (i, state) => i === 1 || state.upgrades.includes(`electron_power_up_interval_${i - 1}`),
			cost: i => 6 * i,
			effects: i => [mul('power_up_interval', 1 - i * 0.1)],
		}),
		{
			category: 'Production',
			cost: { amount: 10, currency: CurrenciesTypes.ELECTRONS },
			description: '+5% production per generator type owned',
			effects: [mul('global', manager => 1 + GENERATOR_TYPES.filter(type => (manager.generators[type]?.count ?? 0) > 0).length * 0.05)],
			icon: 'generator',
			id: 'electron_cosmic_synergy',
			name: 'Cosmic Synergy',
		},
		{
			category: 'Utility',
			cost: { amount: 10_000, currency: CurrenciesTypes.ELECTRONS },
			description: 'Keep your generators when you Protonize',
			effects: [],
			icon: 'generator',
			id: 'electron_keep_generators',
			name: 'Matter Retention',
		},
		{
			category: 'Utility',
			condition: state => state.totalIonizesAllTime >= 5 && state.upgrades.includes('electron_keep_generators'),
			cost: { amount: 1_000_000, currency: CurrenciesTypes.ELECTRONS },
			description: 'Your generators also survive Electronize',
			effects: [],
			icon: 'generator',
			id: 'electron_keep_generators_deep',
			name: 'Deep Retention',
		},
	];
}

/**
 * Paid in currencies the audit doesn't bound, and kept through every prestige. The audit's floors (`MIN_FLIGHT_FACTOR`, `PIECE_MS_FLOOR`)
 * hold the product of every level here, so a stronger level or a new one means lowering them first. Ids are never renamed.
 */
function createStarshipUpgrades(): Upgrade[] {
	const chained = (id: string) => (i: number, state: GameManager) => galaxyManager.unlocked && (i === 1 || state.upgrades.includes(`${id}_${i - 1}`));
	const levels = [
		{
			costs: [1e29, 2e29, 4e29, 8e29, 1.6e30],
			currency: CurrenciesTypes.PROTONS,
			description: '10% shorter flights',
			effect: mul('flight_time', 0.9),
			familyName: 'Pulse Yield',
			icon: 'proton',
			id: 'proton_pulse_yield',
		},
		{
			costs: [2.7e5, 5.4e5, 5.4e5],
			currency: CurrenciesTypes.ELECTRONS,
			description: '15% shorter flights',
			effect: mul('flight_time', 0.85),
			familyName: 'Drive Tuning',
			icon: 'electron',
			id: 'electron_drive_tuning',
		},
		{
			costs: [1.35e5, 2.7e5],
			currency: CurrenciesTypes.ELECTRONS,
			description: 'Colony pieces build in half the time',
			effect: mul('colony_build_time', 0.5),
			familyName: 'Prefab Modules',
			icon: 'electron',
			id: 'electron_prefab_modules',
		},
	] as const;
	return levels.flatMap(({ costs, currency, description, effect, familyName, icon, id }) =>
		createUpgrades({
			category: 'Starship',
			condition: chained(id),
			cost: i => costs[i - 1],
			count: costs.length,
			currency,
			description: () => description,
			effects: () => [effect],
			familyName,
			icon,
			id,
			name: i => `${familyName} ${i}`,
		}),
	);
}

const upgrades = [
	...GENERATOR_TYPES.flatMap(createGeneratorUpgrades),
	...createGeneratorGroupUpgrades(),
	...createClickPowerUpgrades(),
	...createGlobalUpgrades(),
	...createOfflineCapUpgrades(),
	...createPowerUpIntervalUpgrades(),
	...createLevelBoostUpgrades(),
	...createProtonUpgrades(),
	...createElectronUpgrades(),
	...createStarshipUpgrades(),
];

export const UPGRADES = Object.fromEntries(upgrades.map(upgrade => [upgrade.id, upgrade]));
