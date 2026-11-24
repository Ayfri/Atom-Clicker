import type { Achievement, AchievementGroup } from '#lib/types/game.js';
import type { GameManager } from '#helpers/managers/GameManager.svelte.js';
import { tierIconStack } from '#helpers/iconStacks.js';
import { chromaticManager } from '#helpers/managers/ChromaticManager.svelte.js';
import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
import { formatNumber } from '#lib/utils.js';
import { CHROMATIC_COLORS } from '#data/chromatic.js';
import { CLICKABLE_OBJECTS, COSMOS_INSTRUMENTS, COSMOS_OBJECTS, SKY_CLICK_TIERS, skyClickAchievementId } from '#data/cosmos.js';
import { CURRENCIES, CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
import { GENERATOR_TYPES, GENERATORS, type GeneratorType } from '#data/generators.js';
import { GUEST_STAR_TIERS, guestStarAchievementId } from '#data/guestStars.js';
import { CURRENCY_ICON_NAMES, GENERATOR_ICON_NAMES } from '#data/iconNames.js';
import { NEUTRINO_TIERS, neutrinoAchievementId } from '#data/neutrinos.js';
import { SKILL_UPGRADES } from '#data/skillTree.js';
import { SHIELD_IDS, SHIELDS } from '#data/starship.js';
import { UPGRADES } from '#data/upgrades.js';

const SPECIAL_ACHIEVEMENTS: Achievement[] = [
	{
		id: 'hidden_atom_clicked',
		name: 'Atomic Discoverer',
		description: 'Found the hidden atom in the credits',
		iconStack: { count: 1, icon: 'atom' },
		hiddenCondition: (manager: GameManager) => !manager.unlockedAchievementIds.has('hidden_atom_clicked'),
		condition: (manager: GameManager) => manager.unlockedAchievementIds.has('hidden_atom_clicked'),
	},
	{
		id: 'skill_tree_master',
		name: 'Skill Tree Master',
		description: 'Master of the atomic realm',
		iconStack: { count: 3, icon: 'skillTreeMaster' },
		hiddenCondition: (manager: GameManager) => manager.skillUpgrades.length === 0,
		condition: (manager: GameManager) => {
			const totalSkillUpgrades = Object.keys(SKILL_UPGRADES).length;
			return manager.skillUpgrades.length >= totalSkillUpgrades;
		},
	},
	{
		id: 'reset_modal_opener',
		name: 'Curious Explorer',
		description: 'Found the reset button... but decided not to press it',
		iconStack: { count: 1, icon: 'trophy' },
		hiddenCondition: (manager: GameManager) => !manager.unlockedAchievementIds.has('reset_modal_opener'),
		condition: (manager: GameManager) => manager.unlockedAchievementIds.has('reset_modal_opener'),
	},
	/** Play time is audited: no cloud save on 02-11-2026 held one of these above its `inGameTime`, unlike the clicks and prestige counters older saves started lower. */
	{
		audited: true,
		id: 'play_time_10min',
		name: 'Getting Started',
		description: 'Play for 10 minutes',
		iconStack: { count: 1, icon: 'playTime' },
		condition: (manager: GameManager) => manager.inGameTime >= 600000, // 10 minutes in ms
	},
	{
		audited: true,
		id: 'play_time_2h',
		name: 'Dedicated Player',
		description: 'Play for 2 hours',
		iconStack: { count: 2, icon: 'playTime' },
		condition: (manager: GameManager) => manager.inGameTime >= 7200000, // 2 hours in ms
	},
	{
		audited: true,
		id: 'play_time_30h',
		name: 'Atomic Addict',
		description: 'Play for 30 hours',
		iconStack: { count: 3, icon: 'playTime' },
		condition: (manager: GameManager) => manager.inGameTime >= 108000000, // 30 hours in ms
	},
	{
		audited: true,
		id: 'play_time_123h',
		name: 'Time Lord',
		description: 'Play for 123 hours',
		iconStack: { count: 3, icon: 'playTime', label: '123h' },
		condition: (manager: GameManager) => manager.inGameTime >= 442800000, // 123 hours in ms
	},
	{
		id: 'time_since_start_10d',
		name: 'Decade Player',
		description: 'Play for 10 days total',
		iconStack: { count: 3, icon: 'playTime', label: '10d' },
		condition: (manager: GameManager) => manager.clock() - manager.startDate >= 864000000, // 10 days in ms
	},
	{
		id: 'time_since_start_123d',
		name: 'Century Gamer',
		description: 'Play for 123 days total',
		iconStack: { count: 3, icon: 'playTime', label: '123d' },
		condition: (manager: GameManager) => manager.clock() - manager.startDate >= 10627200000, // 123 days in ms
	},
	{
		id: 'website_click',
		name: 'Website Visitor',
		description: "Visited the creator's website",
		iconStack: { count: 1, icon: 'website' },
		hiddenCondition: (manager: GameManager) => !manager.unlockedAchievementIds.has('website_click'),
		condition: (manager: GameManager) => manager.unlockedAchievementIds.has('website_click'),
	},
	{
		id: 'coffee_click',
		name: 'Coffee Supporter',
		description: 'Clicked on the Buy me a coffee link',
		iconStack: { count: 1, icon: 'coffee' },
		hiddenCondition: (manager: GameManager) => !manager.unlockedAchievementIds.has('coffee_click'),
		condition: (manager: GameManager) => manager.unlockedAchievementIds.has('coffee_click'),
	},
	{
		id: 'discord_click',
		name: 'Community Member',
		description: 'Joined the Discord community',
		iconStack: { count: 1, icon: 'discord' },
		hiddenCondition: (manager: GameManager) => !manager.unlockedAchievementIds.has('discord_click'),
		condition: (manager: GameManager) => manager.unlockedAchievementIds.has('discord_click'),
	},
	{
		id: 'github_click',
		name: 'Open Source Contributor',
		description: 'Visited the GitHub repository',
		iconStack: { count: 1, icon: 'github' },
		hiddenCondition: (manager: GameManager) => !manager.unlockedAchievementIds.has('github_click'),
		condition: (manager: GameManager) => manager.unlockedAchievementIds.has('github_click'),
	},
	{
		id: 'changelog_modal_opener',
		name: 'Changelog Reader',
		description: "Checked what's new in the game",
		iconStack: { count: 1, icon: 'changelog' },
		hiddenCondition: (manager: GameManager) => !manager.unlockedAchievementIds.has('changelog_modal_opener'),
		condition: (manager: GameManager) => manager.unlockedAchievementIds.has('changelog_modal_opener'),
	},
	{
		id: 'higgs_no_atoms',
		name: 'Pure Luck',
		description: 'Click a Higgs Boson before earning an atom in a run',
		iconStack: { count: 1, icon: 'higgsBoson' },
		/** Unlocked by `incrementBonusHiggsBosonClicks()`, Higgs Bosons never reset so a tick check can't tell when one was caught. */
		condition: (manager: GameManager) => manager.unlockedAchievementIds.has('higgs_no_atoms'),
	},
	{
		id: 'atoms_1000_no_upgrades',
		name: 'Minimalist',
		description: 'Earn 1,000 atoms in a run without buying an atom upgrade, starting atoms excluded',
		iconStack: { count: 3, icon: 'atom', label: '1K' },
		/** Only a Protonize hands out starting atoms, any other reset clears `totalProtonisesRun`. */
		condition: (manager: GameManager) => {
			const startAtoms = manager.totalProtonisesRun > 0 ? manager.effects.value('start_atoms', 0, manager) : 0;
			const earned = manager.currencies[CurrenciesTypes.ATOMS].earnedRun - startAtoms;
			return earned >= 1000 && !manager.upgrades.some(id => UPGRADES[id]?.cost.currency === CurrenciesTypes.ATOMS);
		},
	},
];

function createGeneratorAchievements(generatorId: GeneratorType): Achievement[] {
	const name = GENERATORS[generatorId].name;

	function createGeneratorCountAchievement(
		countName: string,
		number: number,
		tierIndex: number,
		description = `Own ${number} ${name} generators`,
	): Achievement {
		return {
			id: `${number}_${generatorId}`,
			name: `${countName} ${name}`,
			description,
			iconStack: tierIconStack(GENERATOR_ICON_NAMES[generatorId], tierIndex, number),
			hiddenCondition: (manager: GameManager) => !manager.generators[generatorId]?.count,
			condition: (manager: GameManager) => (manager.generators[generatorId]?.count ?? 0) >= number,
		};
	}

	const tiers: { count: number; description?: string; name: string }[] = [
		{ count: 1, description: `Buy your first ${name}`, name: 'One' },
		{ count: 10, name: 'Ten' },
		{ count: 50, name: 'Fifty' },
		{ count: 100, name: 'Hundred' },
		{ count: 250, name: 'Two hundred fifty' },
		{ count: 500, name: 'Five hundred' },
		{ count: 750, name: 'Seven hundred fifty' },
		{ count: 1000, name: 'One thousand' },
		{ count: 1500, name: 'Fifteen hundred' },
	];

	return tiers.map((tier, index) => createGeneratorCountAchievement(tier.name, tier.count, index, tier.description));
}

function createGeneratorTotalAchievements(): Achievement[] {
	function createGeneratorTotalAchievement(count: number, tierIndex: number): Achievement {
		return {
			id: `total_${count}`,
			name: `${count} Generators`,
			description: `Own a total of ${count} generators`,
			iconStack: tierIconStack('generator', tierIndex, count),
			hiddenCondition: (manager: GameManager) => manager.generatorTotals.count === 0,
			condition: (manager: GameManager) => manager.generatorTotals.count >= count,
		};
	}

	return [50, 100, 250, 500, 1000, 2000, 3000, 4000, 5000, 6000, 8000, 10_000].map(createGeneratorTotalAchievement);
}

function createGeneratorLevelsAchievements(): Achievement[] {
	function createGeneratorLevelAchievement(level: number, tierIndex: number): Achievement {
		return {
			/** The id predates the generators rename, quark claims are stored server side under it. */
			id: `buildings_levels_${level}`,
			name: `Levels ${level}`,
			description: `Have a total of ${level} generator levels`,
			iconStack: tierIconStack('generator', tierIndex, level),
			hiddenCondition: (manager: GameManager) => manager.generatorTotals.levels === 0,
			condition: (manager: GameManager) => manager.generatorTotals.levels >= level,
		};
	}

	return [1, 5, 10, 20, 30, 50, 75, 100, 150].map(createGeneratorLevelAchievement);
}

function createAtomsPerSecondAchievements(): Achievement[] {
	function createAtomsPerSecondAchievement(count: number, tierIndex: number): Achievement {
		return {
			/** Quark claims store this id server-side, so it stays in suffix notation whatever the player picks. */
			id: `aps_${formatNumber(count, 2, 'suffix').toLowerCase()}`,
			get name() {
				return `${formatNumber(count)} Atoms per Second`;
			},
			get description() {
				return `Produce ${formatNumber(count)} atoms per second`;
			},
			iconStack: tierIconStack('speed', tierIndex, count),
			condition: (manager: GameManager) => manager.atomsPerSecond >= count,
		};
	}
	return [10, 1e3, 1e7, 1e11, 1e15, 1e19, 1e25, 1e30, 1e40, 1e50, 1e60, 1e75, 1e90].map(createAtomsPerSecondAchievement);
}

function createTotalClicksAchievements(): Achievement[] {
	function createTotalClicksAchievement(count: number, tierIndex: number): Achievement {
		return {
			id: `clicks_${count}`,
			get name() {
				return `${formatNumber(count)} Clicks`;
			},
			get description() {
				return `Click ${formatNumber(count)} times`;
			},
			iconStack: tierIconStack('click', tierIndex, count),
			hiddenCondition: (manager: GameManager) => manager.totalClicksAllTime === 0,
			condition: (manager: GameManager) => manager.totalClicksAllTime >= count,
		};
	}

	return [1, 100, 500, 1000, 5000, 10_000, 50_000, 100_000, 500_000, 1_000_000, 5_000_000, 10_000_000, 50_000_000, 100_000_000].map(
		createTotalClicksAchievement,
	);
}

function createTotalLevelsAchievements(): Achievement[] {
	function createTotalLevelsAchievement(count: number, tierIndex: number): Achievement {
		return {
			id: `levels_${count}`,
			get name() {
				return `Level ${formatNumber(count, 0)}`;
			},
			get description() {
				return `Be at least ${formatNumber(count, 0)} xp level`;
			},
			iconStack: tierIconStack('level', tierIndex, count),
			condition: (manager: GameManager) => manager.playerLevel >= count,
		};
	}

	return [1, 10, 25, 50, 100, 150, 200, 250, 300, 400, 500, 727, 1000].map(createTotalLevelsAchievement);
}

function createProtoniseAchievements(): Achievement[] {
	const tiers = [1, 2, 3, 5, 10, 20, 50, 100, 250, 500, 1000];
	return tiers.map((tier, index) => ({
		id: `protonises_${tier}`,
		name: `${tier} Protonizes`,
		description: `Protonize ${tier} times`,
		iconStack: tierIconStack('proton', index, tier),
		condition: (manager: GameManager) => manager.totalProtonisesAllTime >= tier,
		hiddenCondition: (manager: GameManager) => manager.totalProtonisesAllTime === 0,
	}));
}

function createElectronizeAchievements(): Achievement[] {
	const tiers = [1, 2, 3, 5, 10, 20, 50, 100, 250, 500, 1000];
	return tiers.map((tier, index) => ({
		id: `electronizes_${tier}`,
		name: `${tier} Electronizes`,
		description: `Electronize ${tier} times`,
		iconStack: tierIconStack('electron', index, tier),
		condition: (manager: GameManager) => manager.totalElectronizesAllTime >= tier,
		hiddenCondition: (manager: GameManager) => manager.totalElectronizesAllTime === 0,
	}));
}

function createIonizeAchievements(): Achievement[] {
	return [1, 5, 10, 20, 30, 50].map((tier, index) => ({
		audited: true,
		id: `ionizes_${tier}`,
		name: `${tier} Ionize${tier === 1 ? '' : 's'}`,
		description: `Ionize ${tier} time${tier === 1 ? '' : 's'}`,
		iconStack: tierIconStack('ionize', index, tier),
		condition: (manager: GameManager) => manager.totalIonizesAllTime >= tier,
		hiddenCondition: (manager: GameManager) => manager.totalIonizesAllTime === 0,
	}));
}

/** Counts the weakest color, so farming one color alone never completes a tier. */
function createSpectrumAchievements(): Achievement[] {
	const lowestSpectrum = () => Math.min(...CHROMATIC_COLORS.map(color => chromaticManager.spectrumLevel(color)));
	return [5, 10, 25, 50].map((tier, index) => ({
		audited: true,
		id: `spectrum_${tier}`,
		name: `Spectrum ${tier}`,
		description: `Reach Spectrum ${tier} in all three colors`,
		iconStack: tierIconStack('whiteLight', index, tier),
		condition: () => lowestSpectrum() >= tier,
		hiddenCondition: () => CHROMATIC_COLORS.every(color => chromaticManager.kills[color] === 0),
	}));
}

const cosmosLocked = () => !cosmosManager.unlocked;

/**
 * The tiers land on the end of an era: every naked eye planet, every refractor object, Neptune's system, then the whole sky.
 * Audited: removing a Cosmos object lowers the discovered count on load, so honest holders of the top tier would fail the audit.
 */
function createDiscoveryAchievements(): Achievement[] {
	const total = COSMOS_OBJECTS.filter(object => !object.given).length;
	return [1, 8, 17, 22, total].map((tier, index) => ({
		audited: true,
		id: `cosmos_discoveries_${tier}`,
		name: tier === total ? 'Whole Sky' : `${tier} Discover${tier === 1 ? 'y' : 'ies'}`,
		description: tier === total ? 'Discover every object in the Cosmos' : `Discover ${tier} object${tier === 1 ? '' : 's'} in the Cosmos`,
		iconStack: tierIconStack('planet', index, tier),
		condition: () => cosmosManager.discovered.length >= tier,
		hiddenCondition: cosmosLocked,
	}));
}

/** Total study levels across every object. Audited: removing a Cosmos object drops its study levels on load, so honest holders would fail the audit. */
function createStudyAchievements(): Achievement[] {
	const studyLevels = () => Object.values(cosmosManager.studies).reduce((total, level) => total + level, 0);
	return [10, 50, 150, 300, 450].map((tier, index) => ({
		audited: true,
		id: `cosmos_studies_${tier}`,
		name: `${tier} Study Levels`,
		description: `Reach ${tier} study levels across the Cosmos`,
		iconStack: tierIconStack('moonStar', index, tier),
		condition: () => studyLevels() >= tier,
		hiddenCondition: cosmosLocked,
	}));
}

function createInstrumentAchievements(): Achievement[] {
	return COSMOS_INSTRUMENTS.filter(instrument => instrument.cost > 0).map((instrument, index) => ({
		audited: true,
		id: `cosmos_instrument_${instrument.id}`,
		name: instrument.name,
		description: `Build ${instrument.name}`,
		iconStack: tierIconStack('telescope', index),
		condition: () => cosmosManager.instruments.includes(instrument.id),
		hiddenCondition: cosmosLocked,
	}));
}

/** One series per sky object, hidden until it is in the sky so 24 unknown groups never flood the list. */
function createSkyClickGroups(): AchievementGroup[] {
	const names = [(name: string) => `Glance at ${name}`, (name: string) => `Fixated on ${name}`, (name: string) => `Lost in ${name}`];
	return CLICKABLE_OBJECTS.map(object => ({
		achievements: SKY_CLICK_TIERS.map((tier, index) => ({
			audited: true,
			id: skyClickAchievementId(object.id, tier),
			name: names[index](object.name),
			description: `Click ${object.name} ${formatNumber(tier)} times in the Cosmos`,
			iconStack: tierIconStack('planet', index, tier),
			condition: () => (cosmosManager.clicks[object.id] ?? 0) >= tier,
			hiddenCondition: () => cosmosLocked() || !cosmosManager.objects.includes(object),
		})),
		name: `${object.name} Clicks`,
		tiered: true,
	}));
}

function createGuestStarAchievements(): Achievement[] {
	const names = ['Guest Star', 'Nova Hunter', 'Keeper of the Guest Stars'];
	return GUEST_STAR_TIERS.map((tier, index) => ({
		audited: true,
		id: guestStarAchievementId(tier),
		name: names[index],
		description: `Catch ${tier} guest star${tier === 1 ? '' : 's'} in the Cosmos`,
		iconStack: tierIconStack('star', index, tier),
		condition: () => cosmosManager.guestStars >= tier,
		hiddenCondition: cosmosLocked,
	}));
}

function createNeutrinoAchievements(): Achievement[] {
	const names = ['Ghost Particle', 'Neutrino Detector', 'Kamiokande'];
	return NEUTRINO_TIERS.map((tier, index) => ({
		audited: true,
		id: neutrinoAchievementId(tier),
		name: names[index],
		description: tier === 1 ? 'Catch a neutrino on the Periodic Table' : `Catch ${tier} neutrinos on the Periodic Table`,
		iconStack: tierIconStack('atom', index, tier),
		condition: () => periodicManager.neutrinos >= tier,
		hiddenCondition: () => !periodicManager.unlocked,
	}));
}

const galaxyLocked = () => !galaxyManager.unlocked;

/**
 * Audited: settled systems, surveyed bodies and shields never go down, and the audit refuses a `settled` flag on an unbuilt colony.
 * No achievement counts held Colonists, they get spent.
 */
function createSystemAchievements(): Achievement[] {
	const names = ['First Colony', 'Two Suns', 'Interstellar'];
	return [1, 2, 3].map((tier, index) => ({
		audited: true,
		id: `galaxy_systems_${tier}`,
		name: names[index],
		description: tier === 1 ? 'Settle a star system' : `Settle ${tier} star systems`,
		iconStack: tierIconStack('orbit', index, tier),
		condition: () => galaxyManager.systems >= tier,
		hiddenCondition: galaxyLocked,
	}));
}

/** The tiers stop at 30 because the three reachable systems hold 34 bodies, planets, moons, belts, asteroids and comets. */
function createSurveyedWorldAchievements(): Achievement[] {
	const names = ['Surveyor', 'Cartographer', 'World Walker', 'Astronomer'];
	return [5, 10, 15, 30].map((tier, index) => ({
		audited: true,
		id: `galaxy_bodies_${tier}`,
		name: names[index],
		description: `Survey ${tier} bodies in other star systems`,
		iconStack: tierIconStack('globe', index, tier),
		condition: () => galaxyManager.surveyedBodies.length >= tier,
		hiddenCondition: galaxyLocked,
	}));
}

function createShieldAchievements(): Achievement[] {
	return SHIELD_IDS.map((id, index) => ({
		audited: true,
		id: `galaxy_shield_${id}`,
		name: SHIELDS[id].name,
		description: `Fit the ${SHIELDS[id].name}`,
		iconStack: tierIconStack('shieldCheck', index),
		condition: () => galaxyManager.shields.includes(id),
		hiddenCondition: galaxyLocked,
	}));
}

/** Audited: `sunFound` only grows, and the audit refuses a star without a colony. */
function createColonySkyAchievements(): Achievement[] {
	return [
		{
			audited: true,
			id: 'galaxy_sun_found',
			name: 'Pale Yellow Dot',
			description: 'Find the Sun in the sky of a colony',
			iconStack: tierIconStack('star', 0),
			condition: () => galaxyManager.sunFound.length > 0,
			hiddenCondition: galaxyLocked,
		},
	];
}

function createCurrencyAchievements(types: CurrencyName[], audited = false): AchievementGroup[] {
	return types
		.map(type => CURRENCIES[type])
		.filter(c => c.achievementTiers && c.stat)
		.map(currency => ({
			name: currency.name,
			tiered: true,
			achievements: currency.achievementTiers!.map((tier, index) => {
				let name = () => `${formatNumber(tier)} ${currency.name}`;
				let description = () => `Collect ${formatNumber(tier)} ${currency.name.toLowerCase()}`;

				if (currency.name === CurrenciesTypes.HIGGS_BOSON) {
					const countNames: Record<number, string> = {
						1: 'First',
						10: 'Ten',
						64: '64',
						512: '512',
						4096: '4096',
					};
					name = () => `${countNames[tier] || tier} Bonus Higgs Boson`;
					description = () => `Click ${formatNumber(tier, 0)} bonus higgs boson${tier === 1 ? '' : 's'}`;
				} else if (currency.name === CurrenciesTypes.EXCITED_PHOTONS) {
					name = () => `Excited${index ? ` ${index + 1}` : ''}`;
					description = () => `Earn ${formatNumber(tier)} Excited Photon${tier > 1 ? 's' : ''}`;
				}

				/** Quark claims store these ids server-side, so the prefixes never change. */
				let prefix = currency.id.replaceAll('-', '_');
				if (currency.name === CurrenciesTypes.ATOMS) prefix = 'atoms';
				if (currency.name === CurrenciesTypes.EXCITED_PHOTONS) prefix = 'excited_photons';
				if (currency.name === CurrenciesTypes.HIGGS_BOSON) prefix = 'bonus_higgs_boson_clicked';
				if (currency.name === CurrenciesTypes.PHOTONS) prefix = 'photons';

				return {
					audited,
					id: `${prefix}_${tier}`,
					get name() {
						return name();
					},
					get description() {
						return description();
					},
					iconStack: tierIconStack(CURRENCY_ICON_NAMES[currency.name as CurrencyName], index, tier),
					condition: (manager: GameManager) => {
						const currencyData = manager.currencies[currency.stat as CurrencyName];
						return (currencyData?.earnedAllTime || 0) >= tier;
					},
					hiddenCondition: (manager: GameManager) => {
						const currencyData = manager.currencies[currency.stat as CurrencyName];
						return (currencyData?.earnedAllTime || 0) === 0;
					},
				};
			}),
		}));
}

function createPhotonUpgradeAchievements(): Achievement[] {
	const achievements: Achievement[] = [];

	achievements.push({
		id: 'photon_collector',
		name: 'Photon Collector',
		description: 'Purchase 50 total photon upgrade levels',
		iconStack: { count: 3, icon: 'photon', label: '50' },
		condition: (manager: GameManager) => {
			const totalUpgrades = Object.values(manager.photonUpgrades || {}).reduce((sum, level) => sum + level, 0);
			return totalUpgrades >= 50;
		},
		hiddenCondition: (manager: GameManager) => {
			const totalUpgrades = Object.values(manager.photonUpgrades || {}).reduce((sum, level) => sum + level, 0);
			return totalUpgrades < 10;
		},
	});

	return achievements;
}

function createCurrencyBoostAchievements(): Achievement[] {
	return [
		{
			id: 'first_boost',
			name: 'Power Amplifier',
			description: 'Allocate your first boost point to a currency boost',
			iconStack: { count: 1, icon: 'currencyBoost' },
			condition: (manager: GameManager) => {
				const totalBoosts = Object.values(manager.currencyBoosts || {}).reduce((sum, points) => sum + (points ?? 0), 0);
				return totalBoosts >= 1;
			},
			hiddenCondition: (manager: GameManager) => manager.totalProtonisesAllTime < 1,
		},
		{
			id: 'max_single_boost',
			name: 'Laser Focus',
			description: 'Maximize a single currency boost (20 points)',
			iconStack: { count: 3, icon: 'currencyBoost', label: '20' },
			condition: (manager: GameManager) => {
				const boosts = Object.values(manager.currencyBoosts || {});
				return boosts.some(points => (points ?? 0) >= 20);
			},
			hiddenCondition: (manager: GameManager) => manager.boostPointsTotal < 5,
		},
	];
}
function createRadiationAchievements(): Achievement[] {
	return [
		{
			id: 'radiation_mass_500',
			name: 'Critical Mass',
			description: 'Accumulate 500 mass in the reactor',
			iconStack: { count: 3, icon: 'radiation', label: '500' },
			condition: () => radiationManager.mass >= 500,
			hiddenCondition: () => !radiationManager.unlocked,
		},
		{
			id: 'radiation_power_100',
			name: 'Maximum Power',
			description: 'Reach 100% power level',
			iconStack: { count: 2, icon: 'radiation', label: '100%' },
			condition: () => radiationManager.controlRodLevel >= 1,
			hiddenCondition: () => radiationManager.controlRodLevel < 0.1,
		},
		{
			id: 'radiation_cpm_1000',
			name: 'Radioactive',
			description: 'Reach 1000 CPM',
			iconStack: { count: 3, icon: 'radiation', label: '1K' },
			condition: () => radiationManager.currentCpm >= 1000,
			hiddenCondition: () => !radiationManager.unlocked,
		},
		{
			id: 'radiation_upgrades_20',
			name: 'Nuclear Engineer',
			description: 'Purchase 20 Reactor Upgrades',
			iconStack: { count: 3, icon: 'upgrade', label: '20' },
			condition: (manager: GameManager) => {
				const upgrades = manager.radiationUpgrades || {};
				const count = Object.values(upgrades).reduce((a, b) => a + b, 0);
				return count >= 20;
			},
			hiddenCondition: () => !radiationManager.unlocked,
		},
	];
}

export const ACHIEVEMENT_GROUPS: AchievementGroup[] = [
	...GENERATOR_TYPES.map(type => ({ achievements: createGeneratorAchievements(type), name: GENERATORS[type].name, tiered: true })),
	{ achievements: createGeneratorTotalAchievements(), name: 'Generators Owned', tiered: true },
	{ achievements: createGeneratorLevelsAchievements(), name: 'Generator Levels', tiered: true },
	{ achievements: createAtomsPerSecondAchievements(), name: 'Atoms per Second', tiered: true },
	{ achievements: createTotalClicksAchievements(), name: 'Clicks', tiered: true },
	{ achievements: createTotalLevelsAchievements(), name: 'Player Level', tiered: true },
	{ achievements: createProtoniseAchievements(), name: 'Protonizes', tiered: true },
	{ achievements: createElectronizeAchievements(), name: 'Electronizes', tiered: true },
	{ achievements: createIonizeAchievements(), name: 'Ionizes', tiered: true },
	...createCurrencyAchievements([CurrenciesTypes.ATOMS, CurrenciesTypes.EXCITED_PHOTONS, CurrenciesTypes.HIGGS_BOSON, CurrenciesTypes.PHOTONS]),
	{ achievements: createCurrencyBoostAchievements(), name: 'Currency Boosts', tiered: false },
	{ achievements: createPhotonUpgradeAchievements(), name: 'Photon Upgrades', tiered: false },
	{ achievements: createRadiationAchievements(), name: 'Reactor', tiered: false },
	{ achievements: SPECIAL_ACHIEVEMENTS, name: 'Special', tiered: false },
	{ achievements: createSpectrumAchievements(), name: 'Spectrum', tiered: true },
	...createCurrencyAchievements([CurrenciesTypes.RED_LIGHT, CurrenciesTypes.GREEN_LIGHT, CurrenciesTypes.BLUE_LIGHT, CurrenciesTypes.WHITE_LIGHT], true),
	{ achievements: createDiscoveryAchievements(), name: 'Discoveries', tiered: true },
	{ achievements: createInstrumentAchievements(), name: 'Instruments', tiered: true },
	{ achievements: createStudyAchievements(), name: 'Studies', tiered: true },
	...createSkyClickGroups(),
	{ achievements: createGuestStarAchievements(), name: 'Guest Stars', tiered: true },
	{ achievements: createNeutrinoAchievements(), name: 'Neutrinos', tiered: true },
	...createCurrencyAchievements([CurrenciesTypes.STARLIGHT], true),
	{ achievements: createSystemAchievements(), name: 'Systems', tiered: true },
	{ achievements: createSurveyedWorldAchievements(), name: 'Surveyed Worlds', tiered: true },
	{ achievements: createShieldAchievements(), name: 'Shields', tiered: false },
	{ achievements: createColonySkyAchievements(), name: 'Colony Sky', tiered: false },
];

export const ACHIEVEMENTS = Object.fromEntries(ACHIEVEMENT_GROUPS.flatMap(group => group.achievements).map(achievement => [achievement.id, achievement]));

/** Pre-built so the per-tick achievement sweep does not rebuild an entries array every second. */
export const ACHIEVEMENT_ENTRIES = Object.entries(ACHIEVEMENTS);
