import { ACHIEVEMENTS } from '#data/achievements.js';
import { CURRENCIES, CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
import { DAILY_QUEST_COUNT, type DailyQuestContext, getQuestTarget, QUEST_POOL } from '#data/dailyQuests.js';
import { GENERATOR_LEVEL_MULTIPLIER, GENERATOR_LEVEL_UP_COST, GENERATOR_TYPES, GENERATORS, getGeneratorLevelMultiplier } from '#data/generators.js';
import { GENERATOR_ICON_NAMES, type IconName } from '#data/iconNames.js';
import { EXCITED_PHOTON_UPGRADES, getPhotonUpgradeCost, PHOTON_UPGRADES } from '#data/photonUpgrades.js';
import { POWER_UP_DEFAULT_INTERVAL, POWER_UP_MIN_INTERVAL, POWER_UPS } from '#data/powerUp.js';
import { APP_REWARD_QUARKS, QUARK_ACHIEVEMENT_REWARD } from '#data/quarks.js';
import { QUARK_SHOP, type QuarkShopItem } from '#data/quarkShop.js';
import { RADIATION_UPGRADES } from '#data/radiationUpgrades.js';
import { RealmTypes, type RealmType } from '#data/realms.js';
import { SKILL_UPGRADES } from '#data/skillTree.js';
import { KEEP_GENERATOR_UPGRADES, UPGRADES } from '#data/upgrades.js';
import { IONIZE_CPM, IONIZE_HOLD_SECONDS, MASS_PER_ELECTRON } from '#helpers/managers/RadiationManager.svelte.js';
import {
	APP_PRODUCTION_PERCENT,
	ELECTRONS_PROTONS_REQUIRED,
	GENERATOR_COST_MULTIPLIER,
	MAX_BOOST_POINTS,
	OVERDRIVE_COST,
	OVERDRIVE_MULTIPLIER,
	OVERDRIVE_PERIOD_MS,
	PROTONS_ATOMS_REQUIRED,
} from '#lib/constants.js';
import { compact, priceCell, priceText, skillPrice, skillRows } from '#lib/server/guide.server.js';
import type { Effect, PhotonUpgrade, Price, Upgrade } from '#lib/types/game.js';
import type { CurrencyGuide, GuideCell, GuideWay } from '#lib/types/guide.js';

const { ATOMS, ELECTRONS, EXCITED_PHOTONS, HIGGS_BOSON, PHOTONS, PROTONS } = CurrenciesTypes;

/** A circle before any upgrade, the game keeps these numbers inside the component that draws them. */
const CIRCLE = { excitedChance: 0.002, lifetime: 5000, maxPhotons: 10, minPhotons: 1, spawnInterval: 2000 };

/** One boost point adds 10%. */
const MAX_BOOST = 1 + MAX_BOOST_POINTS * 0.1;

/** Hidden until the player has Ionized, so these pages leave them out. */
const LATE_UPGRADES = new Set<string>(['proton_chromatic_lens', KEEP_GENERATOR_UPGRADES[1]]);

const isEarly = ({ category, family, id }: Upgrade) => category !== 'Starship' && !LATE_UPGRADES.has(family ?? id);

const constants = (effects: Effect[]) => effects.flatMap(({ amount }) => (typeof amount === 'number' ? [amount] : []));
const product = (effects: Effect[]) => constants(effects).reduce((result, amount) => result * amount, 1);
const total = (effects: Effect[]) => constants(effects).reduce((result, amount) => result + amount, 0);

const familyProduct = (family: string, levels?: number) =>
	product(Object.values(UPGRADES).filter(upgrade => upgrade.family === family).slice(0, levels).flatMap(({ effects }) => effects));

const upgradePrice = (id: string) => priceText(UPGRADES[id].cost);
const photonPrice = ({ baseCost, currency = PHOTONS }: PhotonUpgrade) => priceText({ amount: baseCost, currency });

const seconds = (ms: number) => `${compact(ms / 1000)} s`;

interface Offer {
	cost: Price;
	description: string;
	icon?: IconName;
	levels: number;
	name: string;
}

const OFFER_COLUMNS = ['Name', 'First price', 'Levels', 'First level'];

/** One offer per row of the Upgrades panel. */
const upgradeOffers = (currency: CurrencyName, shown: (upgrade: Upgrade) => boolean = () => true): Offer[] => {
	const upgrades = Object.values(UPGRADES).filter(upgrade => upgrade.cost.currency === currency && isEarly(upgrade) && shown(upgrade));
	return [...Map.groupBy(upgrades, ({ family, id }) => family ?? id).values()].map(levels => {
		const [{ cost, description, familyName, icon, name }] = levels;
		return { cost, description, icon, levels: levels.length, name: familyName ?? name };
	});
};

const skillsPaidIn = (currency: CurrencyName) =>
	Object.values(SKILL_UPGRADES)
		.filter(({ cost }) => cost.currency === currency)
		.sort((a, b) => a.cost.amount - b.cost.amount);

const offerRows = (offers: Offer[]): GuideCell[][] =>
	offers
		.toSorted((a, b) => a.cost.amount - b.cost.amount)
		.map(({ cost, description, icon, levels, name }) => [{ icon, text: name }, priceCell(cost), levels, description]);

const photonUpgradeTable = (upgrades: Record<string, PhotonUpgrade>, currency: CurrencyName) => ({
	columns: ['Upgrade', 'First price', 'Last price', 'Levels', 'At the last level'],
	rows: Object.values(upgrades)
		.toSorted((a, b) => a.baseCost - b.baseCost)
		.map((upgrade): GuideCell[] => [
			upgrade.name,
			priceCell({ amount: upgrade.baseCost, currency }),
			priceCell({ amount: getPhotonUpgradeCost(upgrade, upgrade.maxLevel - 1), currency }),
			upgrade.maxLevel,
			upgrade.description(upgrade.maxLevel),
		]),
});

const tierTable = (currency: CurrencyName): CurrencyGuide['tables'][number] => ({
	columns: ['Achievement', 'Earned in total'],
	note: `Tiers count everything you ever earned, what you spent or lost in a reset included. With an account, each one is also worth ${QUARK_ACHIEVEMENT_REWARD} Quark.`,
	rows: (CURRENCIES[currency].achievementTiers ?? []).map((amount, i) => [{ icon: 'trophy', text: `Tier ${i + 1}` }, priceCell({ amount, currency })]),
	title: 'Achievement tiers',
});

const boostWay = (currency: CurrencyName): GuideWay => ({
	icon: 'currencyBoost',
	text: `After your first Protonize, each generator level gives a point to place in the Boosts menu. A point on ${currency} adds 10%, up to x${MAX_BOOST} with ${MAX_BOOST_POINTS} points.`,
	title: 'Boost points',
});

const {
	auto_buy_bulk: bulkAssembly,
	auto_clicker: photonAutoClicker,
	cheap_excited_spawn_boost: unstableFlux,
	circle_lifetime: circleDuration,
	circle_size: biggerCircles,
	double_chance: doublePhotons,
	electron_boost: electronAmplifier,
	electron_super_boost: electronOverdrive,
	offline_progress: offlinePhotons,
	photon_efficiency: photonEfficiency,
	photon_proton_boost: photonCatalyst,
	photon_spawn_rate: fasterCircles,
	photon_stability: stablePhotons,
	photon_value: photonValue,
	proton_boost: protonMultiplier,
	proton_super_boost: protonOverdrive,
} = PHOTON_UPGRADES;

const {
	energetic_decay: energeticDecay,
	excited_auto_click: excitedTargeting,
	excited_from_max_photons: photonExcitation,
	excited_photon_stability: stableExcitedPhotons,
	excited_stabilization: fieldOvercharge,
	excited_yield: doubleExcited,
	photon_overdrive: photonOverdrive,
	quantum_fluctuation: quantumFluctuation,
	resonant_frequency: resonantFrequency,
} = EXCITED_PHOTON_UPGRADES;

const maxed = (upgrade: PhotonUpgrade) => upgrade.effects(upgrade.maxLevel);

const spawnInterval = (level: number) => CIRCLE.spawnInterval * product(fasterCircles.effects(level));

const protonBonus = product(UPGRADES.proton_collector.effects) * product(maxed(protonMultiplier)) * product(maxed(protonOverdrive)) * MAX_BOOST;
const electronBonus =
	product(UPGRADES.proton_electron_harvester.effects) *
	familyProduct('proton_electron_boost') *
	product(maxed(electronAmplifier)) *
	product(maxed(electronOverdrive)) *
	MAX_BOOST;

/** Every stage adds an upgrade to the ones above it. */
const excitedRows = (): GuideCell[][] => {
	const flux = CIRCLE.excitedChance + total(maxed(unstableFlux));
	const fluctuation = flux + total(maxed(quantumFluctuation));
	const fastest = spawnInterval(fasterCircles.maxLevel);
	const stages: [string, number, number][] = [
		['No upgrade', CIRCLE.excitedChance, CIRCLE.spawnInterval],
		[`${unstableFlux.name}, all levels`, flux, CIRCLE.spawnInterval],
		[`+ ${quantumFluctuation.name}, all levels`, fluctuation, CIRCLE.spawnInterval],
		[`+ ${fasterCircles.name}, all levels`, fluctuation, fastest],
		[`+ ${photonOverdrive.name}, all levels`, fluctuation, fastest * product(maxed(photonOverdrive))],
	];
	return stages.map(([stage, chance, interval]) => [stage, `${compact(chance * 100)}%`, Math.round(60_000 / interval), compact(Math.round((36_000_000 / interval) * chance) / 10)]);
};

const higgsRows = (): GuideCell[][] => {
	const mastery = constants(UPGRADES.power_up_mastery.effects)[0];
	const electrons = familyProduct('electron_power_up_interval');
	const stages: [string, number][] = [
		['No upgrade', 1],
		['Power-up Mastery', mastery],
		['+ Power-up Interval, 5 levels', mastery * familyProduct('power_up_interval', 5)],
		['+ Faster Power-ups, all levels', mastery * familyProduct('power_up_interval', 5) * electrons],
		['+ Power-up Interval, all levels', mastery * familyProduct('power_up_interval') * electrons],
	];
	return stages.map(([stage, factor]) => {
		const [min, max] = POWER_UP_DEFAULT_INTERVAL.map(interval => Math.max(POWER_UP_MIN_INTERVAL, interval * factor));
		return [stage, `${Math.round(min / 1000)} s`, `${Math.round(max / 1000)} s`, Math.round(3_600_000 / ((min + max) / 2))];
	});
};

const bosonsPerHour = (3_600_000 / OVERDRIVE_PERIOD_MS) * OVERDRIVE_COST;

/** A player just before the first Ionize, so the pool holds every quest these pages may show. */
const QUEST_CONTEXT: DailyQuestContext = {
	chromaticSpawnBoost: 1,
	cosmosStudyReach: 0,
	fuelAffordable: 0,
	hasCosmos: false,
	hasElectronized: true,
	hasPhotonRealm: true,
	hasPrism: false,
	hasRadiationRealm: true,
	hasThirdQuestSlot: true,
	highestAPSRun: 0,
	remainingAchievements: Infinity,
	starlightPerSecond: 0,
};

const QUEST_NEEDS: Record<string, string> = {
	achievements_ten: 'More than 10 achievements left',
	complete_other_daily_quests: 'The Third Daily Quest item',
	electronize_three_times: 'One Electronize done',
	fuel_injected: 'The Radiation Realm',
	higgs_bosons_collected: 'The Photon Realm',
};

const thirdQuest = QUARK_SHOP.convenience_third_daily_quest;
const shopItems = Object.values(QUARK_SHOP);
const themesOf = (realm: RealmType) => shopItems.filter(({ theme }) => theme?.realmId === realm);
const banners = shopItems.filter(({ type }) => type === 'banner');

const cosmeticRow = (icon: IconName, name: string, items: QuarkShopItem[]): GuideCell[] => {
	const costs = items.map(({ cost }) => cost);
	const [min, max] = [Math.min(...costs), Math.max(...costs)];
	return [{ icon, text: name }, items.length, { icon: 'quark', text: min === max ? `${min}` : `${min} to ${max}` }];
};

/** Pages of the currencies met before the first Ionize, and of the Quarks, by slug. */
export const EARLY_CURRENCY_GUIDES: Record<string, CurrencyGuide> = {
	atoms: {
		chapters: ['getting-started', 'skill-tree', 'protonize'],
		earn: [
			{
				icon: 'click',
				text: 'A click gives 1 Atom at first. The Click upgrades raise it, and Global Click Power adds a share of your production to every click, so clicks stay useful later.',
				title: 'Clicking the atom',
			},
			{
				icon: 'generator',
				text: `Nine generators make Atoms on their own, from the ${GENERATORS.molecule.name} to the ${GENERATORS.blackHole.name}. They soon make far more than your clicks.`,
				title: 'Generators',
			},
			{
				icon: 'upgrade',
				text: 'They multiply what you already have. Some boost one generator, others boost all production.',
				title: 'Upgrades',
			},
			{
				icon: 'level',
				text: `With the Unlock Levels skill (${skillPrice('unlockLevels')}), the Atoms you earn also give XP. Level Boost and Level Mastery then turn your level into production.`,
				title: 'Your level',
			},
			{
				icon: 'higgsBoson',
				text: `Catching one multiplies your Atoms by ${POWER_UPS[0].multiplier} to ${POWER_UPS[POWER_UPS.length - 1].multiplier} for a few seconds.`,
				title: 'The Higgs Boson',
			},
			{
				icon: 'speed',
				text: `The Auto Clicker skill (${skillPrice('autoClicker')}) clicks once per second for you. Auto Clicker Speed, also paid in Protons, makes it faster.`,
				title: 'The Auto Clicker',
			},
			{
				icon: 'stabilityField',
				text: `This skill (${skillPrice('stabilityField')}) builds up to x2 production over 10 minutes without a click, and more with its upgrades.`,
				title: 'The Stability Field',
			},
			{
				icon: 'proton',
				text: `Proton upgrades like Proton Power multiply all production for good. In the Photon Realm, ${photonEfficiency.name} adds 1% per photon upgrade level.`,
				title: 'The other currencies',
			},
			{
				icon: 'radiation',
				text: 'Once the Radiation Realm is open, the reactor multiplies all production as long as it has fuel.',
				title: 'The reactor',
			},
			{
				icon: 'collider',
				text: `This skill (${skillPrice('collider')}) gives a production bonus that every player raises together. Injecting a particle needs an account.`,
				title: 'The Collider',
			},
			boostWay(ATOMS),
			{
				icon: 'offline',
				text: `The Offline Progress skill (${skillPrice('offlineProgress')}) pays 10% of your production while the game is closed, for up to 6 hours. Offline Cap upgrades raise the limit to 3 days.`,
				title: 'While you are away',
			},
			{
				icon: 'website',
				text: `Install the game from the settings: production is ${APP_PRODUCTION_PERCENT}% higher while you play in the app.`,
				title: 'The installed app',
			},
		],
		facts: [
			{ icon: 'molecule', label: 'First generator', value: priceText(GENERATORS.molecule.cost) },
			{ icon: 'skillTreeMaster', label: 'Skill Tree opens', value: skillPrice('unlockLevels') },
			{ icon: 'proton', label: 'First Protonize', value: priceText({ amount: PROTONS_ATOMS_REQUIRED, currency: ATOMS }) },
			{ icon: 'photon', label: 'Photon Realm', value: skillPrice('purpleRealm') },
		],
		intro: [
			'Atoms are the first currency of the game and the one you always need. You earn them by clicking the atom and from your generators, and the big counter above the atom shows how many you hold.',
			'They pay for generators, for most upgrades and for the first skills. Every Protonize takes them back, so a run is a race to make them faster than the last time.',
		],
		resets: `All three resets take every Atom you hold: Protonize, Electronize and Ionize. They also take your level and the upgrades bought with Atoms. Your generators go too, unless you own ${UPGRADES[KEEP_GENERATOR_UPGRADES[0]].name} (${upgradePrice(KEEP_GENERATOR_UPGRADES[0])}), which keeps them through a Protonize. The Proton upgrade Quick Start gives you some Atoms back at the start of a run.`,
		spend: [
			{
				icon: 'upgrade',
				text: 'Buy each one as soon as you can afford it, the Buy all button does it for you. In your first run, if one is less than a minute of income away, wait for it before you buy more generators.',
				title: 'Upgrades',
			},
			{
				icon: 'generator',
				text: `Everything else goes into them. Buy each new one as soon as you can, then push the one that produces the most to ${GENERATOR_LEVEL_UP_COST} copies, where it gains a level.`,
				title: 'Generators',
			},
			{
				icon: 'level',
				text: `Costs ${skillPrice('unlockLevels')} and opens the rest of the Skill Tree. Like every skill, you keep it forever.`,
				title: 'Unlock Levels',
			},
			{
				icon: 'offline',
				text: `Costs ${skillPrice('offlineProgress')}. Get it before your first long break.`,
				title: 'Offline Progress',
			},
			{
				icon: 'proton',
				text: `Save up to at least ${compact(PROTONS_ATOMS_REQUIRED)} Atoms and trade them for Protons. Only the Atoms you hold count, not those you spent.`,
				title: 'Your first Protonize',
			},
			{
				icon: 'photon',
				text: `Costs ${skillPrice('purpleRealm')}, usually after a few Protonizes. It opens the second realm.`,
				title: 'The Photon Realm',
			},
		],
		tables: [
			{
				columns: ['Generator', 'First price', 'Atoms per second', `First ${GENERATOR_LEVEL_UP_COST} copies`, `${GENERATOR_LEVEL_UP_COST} copies make`],
				note: `Rates are before any upgrade. Production doubles little by little over ${GENERATOR_LEVEL_UP_COST} copies, and the level you gain there adds x${GENERATOR_LEVEL_MULTIPLIER}: that is why ${GENERATOR_LEVEL_UP_COST} copies make far more than ${GENERATOR_LEVEL_UP_COST} times one.`,
				rows: GENERATOR_TYPES.map(type => {
					const { cost, name, rate } = GENERATORS[type];
					const copies = GENERATOR_LEVEL_UP_COST;
					const all = (cost.amount * (GENERATOR_COST_MULTIPLIER ** copies - 1)) / (GENERATOR_COST_MULTIPLIER - 1);
					return [
						{ icon: GENERATOR_ICON_NAMES[type], text: name },
						priceCell(cost),
						compact(rate),
						priceCell({ amount: all, currency: ATOMS }),
						`${compact(rate * copies * getGeneratorLevelMultiplier(copies, 1))}/s`,
					];
				}),
				title: 'What each generator costs and makes',
			},
			{
				columns: ['Generator', 'Boost, first level', 'Multiplier', 'Level Mastery'],
				note: `Boost has ${Object.values(UPGRADES).filter(({ family }) => family === 'molecule').length} levels per generator and opens a few more after each of your first Protonizes. Multiplier doubles the generator and needs 100 copies. Level Mastery adds 10% per level of the generator.`,
				rows: GENERATOR_TYPES.map(type => {
					const id = type.toLowerCase();
					return [
						{ icon: GENERATOR_ICON_NAMES[type], text: GENERATORS[type].name },
						priceCell(UPGRADES[`${id}_1`].cost),
						priceCell(UPGRADES[`${id}_multiplier`].cost),
						priceCell(UPGRADES[`${id}_level_mastery`].cost),
					];
				}),
				title: 'Upgrades of each generator',
			},
			{
				columns: OFFER_COLUMNS,
				rows: offerRows(upgradeOffers(ATOMS, ({ family, id }) => !GENERATOR_TYPES.some(type => family === type.toLowerCase() || id.startsWith(`${type.toLowerCase()}_`)))),
				title: 'The other upgrades paid in Atoms',
			},
			tierTable(ATOMS),
		],
		tips: [
			`When a generator is close to a multiple of ${GENERATOR_LEVEL_UP_COST}, finish it: the new level gives x${GENERATOR_LEVEL_MULTIPLIER} at once.`,
			'Click Mastery adds 10% production per 100 clicks in the run, and the clicks of the Auto Clicker count too.',
			'Atom Soup adds production for each achievement, so the easy achievements are worth a detour.',
			'Stop buying a little before you Protonize: only the Atoms you hold turn into Protons.',
			'If the list of upgrades looks empty, Protonize. The next levels of the generator Boosts open after it.',
		],
	},
	electrons: {
		chapters: ['electronize', 'reactor', 'photon-realm'],
		earn: [
			{
				icon: 'electron',
				text: `The only source of Electrons. It opens at ${compact(ELECTRONS_PROTONS_REQUIRED)} Protons and gives 1 Electron, plus 1 each time the Protons you hold are ten times higher. Everything below multiplies that.`,
				title: 'Electronize',
			},
			{
				icon: 'proton',
				text: `Doubles the gain for ${upgradePrice('proton_electron_harvester')}. You can buy it long before your first Electronize.`,
				title: UPGRADES.proton_electron_harvester.name,
			},
			{
				icon: 'photon',
				text: `Two photon upgrades. The first goes up to x${compact(product(maxed(electronAmplifier)))} from ${photonPrice(electronAmplifier)}, the second up to x${compact(product(maxed(electronOverdrive)))} from ${photonPrice(electronOverdrive)}.`,
				title: `${electronAmplifier.name} and ${electronOverdrive.name}`,
			},
			{
				icon: 'trendingUp',
				text: `Three expensive Proton upgrades, from ${upgradePrice('proton_electron_boost_1')}. Together they give x${compact(familyProduct('proton_electron_boost'))}.`,
				title: 'Electron Yield',
			},
			{
				icon: 'upgrade',
				text: `For ${upgradePrice('proton_electron_boost_total_protonises')}, each Protonize since your last Electronize adds 1 Electron to the base gain, before the multipliers.`,
				title: UPGRADES.proton_electron_boost_total_protonises.name,
			},
			boostWay(ELECTRONS),
		],
		facts: [
			{ icon: 'proton', label: 'First Electronize', value: priceText({ amount: ELECTRONS_PROTONS_REQUIRED, currency: PROTONS }) },
			{ icon: 'molecule', label: 'First automatic buyer', value: skillPrice('moleculeAutoBuy') },
			{ icon: 'radiation', label: 'Radiation Realm', value: skillPrice('radiationRealm') },
			{ icon: 'ionize', label: 'Lost on', value: 'Ionize only' },
		],
		intro: [
			'Electrons come from Electronize, the second reset. They arrive in small numbers at first, but they pay for the automations that play the slow parts of a run for you.',
			'Later they open the Radiation Realm, where they become the fuel of the reactor and the price of its upgrades.',
		],
		resets:
			'Protonize and Electronize never take Electrons, you add to them each time. Ionize takes all of them, along with the reactor upgrades and the fuel in the core. The skills and the other upgrades you bought with Electrons are kept forever.',
		spend: [
			{
				icon: 'generator',
				text: `One skill per generator, from ${skillPrice('moleculeAutoBuy')} for the Molecule to ${skillPrice('blackHoleAutoBuy')} for the Black Hole. Each buys its generator every 30 seconds.`,
				title: 'Automatic generators',
			},
			{
				icon: 'upgrade',
				text: `Costs ${skillPrice('autoUpgrade')} and buys the upgrades you can afford every 30 seconds. With it, a run mostly plays itself. ${UPGRADES.electron_cosmic_synergy.name} (${upgradePrice('electron_cosmic_synergy')}) is a cheap production bonus on the way.`,
				title: 'Auto Upgrade',
			},
			{
				icon: 'radiation',
				text: `Costs ${skillPrice('radiationRealm')} and needs the Photon Realm first.`,
				title: 'The Radiation Realm',
			},
			{
				icon: 'electron',
				text: `Each Electron makes ${MASS_PER_ELECTRON} u of fuel, and the reactor multiplies your Atoms. Share the rest between fuel and the reactor upgrades, which last until you Ionize.`,
				title: 'The reactor',
			},
			{
				icon: 'shieldCheck',
				text: 'They let you click, catch a Higgs Boson or use the auto-clickers without emptying the Stability Field. Skip them if you do not use the field.',
				title: 'The Steady skills',
			},
			{
				icon: 'milestone',
				text: `Costs ${upgradePrice(KEEP_GENERATOR_UPGRADES[0])}. Your generators then survive Protonize, so each run starts at full speed.`,
				title: UPGRADES[KEEP_GENERATOR_UPGRADES[0]].name,
			},
		],
		tables: [
			{
				columns: ['Protons held', 'Electrons', 'With every bonus'],
				note: `The last column counts ${UPGRADES.proton_electron_harvester.name}, all of Electron Yield, both photon upgrades at their last level and ${MAX_BOOST_POINTS} boost points on Electrons: x${compact(electronBonus)} in total.`,
				rows: [1, 2, 3, 4, 5, 6].map(electrons => [
					priceCell({ amount: ELECTRONS_PROTONS_REQUIRED * 10 ** (electrons - 1), currency: PROTONS }),
					priceCell({ amount: electrons, currency: ELECTRONS }),
					priceCell({ amount: electrons * electronBonus, currency: ELECTRONS }),
				]),
				title: 'How many Electrons you get',
			},
			{
				columns: ['Generator', 'Automatic buyer', 'Faster version'],
				note: `Each skill needs the one above it, and the first needs the Auto Clicker (${skillPrice('autoClicker')}). The faster version buys every 25 seconds instead of 30. ${bulkAssembly.name}, a photon upgrade, then buys several copies at a time.`,
				rows: GENERATOR_TYPES.map(type => [
					{ icon: GENERATOR_ICON_NAMES[type], text: GENERATORS[type].name },
					priceCell(SKILL_UPGRADES[`${type}AutoBuy`].cost),
					priceCell(UPGRADES[`electron_auto_buy_speed_${type}`].cost),
				]),
				title: 'Automatic generators',
			},
			{
				columns: OFFER_COLUMNS,
				rows: offerRows([
					...skillsPaidIn(ELECTRONS)
						.filter(({ id }) => !id.endsWith('AutoBuy'))
						.map(skill => ({ ...skill, levels: 1 })),
					...upgradeOffers(ELECTRONS, ({ id }) => !id.startsWith('electron_auto_buy_speed_')),
				]),
				title: 'The other skills and upgrades',
			},
			{
				columns: OFFER_COLUMNS,
				note: `To Ionize for the first time, the reactor has to hold ${compact(IONIZE_CPM)} CPM for ${IONIZE_HOLD_SECONDS} seconds. Coolant Pumps raise the cap that stops you below it.`,
				rows: offerRows(
					Object.values(RADIATION_UPGRADES)
						.filter(({ ionizes }) => !ionizes)
						.map(({ baseCost, description, maxLevel, name }) => ({ cost: { amount: baseCost, currency: ELECTRONS }, description: description(1), icon: 'radiation', levels: maxLevel, name })),
				),
				title: 'Reactor upgrades',
			},
		],
		tips: [
			`Holding ${compact(ELECTRONS_PROTONS_REQUIRED * 5)} Protons gives no more than holding ${compact(ELECTRONS_PROTONS_REQUIRED)}. Go at the threshold or at ten times more, never in between.`,
			`Buy ${UPGRADES.proton_electron_harvester.name} and a few levels of ${electronAmplifier.name} before you repeat Electronize: they double the gain long before more Protons do.`,
			'Electronize again as soon as the gain matches your last one. Waiting for more delays everything that comes after.',
			'Move your boost points to Electrons just before you Electronize. The reset takes the points anyway.',
			'Turn Auto Upgrade off while you save Electrons, it also buys the upgrades paid in Electrons.',
			'Before you Ionize, spend the Electrons you have left on skills and upgrades that stay, since the reset empties them.',
		],
	},
	'excited-photons': {
		chapters: ['photon-realm'],
		earn: [
			{
				icon: 'excitedPhoton',
				text: `Each circle of the Photon Realm has a ${compact(CIRCLE.excitedChance * 100)}% chance to be golden. Collect it like any other circle.`,
				title: 'Golden circles',
			},
			{
				icon: 'photon',
				text: `${unstableFlux.name} (from ${photonPrice(unstableFlux)}) and ${quantumFluctuation.name} (from ${compact(quantumFluctuation.baseCost)} Excited Photon) raise that chance. ${energeticDecay.name} keeps golden circles on screen longer, so you miss fewer.`,
				title: 'A better chance',
			},
			{
				icon: 'speed',
				text: `Every circle is a new try, so ${fasterCircles.name} and ${photonOverdrive.name} bring more golden ones too.`,
				title: 'More circles',
			},
			{
				icon: 'trendingUp',
				text: `${doubleExcited.name} has up to ${compact(total(maxed(doubleExcited)) * 100)}% chance to add one more Excited Photon. ${photonExcitation.name} adds a share of the best purple circle.`,
				title: 'More from each one',
			},
			{
				icon: 'click',
				text: `${excitedTargeting.name} (${photonPrice(excitedTargeting)}) lets the Photon Auto Clicker take golden circles. Without it, the auto-clicker ignores them.`,
				title: 'The auto-clicker',
			},
			{
				icon: 'stabilityField',
				text: `${stableExcitedPhotons.name} multiplies golden circles by a part of your Stability Field.`,
				title: 'The Stability Field',
			},
			boostWay(EXCITED_PHOTONS),
			{
				icon: 'offline',
				text: `With ${offlinePhotons.name} and ${excitedTargeting.name}, the auto-clicker also finds some while the game is closed, 120 times slower.`,
				title: 'While you are away',
			},
		],
		facts: [
			{ icon: 'excitedPhoton', label: 'Chance at first', value: `1 circle in ${Math.round(1 / CIRCLE.excitedChance)}` },
			{ icon: 'trendingUp', label: 'Worth at first', value: '1 Excited Photon' },
			{ icon: 'playTime', label: 'Stays on screen', value: seconds(CIRCLE.lifetime) },
			{ icon: 'ionize', label: 'Lost on', value: 'Ionize only' },
		],
		intro: [
			'Excited Photons come from the rare golden circles of the Photon Realm. Their tab appears in the upgrades of the realm once you have caught your first one.',
			'Their upgrades mostly feed themselves: more golden circles, worth more each. The others speed up the whole realm and its auto-clicker.',
		],
		resets: 'Protonize and Electronize leave your Excited Photons alone. Ionize takes them all. The upgrades you bought with them are kept through every reset.',
		spend: [
			{
				icon: 'excitedPhoton',
				text: `Starts at ${compact(quantumFluctuation.baseCost)} Excited Photon and makes golden circles more frequent, which pays for all the rest. Its ${quantumFluctuation.maxLevel} levels are worth it all along.`,
				title: quantumFluctuation.name,
			},
			{
				icon: 'trendingUp',
				text: `${photonExcitation.name} (from ${photonPrice(photonExcitation)}), to level 2 at least, then ${doubleExcited.name} (from ${photonPrice(doubleExcited)}). Each golden circle gives more.`,
				title: 'More per golden circle',
			},
			{
				icon: 'click',
				text: `Costs ${photonPrice(excitedTargeting)}. The auto-clicker then collects golden circles too, even while you are in another realm.`,
				title: excitedTargeting.name,
			},
			{
				icon: 'photon',
				text: `From ${photonPrice(resonantFrequency)}, for up to ${total(maxed(resonantFrequency))} more circles every 5 seconds.`,
				title: resonantFrequency.name,
			},
			{
				icon: 'speed',
				text: `From ${photonPrice(photonOverdrive)}. All circles appear faster, purple ones included.`,
				title: photonOverdrive.name,
			},
			{
				icon: 'stabilityField',
				text: `${stableExcitedPhotons.name} first, then ${fieldOvercharge.name}, which makes the bonus of the field up to ${product(fieldOvercharge.effects(fieldOvercharge.maxLevel).slice(0, 1))} times larger. Only for players who use the Stability Field.`,
				title: 'The Stability Field upgrades',
			},
		],
		tables: [
			{
				columns: ['Upgrades owned', 'Chance', 'Circles per minute', 'Golden circles per hour'],
				note: 'Averages, each row adds to the ones above. You still have to collect them before they fade.',
				rows: excitedRows(),
				title: 'How often a golden circle appears',
			},
			{
				columns: [`${photonValue.name} level`, ...Array.from({ length: photonExcitation.maxLevel }, (_, i) => `Excitation ${i + 1}`)],
				note: `Excited Photons per golden circle, with ${photonExcitation.name} at level 1 to ${photonExcitation.maxLevel}. The game rounds the total down, so the first level does nothing until ${photonValue.name} is high enough.`,
				rows: [0, photonValue.maxLevel / 2, photonValue.maxLevel].map(value => [
					value,
					...Array.from({ length: photonExcitation.maxLevel }, (_, i) => Math.floor(1 + (CIRCLE.maxPhotons + total(photonValue.effects(value))) * total(photonExcitation.effects(i + 1)))),
				]),
				title: 'What a golden circle is worth',
			},
			{ ...photonUpgradeTable(EXCITED_PHOTON_UPGRADES, EXCITED_PHOTONS), title: 'Every Excited Photon upgrade' },
			tierTable(EXCITED_PHOTONS),
		],
		tips: [
			'When several circles are on screen, take the golden one first.',
			`Raise ${photonValue.name} too. It is paid in Photons, but ${photonExcitation.name} counts it for golden circles.`,
			`Before ${fieldOvercharge.name}, get the skills Steady Photon Auto-clicker (${skillPrice('stableQuantumFlux')}) and Steady Photon Hands (${skillPrice('stableInteraction')}). Without them, every photon you collect empties the field.`,
			'Spend them before you Ionize. The upgrades stay, the Excited Photons do not.',
		],
	},
	'higgs-boson': {
		chapters: ['getting-started', 'skill-tree'],
		earn: [
			{
				icon: 'higgsBoson',
				text: 'Click the golden particle that appears on the Atom Realm. Each one gives 1 Higgs Boson and starts a random boost.',
				title: 'Catching one',
			},
			{
				icon: 'atom',
				text: `Power-up Mastery (${upgradePrice('power_up_mastery')}) and the ${upgradeOffers(ATOMS, ({ family }) => family === 'power_up_interval')[0].levels} levels of Power-up Interval bring them more often. Both are lost when you Protonize.`,
				title: 'Upgrades paid in Atoms',
			},
			{
				icon: 'electron',
				text: `The ${upgradeOffers(ELECTRONS, ({ family }) => family === 'electron_power_up_interval')[0].levels} levels of Faster Power-ups start at ${upgradePrice('electron_power_up_interval_1')} and are kept forever.`,
				title: 'Upgrades paid in Electrons',
			},
		],
		facts: [
			{ icon: 'playTime', label: 'A new one every', value: `${POWER_UP_DEFAULT_INTERVAL.map(ms => ms / 60_000).join(' to ')} minutes` },
			{ icon: 'moon', label: 'Starts to fade after', value: '25 s' },
			{ icon: 'higgsBoson', label: 'Per catch', value: '1 Higgs Boson' },
			{ icon: 'shieldCheck', label: 'Lost on', value: 'Nothing' },
		],
		intro: [
			'The Higgs Boson is both a bonus and a currency. A golden particle appears on the Atom Realm every few minutes. Click it to start a short boost on your Atoms and to keep one Higgs Boson.',
			'You can ignore the currency at first. It becomes useful with the Higgs Overdrive skill, which spends Higgs Bosons to double the generators you choose.',
		],
		resets:
			'No reset takes your Higgs Bosons. Protonize, Electronize and Ionize all leave the balance as it is, only a boost that is still running ends. Overdrive turns off when a reset takes your generators.',
		spend: [
			{
				icon: 'overdrive',
				text: `Save ${skillPrice('higgsOverdrive')} for it. It needs the ${SKILL_UPGRADES.boostAssignAll.name} skill (${skillPrice('boostAssignAll')}) first.`,
				title: 'The Higgs Overdrive skill',
			},
			{
				icon: 'generator',
				text: `${OVERDRIVE_COST} Higgs Boson every ${OVERDRIVE_PERIOD_MS / 60_000} minutes for x${OVERDRIVE_MULTIPLIER} production. It renews by itself until you turn it off or run out.`,
				title: 'Overdrive on your best generator',
			},
			{
				icon: 'upgrade',
				text: `Each one costs ${bosonsPerHour} Higgs Bosons per hour. Add one when you catch more than you spend.`,
				title: 'Overdrive on the next ones',
			},
		],
		tables: [
			{
				columns: ['Boost', 'Atoms', 'Lasts', 'Worth'],
				note: 'Worth is the production it adds, in seconds of your normal production. The boost is random and they are all close, so the number you catch matters more than which one. Two different boosts at once multiply each other, the same one twice only starts again.',
				rows: POWER_UPS.map(({ duration, multiplier, name }) => [{ icon: 'higgsBoson', text: name }, `x${multiplier}`, seconds(duration), seconds((multiplier - 1) * duration)]),
				title: 'The five boosts',
			},
			{
				columns: ['Upgrades owned', 'Shortest wait', 'Longest wait', 'At most per hour'],
				note: `Each row adds to the ones above. The wait never goes under ${POWER_UP_MIN_INTERVAL / 1000} seconds. The last column is an average for a player who catches each one as soon as it appears.`,
				rows: higgsRows(),
				title: 'How often one appears',
			},
			{
				columns: ['Generators on Overdrive', 'Per hour', 'Per day'],
				rows: [1, 2, 3, 5, GENERATOR_TYPES.length].map(count => [
					count,
					priceCell({ amount: count * bosonsPerHour, currency: HIGGS_BOSON }),
					priceCell({ amount: count * bosonsPerHour * 24, currency: HIGGS_BOSON }),
				]),
				title: 'What Overdrive costs',
			},
			tierTable(HIGGS_BOSON),
		],
		tips: [
			'You only see the particle on the Atom Realm. If one appears while you are in another realm, you have 30 seconds to come back for it.',
			'Your best generator for Overdrive is the one with the largest share of your Atoms. The share is written next to its production.',
			'With the Offline Progress skill, Overdrive keeps running and spending while the game is closed. Turn it off before you leave if you want to save your Higgs Bosons.',
			`Turning Overdrive off does not waste the time you paid for: you can turn it back on for free until the ${OVERDRIVE_PERIOD_MS / 60_000} minutes are over.`,
			`Catching one empties the Stability Field, until you own the ${SKILL_UPGRADES.stableAnomalies.name} skill (${skillPrice('stableAnomalies')}).`,
			'If you are signed in, each catch also has a small chance to give a Quark.',
		],
	},
	photons: {
		chapters: ['photon-realm'],
		earn: [
			{
				icon: 'click',
				text: `Click the purple circles before they fade. Each is worth ${CIRCLE.minPhotons} to ${CIRCLE.maxPhotons} Photons before any upgrade.`,
				title: 'Collecting circles',
			},
			{
				icon: 'magnet',
				text: `The ${SKILL_UPGRADES.hoverCollection.name} skill (${skillPrice('hoverCollection')}) collects circles as you move over them, or slide your finger on a phone. It needs one photon upgrade first.`,
				title: 'Without clicking',
			},
			{
				icon: 'speed',
				text: `${fasterCircles.name} brings circles more often, up to ${compact(60_000 / spawnInterval(fasterCircles.maxLevel))} per minute instead of ${compact(60_000 / CIRCLE.spawnInterval)}.`,
				title: 'More circles',
			},
			{
				icon: 'trendingUp',
				text: `${photonValue.name} adds up to ${total(maxed(photonValue))} Photons per circle, and ${doublePhotons.name} has up to ${compact(total(maxed(doublePhotons)) * 100)}% chance to double them.`,
				title: 'Better circles',
			},
			{
				icon: 'playTime',
				text: `${circleDuration.name} and ${biggerCircles.name} make circles easier to catch.`,
				title: 'Fewer missed circles',
			},
			{
				icon: 'photon',
				text: `${photonAutoClicker.name} (from ${photonPrice(photonAutoClicker)}) collects up to ${total(maxed(photonAutoClicker))} circles every 5 seconds, even while you are in another realm.`,
				title: 'The auto-clicker',
			},
			{
				icon: 'stabilityField',
				text: `${stablePhotons.name} multiplies circles by a part of your Stability Field.`,
				title: 'The Stability Field',
			},
			boostWay(PHOTONS),
			{
				icon: 'offline',
				text: `${offlinePhotons.name} (${photonPrice(offlinePhotons)}) keeps the auto-clicker working while the game is closed, 120 times slower. It needs the Offline Progress skill.`,
				title: 'While you are away',
			},
		],
		facts: [
			{ icon: 'photon', label: 'Photon Realm', value: skillPrice('purpleRealm') },
			{ icon: 'speed', label: 'A circle every', value: seconds(CIRCLE.spawnInterval) },
			{ icon: 'trendingUp', label: 'Per circle', value: `${CIRCLE.minPhotons} to ${CIRCLE.maxPhotons} Photons` },
			{ icon: 'playTime', label: 'A circle stays', value: seconds(CIRCLE.lifetime) },
			{ icon: 'ionize', label: 'Lost on', value: 'Ionize only' },
		],
		intro: [
			'Photons are the currency of the Photon Realm, the second realm of the game. Purple circles float there, and each one you collect gives a few Photons.',
			'They buy upgrades that you keep through every reset. Some help the realm itself, others raise your Atoms, your Protons and your Electrons, so the realm helps all the rest of your game.',
		],
		resets: 'Protonize and Electronize leave your Photons alone, so you can save them over many runs. Ionize takes them all. Photon upgrades are kept through every reset, Ionize included.',
		spend: [
			{
				icon: 'photon',
				text: `${fasterCircles.name} (from ${photonPrice(fasterCircles)}) and ${photonValue.name} (from ${photonPrice(photonValue)}). More circles, worth more each, pay for all the rest.`,
				title: 'More Photons',
			},
			{
				icon: 'magnet',
				text: `Costs ${skillPrice('hoverCollection')}. You collect circles by moving over them, so you miss far fewer.`,
				title: SKILL_UPGRADES.hoverCollection.name,
			},
			{
				icon: 'click',
				text: `${photonAutoClicker.name} (from ${photonPrice(photonAutoClicker)}) collects circles while you are in another realm. If you only visit this one, buy its first level before all the rest. ${offlinePhotons.name} (${photonPrice(offlinePhotons)}) does it while the game is closed.`,
				title: 'The auto-clicker',
			},
			{
				icon: 'proton',
				text: `${protonMultiplier.name} (up to x${compact(product(maxed(protonMultiplier)))}) and ${protonOverdrive.name} (up to x${compact(product(maxed(protonOverdrive)))}). Add ${photonEfficiency.name} and ${photonCatalyst.name}, which give 1% Atoms and 1% Protons per photon upgrade level you own.`,
				title: 'More Atoms and Protons',
			},
			{
				icon: 'electron',
				text: `${electronAmplifier.name} (up to x${compact(product(maxed(electronAmplifier)))}) and ${electronOverdrive.name} (up to x${compact(product(maxed(electronOverdrive)))}). They show up once you hold Electrons.`,
				title: 'More Electrons',
			},
			{
				icon: 'generator',
				text: `${stablePhotons.name} (from ${photonPrice(stablePhotons)}) if you use the Stability Field, then ${bulkAssembly.name} (from ${photonPrice(bulkAssembly)}), which lets the automatic buyers take several generators at once.`,
				title: 'The expensive ones',
			},
		],
		tables: [
			{
				columns: [`${fasterCircles.name} level`, 'Price of the level', 'A circle every', 'Circles per minute'],
				note: 'Each level removes the same time from the wait, so the last levels bring far more circles than the first ones.',
				rows: [1, 5, 10, 15, 20, fasterCircles.maxLevel].map(level => [
					level,
					priceCell({ amount: getPhotonUpgradeCost(fasterCircles, level - 1), currency: PHOTONS }),
					seconds(spawnInterval(level)),
					compact(60_000 / spawnInterval(level)),
				]),
				title: 'How fast circles appear',
			},
			{ ...photonUpgradeTable(PHOTON_UPGRADES, PHOTONS), title: 'Every photon upgrade' },
			tierTable(PHOTONS),
		],
		tips: [
			`Take ${fasterCircles.name} to its last level. The final two levels alone bring about ${Math.round((spawnInterval(fasterCircles.maxLevel - 2) / spawnInterval(fasterCircles.maxLevel) - 1) * 100)}% more circles.`,
			`${offlinePhotons.name} is also what lets the automatic generator buyers work while the game is closed.`,
			'Circles keep appearing while you are in another realm, but only the auto-clicker collects them there.',
			'Spend your Photons before you Ionize: the reset takes what you hold and keeps what you bought.',
		],
	},
	protons: {
		chapters: ['protonize', 'skill-tree', 'electronize'],
		earn: [
			{
				icon: 'proton',
				text: `The only source of Protons. It opens at ${compact(PROTONS_ATOMS_REQUIRED)} Atoms and follows the square root of the Atoms you hold: four times more Atoms give twice the Protons.`,
				title: 'Protonize',
			},
			{
				icon: 'trendingUp',
				text: `This Proton upgrade gives x${compact(product(UPGRADES.proton_collector.effects))} Protons for ${upgradePrice('proton_collector')}.`,
				title: UPGRADES.proton_collector.name,
			},
			{
				icon: 'photon',
				text: `${protonMultiplier.name} goes up to x${compact(product(maxed(protonMultiplier)))} from ${photonPrice(protonMultiplier)}, and ${protonOverdrive.name} up to x${compact(product(maxed(protonOverdrive)))} from ${photonPrice(protonOverdrive)}. ${photonCatalyst.name} (${photonPrice(photonCatalyst)}) adds 1% per photon upgrade level you own.`,
				title: 'Photon upgrades',
			},
			boostWay(PROTONS),
		],
		facts: [
			{ icon: 'atom', label: 'First Protonize', value: priceText({ amount: PROTONS_ATOMS_REQUIRED, currency: ATOMS }) },
			{ icon: 'click', label: 'Auto Clicker skill', value: skillPrice('autoClicker') },
			{ icon: 'electron', label: 'Electronize', value: priceText({ amount: ELECTRONS_PROTONS_REQUIRED, currency: PROTONS }) },
			{ icon: 'shieldCheck', label: 'What you buy', value: 'Kept forever' },
		],
		intro: [
			'Protons come from Protonize, the first reset of the game. You give up your Atoms, your generators and the upgrades you bought with Atoms, and you get Protons in return.',
			'Everything you buy with Protons is kept forever, so each run starts stronger than the last. They show up above the Atom counter and have their own tab in the upgrades.',
		],
		resets: 'Protonize adds Protons and never takes any. Electronize takes all the Protons you hold in exchange for Electrons, and Ionize takes them too. The upgrades and skills you bought with Protons are kept through all three.',
		spend: [
			{
				icon: 'globe',
				text: `The first two levels cost ${upgradePrice('proton_boost_1')} and ${upgradePrice('proton_boost_2')}, and together give x${familyProduct('proton_boost', 2)} to all production. Nothing else is worth as much this early.`,
				title: 'Proton Power, two levels',
			},
			{
				icon: 'click',
				text: `Costs ${skillPrice('autoClicker')} and clicks once per second for you. Auto Clicker Speed adds more clicks later.`,
				title: 'The Auto Clicker',
			},
			{
				icon: 'upgrade',
				text: `From ${upgradePrice('protonise_boost_1')} to ${upgradePrice('protonise_boost_3')}. It adds production for each Protonize since your last Electronize, so the sooner you own it, the better.`,
				title: 'Protonize Master, three levels',
			},
			{
				icon: 'proton',
				text: `Proton Power 3 (${upgradePrice('proton_boost_3')}) and its next levels, ${UPGRADES.proton_electron_harvester.name} (${upgradePrice('proton_electron_harvester')}) for your future Electrons, ${UPGRADES.proton_collector.name} (${upgradePrice('proton_collector')}) for your Protons, then the Collider (${skillPrice('collider')}).`,
				title: 'More production and better gains',
			},
			{
				icon: 'electron',
				text: `Stop spending and save ${compact(ELECTRONS_PROTONS_REQUIRED)} Protons for the second reset.`,
				title: 'Your first Electronize',
			},
			{
				icon: 'stabilityField',
				text: `The Stability Field (${skillPrice('stabilityField')}) and its upgrades, once ${SKILL_UPGRADES.stableAutomation.name} (${skillPrice('stableAutomation')}) stops your Auto Clicker from emptying it. If you often close the game, buy the two offline skills much earlier.`,
				title: 'Idle play',
			},
		],
		tables: [
			{
				columns: ['Atoms held', 'Protons', 'With every bonus'],
				note: `The last column counts ${UPGRADES.proton_collector.name}, both photon upgrades at their last level and ${MAX_BOOST_POINTS} boost points on Protons: x${compact(protonBonus)} in total. ${photonCatalyst.name} comes on top.`,
				rows: [1, 5, 10, SKILL_UPGRADES.autoClicker.cost.amount, 100, 1000, 10_000].map(protons => [
					priceCell({ amount: protons ** 2 * PROTONS_ATOMS_REQUIRED, currency: ATOMS }),
					priceCell({ amount: protons, currency: PROTONS }),
					priceCell({ amount: Math.floor(protons * protonBonus), currency: PROTONS }),
				]),
				title: 'How many Protons you get',
			},
			{ columns: ['Skill', 'Price', 'Effect'], rows: skillRows(skillsPaidIn(PROTONS).map(({ id }) => id)), title: 'Skills paid in Protons' },
			{
				columns: OFFER_COLUMNS,
				note: 'The Stability Field upgrades and Auto Clicker Speed only show up once you own the skill they improve.',
				rows: offerRows(upgradeOffers(PROTONS)),
				title: 'Upgrades paid in Protons',
			},
		],
		tips: [
			'Several short runs beat one long wait: doubling your Protons takes four times more Atoms.',
			'Move your boost points to Protons just before you Protonize. Moving them is free, and the reset takes them anyway.',
			'Protonize Master and Particle Accelerator count the Protonizes since your last Electronize, so they start again from zero after it.',
			`Close to Electronize, stop spending: you need ${compact(ELECTRONS_PROTONS_REQUIRED)} Protons in hand, and those you spent do not count. Turn Auto Upgrade off too, it also buys Proton upgrades.`,
		],
	},
	quarks: {
		chapters: ['saves-and-account'],
		earn: [
			{
				icon: 'milestone',
				text: `${DAILY_QUEST_COUNT} quests are picked for you each day at midnight UTC, worth 1 Quark each. Claim them in the Quarks window before the day ends.`,
				title: 'Daily quests',
			},
			{
				icon: 'trophy',
				text: `${QUARK_ACHIEVEMENT_REWARD} Quark for each of the ${Object.keys(ACHIEVEMENTS).length} achievements, once. Claim them in the Achievements tab, one by one or all at once.`,
				title: 'Achievements',
			},
			{
				icon: 'website',
				text: `${APP_REWARD_QUARKS} Quarks the first time you open the installed game while signed in, once per account.`,
				title: 'The installed app',
			},
			{
				icon: 'higgsBoson',
				text: 'Each Higgs Boson you catch while signed in has a small chance to give 1 Quark.',
				title: 'Higgs Bosons',
			},
		],
		facts: [
			{ icon: 'milestone', label: 'Per day from quests', value: `${DAILY_QUEST_COUNT}, or ${DAILY_QUEST_COUNT + 1} with an item` },
			{ icon: 'trophy', label: 'Per achievement', value: `${QUARK_ACHIEVEMENT_REWARD} Quark` },
			{ icon: 'website', label: 'For the installed app', value: `${APP_REWARD_QUARKS} Quarks` },
			{ icon: 'shieldCheck', label: 'Lost on', value: 'Nothing' },
		],
		intro: [
			'Quarks belong to your account, not to your save. You need to sign in to earn and spend them, and they follow you to any device.',
			'They buy permanent boosts, small comforts and looks for your game. Quarks are never sold for real money.',
		],
		resets: 'No reset touches your Quarks or what you bought with them, Ionize included. They are stored on the server with your account, so they do not depend on the save in your browser either.',
		spend: [
			{
				icon: 'milestone',
				text: `Costs ${thirdQuest.cost} Quarks and brings in one more Quark per day.`,
				title: thirdQuest.name,
			},
			{
				icon: 'globe',
				text: `Costs ${QUARK_SHOP.boost_global_production.cost} Quarks. It helps all the time, whatever you do in the game.`,
				title: QUARK_SHOP.boost_global_production.name,
			},
			{
				icon: 'click',
				text: `Costs ${QUARK_SHOP.boost_click_power.cost} Quarks. Take it earlier if you click a lot.`,
				title: QUARK_SHOP.boost_click_power.name,
			},
			{
				icon: 'speed',
				text: 'Faster automatic buyers, longer Higgs Boson boosts, more XP, boost points that survive a reset. Pick what fits the way you play.',
				title: 'The other boosts and conveniences',
			},
			{
				icon: 'atom',
				text: 'New colors for a realm, or a background for your row on the leaderboard. Keep them for last, they cannot be refunded.',
				title: 'Themes and banners',
			},
		],
		tables: [
			{
				columns: ['Item', 'Price in Quarks', 'Effect'],
				note: 'You can refund all of these for their full price at any time.',
				rows: shopItems
					.filter(({ type }) => type === 'boost' || type === 'convenience')
					.toSorted((a, b) => a.cost - b.cost)
					.map(({ cost, description, iconStack, name }) => [{ icon: iconStack?.icon, text: name }, { icon: 'quark', text: `${cost}` }, description]),
				title: 'Boosts and conveniences',
			},
			{
				columns: ['Item', 'Choices', 'Price in Quarks'],
				note: 'Themes and banners are permanent and cannot be refunded. They only change how things look.',
				rows: [
					cosmeticRow('atom', 'Atom Realm themes', themesOf(RealmTypes.ATOMS)),
					cosmeticRow('photon', 'Photon Realm themes', themesOf(RealmTypes.PHOTONS)),
					cosmeticRow('radiation', 'Radiation Realm themes', themesOf(RealmTypes.RADIATION)),
					cosmeticRow('players', 'Leaderboard banners', banners),
				],
				title: 'Themes and banners',
			},
			{
				columns: ['Quest', 'Needs'],
				note: 'Atoms and fuel show their smallest target here, both grow with your game. More quests join the list later in the game.',
				rows: QUEST_POOL.filter(({ isAvailable }) => isAvailable?.(QUEST_CONTEXT) ?? true).map(quest => [quest.description(getQuestTarget(quest, QUEST_CONTEXT)), QUEST_NEEDS[quest.id] ?? 'Nothing']),
				title: 'The daily quests',
			},
		],
		tips: [
			'Boosts refund at full price, so swap them freely: more production for a push, then something else.',
			'Claim your achievements from time to time. They pile up fast in the first days and make your first big purchase.',
			'Sign in before you play: the quests of a new day start from zero when your account loads them, so what you did before that does not count.',
			'If a quest asks for a Protonize or upgrades, do it at the end of a run you wanted to finish anyway.',
		],
	},
};
