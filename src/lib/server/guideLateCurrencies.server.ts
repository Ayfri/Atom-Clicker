import {
	BLUE_HALF,
	BOOST_SPECTRUM,
	CHERENKOV_MIN,
	CHROMATIC,
	CHROMATIC_AUTO_DAMAGE,
	CHROMATIC_BASE_SPAWN_INTERVAL,
	CHROMATIC_MAX_ON_SCREEN,
	CHROMATIC_UPGRADES,
	type ChromaticColor,
	type ChromaticUpgrade,
	getChromaticUpgradeCost,
	IONIZE_LIGHT_MILESTONES,
	ionizeLightMultiplier,
	ionizeMilestoneBonus,
	KILLS_PER_SPECTRUM_LEVEL,
	SPECTRUM_DROP_GROWTH,
	SPECTRUM_HP_GROWTH,
	SPECTRUM_MAX,
	WHITE_RECIPE,
} from '#data/chromatic.js';
import {
	APERTURE_WIDEN_MS,
	apertureCost,
	bodyStudyCost,
	COSMOS_INSTRUMENTS,
	COSMOS_OBJECTS,
	IONIZE_FLASH_SECONDS,
	IONIZE_STARLIGHT_STEP,
	SKY_CLICK_STARLIGHT_SECONDS,
	SKY_CLICK_TIER_BOOST,
	SKY_CLICK_TIERS,
	SKY_LIGHT,
	STUDY_MS,
	studyCost,
} from '#data/cosmos.js';
import { CURRENCIES, CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
import { bestTuning, decayCost, ELEMENTS, elementStat, FAMILIES, LAMP_PAYBACK_SECONDS, lightCost } from '#data/elements.js';
import { GUEST_STAR_INTERVAL_MS, GUEST_STAR_REWARD_SECONDS } from '#data/guestStars.js';
import { NEUTRINO_MAX_INTERVAL_MS, NEUTRINO_MIN_INTERVAL_MS, NEUTRINO_SKIP_MS } from '#data/neutrinos.js';
import { reactorCeiling, ROD_TIERS } from '#data/rods.js';
import { CHAINS, DECAY_EVENTS_PER_SECOND, DECAY_SITES, FORGE_COST_SECONDS, FORGE_MILESTONES, FORGED_BY, MAX_FORGES, SITES, siteStudyCost } from '#data/sites.js';
import { SKILL_UPGRADES, SYSTEM_SKILLS } from '#data/skillTree.js';
import { NEARBY_STARS, STAR_KINDS, STARS_BY_ID } from '#data/stars.js';
import {
	CHART_RANGE,
	CHARTS_NEEDED,
	chartPrice,
	COLONY_COLONISTS,
	COLONY_PIECES,
	colonyPiecePrice,
	DRIVES,
	PAID_PART_IDS,
	PAID_PARTS,
	SHIELD_HOLD_MS,
	SHIELDS,
	STAR_CHART_TARGETS,
} from '#data/starship.js';
import { generateSystem, type GeneratedBody, type WorldArchetype } from '#data/systems.js';
import { MAX_BOOST_POINTS } from '#lib/constants.js';
import { compact, priceCell, priceText, skillPrice } from '#lib/server/guide.server.js';
import type { EffectStat, Price } from '#lib/types/game.js';
import type { CurrencyGuide, GuideCell, GuideTable } from '#lib/types/guide.js';

type Table = CurrencyGuide['tables'][number];

const { BLUE_LIGHT, COLONISTS, DECAY_EVENTS, GREEN_LIGHT, RED_LIGHT, STARLIGHT, WHITE_LIGHT } = CurrenciesTypes;

const DAY = 86_400;

const list = (names: readonly string[]) => new Intl.ListFormat('en-GB').format(names);
const percent = (share: number) => `${Math.round(share * 100)}%`;
const seconds = (ms: number) => `${ms / 1000} s`;
const minutes = (ms: number) => ms / 60_000;
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
const elementNames = (elements: readonly number[]) => list(elements.map(z => ELEMENTS[z - 1].name));
const tiers = (name: CurrencyName) => CURRENCIES[name].achievementTiers!.map(compact).join(', ');

const allLevels = (upgrade: ChromaticUpgrade) => sum(Array.from({ length: upgrade.maxLevel }, (_, level) => getChromaticUpgradeCost(upgrade, level)));

const paidWith = (currency: CurrencyName) => Object.values(CHROMATIC_UPGRADES).filter(({ currencies }) => currencies.length === 1 && currencies[0] === currency);

const SHARED_UPGRADES = Object.values(CHROMATIC_UPGRADES).filter(({ currencies }) => currencies.length > 1);

const SHARED_NOTE = `${list(SHARED_UPGRADES.map(({ name }) => name))} also cost this color, with as much of the two others. Their prices are on the White Light page.`;

/** A price paid in several colors at once has no icon, the note of its table says so. */
const upgradeTable = (upgrades: readonly ChromaticUpgrade[]): GuideTable => ({
	columns: ['Upgrade', 'First level', 'Levels', 'All levels', 'Once maxed'],
	rows: upgrades.map(upgrade => {
		const price = (amount: number): GuideCell => (upgrade.currencies.length === 1 ? priceCell({ amount, currency: upgrade.currencies[0] }) : compact(amount));
		return [
			upgrade.name,
			price(upgrade.baseCost),
			upgrade.maxLevel,
			price(allLevels(upgrade)),
			upgrade.description(upgrade.maxLevel),
		];
	}),
});

interface LatePurchase {
	elements: string;
	name: string;
	price: Price;
	rods: boolean;
	what: string;
}

const LATE_PURCHASES: LatePurchase[] = [
	...PAID_PART_IDS.map((id): LatePurchase => {
		const { elements, name, price } = PAID_PARTS[id];
		return { elements: elementNames(elements), name, price, rods: false, what: 'Starship part' };
	}),
	...ROD_TIERS.map(({ cap, elements, name, price }): LatePurchase => ({ elements: elementNames(elements), name, price, rods: true, what: `Reactor rods, output cap x${cap}` })),
].sort((a, b) => a.price.amount - b.price.amount);

const purchasesOf = (currency: CurrencyName) => LATE_PURCHASES.filter(({ price }) => price.currency === currency);

const purchaseTable = (currency: CurrencyName): GuideTable => ({
	columns: ['Purchase', 'What it is', 'Identify first', 'Price'],
	rows: purchasesOf(currency).map(({ elements, name, price, what }) => [name, what, elements, priceCell(price)]),
});

const purchaseNames = (currency: CurrencyName, rods: boolean) => list(purchasesOf(currency).flatMap(purchase => (purchase.rods === rods ? [purchase.name] : [])));

const purchaseTotal = (currency: CurrencyName) => compact(sum(purchasesOf(currency).map(({ price }) => price.amount)));

const readings = (color: ChromaticColor) =>
	ELEMENTS.flatMap(element => {
		const cost = lightCost(element)[color];
		return cost > 0 ? [{ cost, element, tuned: lightCost(element, bestTuning(element.lines))[color] }] : [];
	}).sort((a, b) => b.cost - a.cost);

const readingTotal = (color: ChromaticColor) => compact(sum(readings(color).map(({ cost }) => cost)));

const readingTable = (color: ChromaticColor): Table => {
	const { currency, name } = CHROMATIC[color];
	return {
		columns: ['Element', 'Forged by', 'Price', 'With Prism Tuning'],
		note: `The last column is the ${name} Light part of the price with the tuning window at the place the Table suggests, which is the cheapest for all colors together.`,
		rows: readings(color)
			.slice(0, 8)
			.map(({ cost, element, tuned }) => [
				`${element.name} (${element.symbol})`,
				SITES[FORGED_BY[element.z]].name,
				priceCell({ amount: cost, currency }),
				priceCell({ amount: tuned, currency }),
			]),
		title: `Elements that ask for the most ${name} Light`,
	};
};

const skySources = (color: ChromaticColor) => COSMOS_OBJECTS.filter(({ light }) => light?.[color]);
const skyRate = (color: ChromaticColor) => compact(sum(skySources(color).map(({ light }) => SKY_LIGHT * light![color]!)));
const boostedBy = (stat: EffectStat) => COSMOS_OBJECTS.filter(({ boost }) => boost.stat === stat);
const boostNames = (stat: EffectStat) => list(boostedBy(stat).map(({ name }) => name));
const boostStep = (stat: EffectStat) => percent(boostedBy(stat)[0].boost.amount);
const lanthanides = (stat: EffectStat) => ELEMENTS.filter(element => element.family === 'lanthanide' && elementStat(element) === stat);

const ionizeLight = percent(ionizeLightMultiplier(1) - 1);
const lastMilestone = IONIZE_LIGHT_MILESTONES.at(-1)!;
const lampDays = LAMP_PAYBACK_SECONDS / DAY;

/** What one level adds, worded to follow the name of the upgrade. */
const perLevel = ({ description, name }: ChromaticUpgrade) => {
	const text = description(1);
	return `${name} ${text[0].toLowerCase()}${text.slice(1)} per level`;
};
const upgradeName = (id: string) => CHROMATIC_UPGRADES[id].name;
const maxFocus = (color: ChromaticColor) => 1 + CHROMATIC_UPGRADES[`${color}_focus`].maxLevel;
const extraSeconds = CHROMATIC_UPGRADES.prism_persistence.maxLevel;

const { blue, green, red } = CHROMATIC;
const spectrum = CHROMATIC_UPGRADES.white_spectrum;
const halfHp = blue.hp * BLUE_HALF.hp;
const blueHp = blue.hp + 2 * halfHp;
const blueLight = 2 * BLUE_HALF.drop;

const RED: CurrencyGuide = {
	chapters: ['prism', 'periodic-table', 'interstellar', 'reactor'],
	earn: [
		{
			icon: 'redLight',
			text: `Tap the big red photons with a triangle inside. Each one pays ${red.drop} Light before bonuses, the most of the three colors, but takes ${red.hp} damage to break.`,
			title: 'Break red photons',
		},
		{
			icon: 'trendingUp',
			text: `Every ${KILLS_PER_SPECTRUM_LEVEL} red photons broken raise the red spectrum, up to ${SPECTRUM_MAX}. A level adds ${percent(SPECTRUM_DROP_GROWTH - 1)} Light and ${percent(SPECTRUM_HP_GROWTH - 1)} health.`,
			title: 'Raise the red spectrum',
		},
		{
			icon: 'photon',
			text: `Once you own the photon auto-clicker, it also hits colored photons. Alone it is weak on red ones, at ${percent(CHROMATIC_AUTO_DAMAGE)} of a tap. ${upgradeName('prism_autofocus')}, paid with Blue Light, brings it up to a full tap.`,
			title: 'Let the auto-clicker help',
		},
		{
			icon: 'star',
			text: `Once you own the Spectroscope, these objects give Red Light: ${list(skySources('red').map(({ name }) => name))}. Together they make ${skyRate('red')} per second before you study them. Mira gives only red.`,
			title: 'Collect it from the sky',
		},
		{
			icon: 'decayEvent',
			text: `Each element you identify gives back the Red Light it cost over ${lampDays} days, then keeps paying at the same pace.`,
			title: 'Identify elements',
		},
		{
			icon: 'planet',
			text: `${boostNames('red_light_gain')} raise all Red Light by ${boostStep('red_light_gain')} per level. Some of the worlds you survey around other stars do it too, and red is the only color they can raise.`,
			title: 'Study the right worlds',
		},
		{
			icon: 'ionize',
			text: `Every Ionize adds ${ionizeLight} of the base Light to each break, and more from ${IONIZE_LIGHT_MILESTONES[0]} Ionizes on.`,
			title: 'Ionize again',
		},
	],
	facts: [
		{ icon: 'redLight', label: 'Light per photon', value: String(red.drop) },
		{ icon: 'shieldPlus', label: 'Health at spectrum 0', value: String(red.hp) },
		{ icon: 'playTime', label: 'On screen for', value: seconds(red.lifetime) },
		{ icon: 'orbit', label: 'Movement', value: 'None' },
		{ icon: 'trophy', label: 'Achievements at', value: tiers(RED_LIGHT) },
	],
	intro: [
		'Red Light comes from red photons, the big triangles that join the Photon Realm after your first Ionize. They are the tough ones: they never move and stay for a long time, but they need many taps.',
		'Red is the color of raw power. It boosts atoms and clicks, brings colored photons more often, and pays for the most expensive things you can buy with any color: four parts of the starship, then the best reactor rods.',
	],
	resets: 'Protonize, Electronize and Ionize never take Red Light, your red spectrum or your Prism upgrades. An Ionize even helps, since every break pays more after it. Only the photons on screen are lost when you leave the page.',
	spend: [
		{
			icon: 'click',
			text: `Each level of ${upgradeName('red_focus')} adds one damage, and no color needs it more. Once red photons break in time, ${upgradeName('red_yield')} raises what they pay.`,
			title: 'Focused Red, then Red Yield',
		},
		{
			icon: 'speed',
			text: `It costs only Red Light and makes all three colors appear more often. A colored photon comes every ${seconds(CHROMATIC_BASE_SPAWN_INTERVAL)} without it.`,
			title: 'Prism Frequency',
		},
		{
			icon: 'whiteLight',
			text: `${spectrum.name} costs ${spectrum.baseCost} White Light at first, so only ${spectrum.baseCost * WHITE_RECIPE} of each color, and raises every Light you earn from photons.`,
			title: 'A share for White Light',
		},
		{
			icon: 'atom',
			text: `They open at red spectrum ${BOOST_SPECTRUM}. ${upgradeName('red_ember')} multiplies atom production, ${upgradeName('red_spark')} click power. Take Ember first if you do not click much.`,
			title: 'Red Ember and Red Spark',
		},
		{
			icon: 'decayEvent',
			text: `${readings('red').length} elements ask for Red Light, ${readingTotal('red')} for all of them without tuning. Buy ${upgradeName('prism_tuning')} before the expensive ones.`,
			title: 'Elements with red lines',
		},
		{
			icon: 'rocket',
			text: `${purchaseNames(RED_LIGHT, false)} come first, since only the ship can bring the Colonists that shields cost. Then fit the ${purchaseNames(RED_LIGHT, true)} rods. The last ones are the only rods that can pass the shield tests.`,
			title: 'The ship, then the best rods',
		},
	],
	tables: [
		{ ...upgradeTable(paidWith(RED_LIGHT)), note: SHARED_NOTE, title: 'Prism upgrades paid with Red Light' },
		{
			columns: ['Red spectrum', 'Health', `Taps with Focus ${maxFocus('red') - 1}`, 'Light per break'],
			note: 'Without Focused Red, a photon takes one tap per point of health. Light is shown before Red Yield, Full Spectrum and Ionizes. Chromatic Lens, a Proton upgrade that opens after a few Ionizes, doubles your damage with each level.',
			rows: [0, 10, 20, 30, 40, SPECTRUM_MAX].map(level => {
				const hp = red.hp * SPECTRUM_HP_GROWTH ** level;
				return [level, Math.ceil(hp).toLocaleString('en-US'), Math.ceil(hp / maxFocus('red')), compact(red.drop * SPECTRUM_DROP_GROWTH ** level)];
			}),
			title: 'How tough red photons get',
		},
		{
			...purchaseTable(RED_LIGHT),
			note: `${purchaseTotal(RED_LIGHT)} Red Light in total, more than the two other colors together. Rods are fitted in order, and the first ones also wait for Lead.`,
			title: 'Big late purchases',
		},
		readingTable('red'),
	],
	tips: [
		'Start a red photon as soon as it appears. It will not move, so you can go back to it between two green ones.',
		`Once the ship is paid, save your Red Light. The ${ROD_TIERS.at(-1)!.name} rods alone cost ${priceText(ROD_TIERS.at(-1)!.price)}, and every shield needs them.`,
		'With the Quantum Magnetism skill, sweeping over a red photon deals one hit each time you enter it. Tapping stays faster on a single target.',
	],
};

const GREEN: CurrencyGuide = {
	chapters: ['prism', 'periodic-table', 'interstellar'],
	earn: [
		{
			icon: 'greenLight',
			text: `Green photons are the small moving ones with a diamond inside. They break after ${green.hp} damage and pay ${green.drop} Light before bonuses.`,
			title: 'Catch green photons',
		},
		{
			icon: 'playTime',
			text: `They leave after ${seconds(green.lifetime)}. ${upgradeName('prism_persistence')} adds up to ${extraSeconds} s, which helps green far more than the slower colors.`,
			title: 'Give yourself more time',
		},
		{
			icon: 'trendingUp',
			text: `${KILLS_PER_SPECTRUM_LEVEL} broken photons make a spectrum level, worth ${percent(SPECTRUM_DROP_GROWTH - 1)} more Light. Green starts so fragile that its first levels come quickly.`,
			title: 'Climb the green spectrum',
		},
		{
			icon: 'photon',
			text: 'The photon auto-clicker never misses a moving target. It picks its targets at random though, so collect the purple circles yourself and more of its hits land on colored photons.',
			title: 'Let the auto-clicker aim',
		},
		{
			icon: 'star',
			text: `Only ${skySources('green').length} objects radiate green once you own the Spectroscope: ${list(skySources('green').map(({ name }) => name))}. Together they make ${skyRate('green')} per second before studies, the least of the three colors.`,
			title: 'Collect it from the sky',
		},
		{
			icon: 'decayEvent',
			text: `Identified elements give back their Green Light over ${lampDays} days and never stop. ${elementNames(lanthanides('green_light_gain').map(({ z }) => z))} also raise Green Light by ${FAMILIES.lanthanide.step}% each.`,
			title: 'Identify elements',
		},
		{
			icon: 'planet',
			text: `${boostNames('green_light_gain')} is the only object in the sky that raises Green Light, by ${boostStep('green_light_gain')} per level.`,
			title: `Study ${boostNames('green_light_gain')}`,
		},
		{
			icon: 'ionize',
			text: `Each one adds ${ionizeLight} of the base Light to every green photon.`,
			title: 'Ionize again',
		},
	],
	facts: [
		{ icon: 'greenLight', label: 'Light per photon', value: String(green.drop) },
		{ icon: 'shieldPlus', label: 'Health at spectrum 0', value: String(green.hp) },
		{ icon: 'playTime', label: 'On screen for', value: seconds(green.lifetime) },
		{ icon: 'orbit', label: 'Movement', value: 'Fast, in curves' },
		{ icon: 'trophy', label: 'Achievements at', value: tiers(GREEN_LIGHT) },
	],
	intro: [
		`Green Light comes from green photons, the quick ones. They wander across the Photon Realm and are gone in ${green.lifetime / 1000} seconds, so catching them is the hard part, not breaking them.`,
		`They start to appear after your first Ionize. Each one pays little, which often makes green the color you run out of first when you mix White Light. In exchange, its boosts are the ones that speed up your prestiges: more Protons and more Electrons.`,
	],
	resets: 'No prestige takes Green Light, the green spectrum or Prism upgrades. The two green boosts work on the prestiges themselves: Green Bloom raises what a Protonize gives, Green Charge what an Electronize gives, and both stay after an Ionize.',
	spend: [
		{
			icon: 'playTime',
			text: `At level ${extraSeconds} a green photon stays ${green.lifetime / 1000 + extraSeconds} s instead of ${green.lifetime / 1000}, and the other colors gain the same time. Every photon you no longer miss is Light you get.`,
			title: 'Prism Persistence',
		},
		{
			icon: 'click',
			text: `A few levels of ${upgradeName('green_focus')} break them in one tap at low spectrum. After that, ${upgradeName('green_yield')} is what grows your income.`,
			title: 'Focused Green, then Green Yield',
		},
		{
			icon: 'whiteLight',
			text: `${spectrum.name} costs ${spectrum.baseCost} White Light at first, so only ${spectrum.baseCost * WHITE_RECIPE} of each color, and raises every Light you earn from photons. Green is often the color that limits the mix.`,
			title: 'A share for White Light',
		},
		{
			icon: 'proton',
			text: `They open at green spectrum ${BOOST_SPECTRUM} and go up to ${CHROMATIC_UPGRADES.green_bloom.description(CHROMATIC_UPGRADES.green_bloom.maxLevel)} and ${CHROMATIC_UPGRADES.green_charge.description(CHROMATIC_UPGRADES.green_charge.maxLevel)}. Start with the prestige you do the most.`,
			title: 'Green Bloom and Green Charge',
		},
		{
			icon: 'decayEvent',
			text: `Only ${readings('green').length} elements ask for Green Light, the fewest of the three colors. ${readings('green')[0].element.name} alone takes ${compact(readings('green')[0].cost)} of the ${readingTotal('green')}. Buy ${upgradeName('prism_tuning')} before the expensive ones.`,
			title: 'Elements with green lines',
		},
		{
			icon: 'rocket',
			text: `Pay ${purchaseNames(GREEN_LIGHT, false)} of the starship as their elements are identified. The ${purchaseNames(GREEN_LIGHT, true)} rods, first of the ${ROD_TIERS.length} sets, wait for ${elementNames([SHIELDS.flare_1.element])}.`,
			title: 'Ship parts and the first rods',
		},
	],
	tables: [
		{ ...upgradeTable(paidWith(GREEN_LIGHT)), note: SHARED_NOTE, title: 'Prism upgrades paid with Green Light' },
		{
			...purchaseTable(GREEN_LIGHT),
			note: `${purchaseTotal(GREEN_LIGHT)} Green Light in total, the smallest late bill of the three colors. ${ROD_TIERS[0].name} rods also need ${elementNames([SHIELDS.flare_1.element])}, which opens the rods.`,
			title: 'Big late purchases',
		},
		readingTable('green'),
	],
	tips: [
		`Go for green before anything else on screen. Red waits ${red.lifetime / 1000} seconds, green does not.`,
		'Aim a little ahead of it. Its speed never changes, only its direction, and it bounces on the edges.',
		'If White Light is held back by green, put your next levels in Green Yield instead of the color you have too much of.',
		`Buy ${upgradeName('green_bloom')} and ${upgradeName('green_charge')} before a round of Protonizes and Electronizes, since they only count at the moment you reset.`,
	],
};

const coolant = CHROMATIC_UPGRADES.blue_coolant;

const BLUE: CurrencyGuide = {
	chapters: ['prism', 'reactor', 'periodic-table', 'interstellar'],
	earn: [
		{
			icon: 'blueLight',
			text: `Breaking a whole blue photon pays nothing. It splits into two halves that fly apart, and each half pays ${BLUE_HALF.drop} Light before bonuses. The whole one has ${blue.hp} health, a half ${compact(halfHp)}. Halves do not count toward the ${CHROMATIC_MAX_ON_SCREEN} colored photons allowed on screen.`,
			title: 'Break blue photons, then both halves',
		},
		{
			icon: 'radiation',
			text: `Once you have Ionized, a running reactor makes Blue Light by itself, at least ${compact(CHERENKOV_MIN * 3600)} per hour at full output. It follows how close you are to the output cap. Better rods never lower it.`,
			title: 'Run the reactor',
		},
		{
			icon: 'trendingUp',
			text: `A blue photon counts once toward the spectrum, when the whole one breaks. ${KILLS_PER_SPECTRUM_LEVEL} of them make a level, for ${percent(SPECTRUM_DROP_GROWTH - 1)} more Light from each half.`,
			title: 'Raise the blue spectrum',
		},
		{
			icon: 'star',
			text: `With the Spectroscope, these objects give Blue Light: ${list(skySources('blue').map(({ name }) => name))}. Together they make ${skyRate('blue')} per second before studies. The two supernova remnants, Tycho and the Crab, give only blue.`,
			title: 'Collect it from the sky',
		},
		{
			icon: 'decayEvent',
			text: `${readings('blue').length} elements cost Blue Light and give it back over ${lampDays} days, then keep paying. As blue has the biggest reading bill, it also ends with the strongest income of this kind.`,
			title: 'Identify elements',
		},
		{
			icon: 'upgrade',
			text: `${lanthanides('blue_light_gain').length} of the ${ELEMENTS.filter(({ family }) => family === 'lanthanide').length} lanthanides raise Blue Light by ${FAMILIES.lanthanide.step}% each, and ${boostNames('blue_light_gain')} by ${boostStep('blue_light_gain')} per level.`,
			title: 'Lanthanides and Neptune',
		},
		{
			icon: 'ionize',
			text: `Each one adds ${ionizeLight} of the base Light to both halves. In time it lifts the reactor's Blue Light too.`,
			title: 'Ionize again',
		},
	],
	facts: [
		{ icon: 'blueLight', label: 'Light per photon', value: `${blueLight}, one per half` },
		{ icon: 'shieldPlus', label: 'Health, halves included', value: compact(blueHp) },
		{ icon: 'playTime', label: 'On screen for', value: `${seconds(blue.lifetime)}, then ${seconds(BLUE_HALF.lifetime)}` },
		{ icon: 'radiation', label: 'From the reactor', value: `${compact(CHERENKOV_MIN * 3600)} per hour or more` },
		{ icon: 'trophy', label: 'Achievements at', value: tiers(BLUE_LIGHT) },
	],
	intro: [
		'Blue Light is the color of the reactor. It comes from blue photons in the Photon Realm, and it is the only Light the Radiation Realm makes, as the glow around a running core.',
		'Blue photons are a two-step target: the whole one stays still, then breaks into two halves that carry the Light. If you ignore the halves you get nothing.',
		`Its best use is just as special. ${coolant.name} raises the reactor output cap, which is what decides if you can Ionize again.`,
	],
	resets: `No prestige takes Blue Light, the blue spectrum or Prism upgrades. That matters most for ${coolant.name} and ${upgradeName('blue_enrichment')}: an Ionize resets the upgrades you bought in the reactor with Electrons, but these two stay. The reactor starts empty after an Ionize, so its Blue Light stops until you inject Electrons again.`,
	spend: [
		{
			icon: 'click',
			text: `The damage of ${upgradeName('blue_focus')} counts for the whole photon and for both halves, so it saves taps three times. ${upgradeName('blue_yield')} then raises what each half pays.`,
			title: 'Focused Blue, then Blue Yield',
		},
		{
			icon: 'photon',
			text: `Buy it as soon as you own the photon auto-clicker. It goes from ${percent(CHROMATIC_AUTO_DAMAGE)} of a tap to a full one in ${CHROMATIC_UPGRADES.prism_autofocus.maxLevel} levels, and makes the Prism work without you.`,
			title: 'Prism Autofocus',
		},
		{
			icon: 'radiation',
			text: `Both open at blue spectrum ${BOOST_SPECTRUM}. ${perLevel(coolant)}, for ${coolant.maxLevel} levels, and your next Ionize depends on that cap. ${upgradeName('blue_enrichment')} helps when you lack fuel to reach it.`,
			title: 'Blue Coolant, then Blue Enrichment',
		},
		{
			icon: 'whiteLight',
			text: `${spectrum.name} costs ${spectrum.baseCost} White Light at first, so only ${spectrum.baseCost * WHITE_RECIPE} of each color, and raises every Light you earn from photons.`,
			title: 'A share for White Light',
		},
		{
			icon: 'decayEvent',
			text: `Reading them all costs ${readingTotal('blue')} Blue Light, by far the biggest bill of the three, and the heavy reactor elements make most of it. Buy ${upgradeName('prism_tuning')} before the expensive ones.`,
			title: 'Elements with blue lines',
		},
		{
			icon: 'rocket',
			text: `${purchaseNames(BLUE_LIGHT, false)} power the starship, and ${PAID_PARTS.rtg.name} is the last part you build. ${ROD_TIERS[2].name} rods multiply the reactor cap by ${ROD_TIERS[2].cap}. With every cap upgrade bought, they allow ${compact(reactorCeiling(3))} CPM.`,
			title: `Ship parts and ${ROD_TIERS[2].name} rods`,
		},
	],
	tables: [
		{
			...upgradeTable(paidWith(BLUE_LIGHT)),
			note: `The price of ${coolant.name} grows slower than the other boosts, so you can keep buying it for a long time. ${SHARED_NOTE}`,
			title: 'Prism upgrades paid with Blue Light',
		},
		{ ...purchaseTable(BLUE_LIGHT), note: `${purchaseTotal(BLUE_LIGHT)} Blue Light in total.`, title: 'Big late purchases' },
		readingTable('blue'),
	],
	tips: [
		'Never start a blue photon in its last second. You need time for the two halves, and they are worth everything.',
		'The halves slow down as they fly. Wait a moment, then tap them.',
		`Buy ${coolant.name} each time your reactor is stuck under the ionization line with enough fuel.`,
		'Keep the reactor fuelled while you play in another realm. The Blue Light is a small extra on top of its production boost.',
		'Keep Blue Light for the elements the reactor forges. Move the Prism Tuning window to their lines first, it cuts most of the price.',
	],
};

const whiteUpgrades = paidWith(WHITE_LIGHT);
const radiance = CHROMATIC_UPGRADES.white_radiance;
const pulse = CHROMATIC_UPGRADES.white_pulse;
const wider = CHROMATIC_UPGRADES.white_prism;
const whiteTotal = sum(whiteUpgrades.map(allLevels));

const WHITE: CurrencyGuide = {
	chapters: ['prism', 'photon-realm'],
	earn: [
		{
			icon: 'whiteLight',
			text: `Open the Prism tab of the Photon Realm and press Recombine. ${WHITE_RECIPE} Red, ${WHITE_RECIPE} Green and ${WHITE_RECIPE} Blue Light become 1 White Light. There is no other way to get it.`,
			title: 'Recombine the three colors',
		},
		{
			icon: 'balance',
			text: 'The button uses as much as it can, and the color you have the least of sets the limit. Buy Yield in that color to get more White Light.',
			title: 'Raise your weakest color',
		},
		{
			icon: 'star',
			text: 'Light from the sky, from identified elements and from the reactor recombines like the rest, so White Light keeps coming on days when you break few photons.',
			title: 'Use your passive Light',
		},
		{
			icon: 'ionize',
			text: `Every Ionize adds ${ionizeLight} of the base Light to all three colors at once. Milestones add a bonus on top, from ${percent(ionizeMilestoneBonus(IONIZE_LIGHT_MILESTONES[0]))} at ${IONIZE_LIGHT_MILESTONES[0]} Ionizes to ${percent(ionizeMilestoneBonus(lastMilestone))} at ${lastMilestone}.`,
			title: 'Ionize again',
		},
	],
	facts: [
		{ icon: 'whiteLight', label: 'Recipe for 1', value: `${WHITE_RECIPE} of each color` },
		{ icon: 'upgrade', label: 'Upgrades to buy', value: String(whiteUpgrades.length) },
		{ icon: 'milestone', label: 'To max them all', value: `${compact(whiteTotal)} White Light` },
		{ icon: 'trophy', label: 'Achievements at', value: tiers(WHITE_LIGHT) },
	],
	intro: [
		'White Light is not found, you make it. The Prism mixes Red, Green and Blue Light in equal parts, and what comes out buys four upgrades that help every color, your auto-clicker and your atoms.',
		`The button shows up once you hold ${WHITE_RECIPE} of each color, so soon after your first Ionize. The mix cannot be undone, and the same colors also pay for elements, rods and the ship. Mix what you need for the next upgrade, not everything you own.`,
	],
	resets: 'Nothing takes White Light away: it stays through Protonize, Electronize and Ionize, and so do its upgrades. White Radiance even works from the first second of each new run, when your generators are gone.',
	spend: [
		{
			icon: 'whiteLight',
			text: `${spectrum.description(1)} per level on every photon you break, up to ${spectrum.maxLevel} levels. More of each color means more White Light, so it comes first.`,
			title: spectrum.name,
		},
		{
			icon: 'atom',
			text: `From ${radiance.description(1)} at level 1 to ${radiance.description(radiance.maxLevel)} at level ${radiance.maxLevel}.`,
			title: radiance.name,
		},
		{
			icon: 'photon',
			text: `One more colored photon on screen per level, from ${CHROMATIC_MAX_ON_SCREEN} to ${CHROMATIC_MAX_ON_SCREEN + wider.maxLevel}. It helps when they pile up faster than you break them.`,
			title: wider.name,
		},
		{
			icon: 'click',
			text: `One more photon auto-click every 5 seconds per level, on circles and colored photons. It starts at ${compact(pulse.baseCost)} White Light and costs far more than the three others together.`,
			title: pulse.name,
		},
	],
	tables: [
		{ ...upgradeTable(whiteUpgrades), title: 'Every White Light upgrade' },
		{
			columns: ['Photon', 'Total health', 'Light', 'Light per 10 damage', 'On screen for', 'Movement'],
			note: 'Values at spectrum 0. The three colors appear equally often. If you break everything, green comes in the slowest. If you run short of taps, red and blue do.',
			rows: (
				[
					['red', red.hp, red.drop, 'None'],
					['green', green.hp, green.drop, 'Fast, in curves'],
					['blue', blueHp, blueLight, 'None, then two flying halves'],
				] as const
			).map(([color, hp, light, movement]) => [
				{ currency: CHROMATIC[color].currency, text: CHROMATIC[color].name },
				compact(hp),
				light,
				compact((light / hp) * 10),
				seconds(CHROMATIC[color].lifetime),
				movement,
			]),
			title: 'Which color holds you back',
		},
		{
			...upgradeTable(SHARED_UPGRADES),
			note: 'Each price is paid in full in Red, in Green and in Blue Light. These are the purchases your White Light competes with. Prism Tuning shows up with the Periodic Table.',
			title: 'Upgrades paid with the three colors',
		},
	],
	tips: [
		`Buy ${spectrum.name} until its price passes what you make in a day, then switch to ${radiance.name}.`,
		'Stop recombining when an element or a ship part you can almost afford is waiting for one of the colors.',
		`The leftovers of your strongest color are useless for White Light. Spend them on its own boosts instead, they open at spectrum ${BOOST_SPECTRUM}.`,
		`${pulse.name} is worth more once ${upgradeName('prism_autofocus')} is maxed, because each auto-click then hits a colored photon like a real tap.`,
	],
};

const paidInstruments = COSMOS_INSTRUMENTS.filter(({ cost }) => cost > 0);
const studyGrowth = studyCost({ starlight: 1 }, 1) / studyCost({ starlight: 1 }, 0);
const firstStudySeconds = studyCost({ starlight: 1 }, 0);
const TENTH_STUDY_HOURS = Math.round(studyCost({ starlight: 1 }, 9) / 3600);
/** The price of a measured star grows with the square of its distance to the nearest home. */
const chartUnit = chartPrice('tau_ceti', ['sol']) / STARS_BY_ID.tau_ceti.distance ** 2;
const starlightParts = purchasesOf(STARLIGHT);
const colonyTotal = sum(COLONY_PIECES.map(({ price }) => price.amount));

const NEARBY_BODIES = NEARBY_STARS.filter(({ id }) => id !== 'sol').flatMap(star => generateSystem(star).bodies);

const range = (values: readonly number[]) => `${compact(Math.min(...values))} to ${compact(Math.max(...values))}`;

const starlightGuide: CurrencyGuide = {
	chapters: ['cosmos', 'periodic-table', 'interstellar'],
	earn: [
		{
			icon: 'telescope',
			text: `Each of the ${COSMOS_OBJECTS.length} objects gives Starlight every second, for good. The Sun and the Earth are yours from the start, and each new find gives more than the last.`,
			title: 'Discover objects',
		},
		{
			icon: 'upgrade',
			text: `Each level adds the object's base Starlight again and strengthens its boost. The first level costs ${firstStudySeconds} seconds of that base income, each next one ${studyGrowth} times more. One study at a time, ${STUDY_MS / 1000} seconds each.`,
			title: 'Study what you found',
		},
		{
			icon: 'ionize',
			text: `Each Ionize adds ${percent(IONIZE_STARLIGHT_STEP)} Starlight forever. It also pays a flash of ${IONIZE_FLASH_SECONDS / 60} minutes of income, multiplied by the square of how far your reactor went past the line: twice the line pays 4 times as much.`,
			title: 'Ionize again',
		},
		{
			icon: 'currencyBoost',
			text: `Each boost point on Starlight adds 10%, up to ${MAX_BOOST_POINTS} points for x${1 + MAX_BOOST_POINTS / 10}. They come from the levels of your generators.`,
			title: 'Place boost points on it',
		},
		{
			icon: 'star',
			text: `While you look at the sky, a new light flares up every ${minutes(GUEST_STAR_INTERVAL_MS[0])} to ${minutes(GUEST_STAR_INTERVAL_MS[1])} minutes and fades in seconds. Catching it pays ${GUEST_STAR_REWARD_SECONDS} seconds of income.`,
			title: 'Catch guest stars',
		},
		{
			icon: 'click',
			text: `With its panel open, each tap on an object pays ${SKY_CLICK_STARLIGHT_SECONDS} second of your whole income. At ${list(SKY_CLICK_TIERS.map(tier => tier.toLocaleString('en-US')))} taps, that object also radiates ${percent(SKY_CLICK_TIER_BOOST)} more for good. Moons and rings cannot be tapped.`,
			title: 'Tap the sky',
		},
		{
			icon: 'planet',
			text: `Every world you survey around another star joins your income, with ${range(NEARBY_BODIES.map(({ starlight }) => starlight))} Starlight per second each before bonuses. You can study them too, at ${bodyStudyCost({ starlight: 1 }, 0) / firstStudySeconds} times the price of a sky object with the same income.`,
			title: 'Survey other worlds',
		},
		{
			icon: 'offline',
			text: 'With the Offline Progress skill you earn 10% of your Starlight while the game is closed.',
			title: 'Come back later',
		},
	],
	facts: [
		{ icon: 'telescope', label: 'Objects that make it', value: String(COSMOS_OBJECTS.length) },
		{ icon: 'ionize', label: 'Per Ionize', value: `+${percent(IONIZE_STARLIGHT_STEP)}` },
		{ icon: 'currencyBoost', label: 'With all boost points', value: `x${1 + MAX_BOOST_POINTS / 10}` },
		{ icon: 'trophy', label: 'Achievements at', value: tiers(STARLIGHT) },
	],
	intro: [
		'Starlight is the income of the Cosmos. It starts with your first Ionize, grows every second from the objects in your sky, and never resets.',
		'It pays for almost everything above the Earth: seeing further, studying what you found, speeding up the Periodic Table, and later the ship and your colonies.',
	],
	resets: `Protonize, Electronize and Ionize leave your Starlight, your sky and your studies alone, and an Ionize pays you some. One thing moves: boost points placed on Starlight return to zero with every prestige, unless you own Lasting Currency Boosts from the Quark shop.`,
	spend: [
		{
			icon: 'upgrade',
			text: `A level 1 study pays itself back in ${firstStudySeconds} seconds, so take it on every new object before anything else. Each level also raises a boost for the rest of the game.`,
			title: 'The first study levels',
		},
		{
			icon: 'telescope',
			text: `The Aperture shows fainter objects, from ${compact(apertureCost(0))} Starlight and ${APERTURE_WIDEN_MS / 1000} seconds a level. At its limit, research the next of the ${paidInstruments.length} instruments. Aim for the Spectroscope, which opens the Periodic Table.`,
			title: 'Aperture, then the next instrument',
		},
		{
			icon: 'decayEvent',
			text: `A forge costs ${FORGE_COST_SECONDS / 60} minutes of your income without boost points. Forges 2 to ${MAX_FORGES} open at ${list(FORGE_MILESTONES.map(String))} identified elements. Buy each one as soon as it opens.`,
			title: 'Forges for the Periodic Table',
		},
		{
			icon: 'speed',
			text: `They make a source forge faster. The first level costs ${compact(siteStudyCost(0))}, each next one ${siteStudyCost(1) / siteStudyCost(0)} times more. Start with the source that holds you back.`,
			title: 'Source studies',
		},
		{
			icon: 'rocket',
			text: `Pay ${purchaseNames(STARLIGHT, false)} as soon as their elements are identified. They cost ${compact(sum(starlightParts.map(({ price }) => price.amount)))} together.`,
			title: 'Ship parts',
		},
		{
			icon: 'globe',
			text: `The four pieces of a colony cost ${compact(colonyTotal)} for each of the first three, x${colonyPiecePrice(3, 0).amount / COLONY_PIECES[0].price.amount} for the fourth, x${colonyPiecePrice(4, 0).amount / COLONY_PIECES[0].price.amount} for the fifth, and so on. To find new places, measure stars within ${CHART_RANGE} light-years of the Sun or a finished colony. One ten light-years away costs ${compact(chartUnit * 100)}, one twice as far 4 times as much.`,
			title: 'Colonies, then more stars',
		},
	],
	tables: [
		{
			columns: ['Instrument', 'Year', 'Price', 'Research'],
			note: 'They come one after the other, and each one waits for the Aperture to be at its limit.',
			rows: paidInstruments.map(({ cost, name, researchMs, year }) => [name, year, priceCell({ amount: cost, currency: STARLIGHT }), `${minutes(researchMs)} min`]),
			title: 'Instruments',
		},
		{
			columns: ['Object', 'Starlight per second', 'First study', 'Boost per level'],
			note: 'In the order you discover them, before Ionizes and boost points. The boost already counts once when you find the object.',
			rows: COSMOS_OBJECTS.map(object => [
				object.name,
				compact(object.starlight),
				priceCell({ amount: studyCost(object, 0), currency: STARLIGHT }),
				`+${percent(object.boost.amount)} ${object.boost.label}`,
			]),
			title: 'What each object gives',
		},
		{
			columns: ['Purchase', 'What it is', 'Price'],
			note: 'Ship parts are paid once. A colony asks for its four pieces each time, and you build them in this order.',
			rows: [
				...starlightParts.map(({ elements, name, price }): GuideCell[] => [name, `Starship part, after ${elements}`, priceCell(price)]),
				...COLONY_PIECES.map(({ name, price }): GuideCell[] => [name, 'Colony piece', priceCell(price)]),
			],
			title: 'Ship parts and colony pieces',
		},
	],
	tips: [
		'What a study gives back for its price depends only on its level. Take the low levels first, starting with the newest objects, which radiate the most.',
		`Stop a study when it takes too long to pay back. Without bonuses, level 5 needs about ${Math.round(studyCost({ starlight: 1 }, 4) / 60)} minutes and level 10 about ${TENTH_STUDY_HOURS} hours.`,
		'Before you Ionize, move your boost points to Starlight. They count for the flash.',
		'Keep the sky open while you do something else, and glance at it for guest stars.',
	],
};

const DECAY_ELEMENTS = ELEMENTS.filter(element => decayCost(element) > 0);
const decayElementsTotal = sum(DECAY_ELEMENTS.map(decayCost));
const pulseUnits = PAID_PARTS.pulse;
const skillsTotal = sum(SYSTEM_SKILLS.map(({ id }) => SKILL_UPGRADES[id].cost.amount));
const decayRate = (level: number) => DECAY_EVENTS_PER_SECOND * (1 + level);
const pulseDays = (level: number) => (pulseUnits.price.amount / decayRate(level) / DAY).toFixed(1);

const decayGuide: CurrencyGuide = {
	chapters: ['periodic-table', 'interstellar', 'skill-tree'],
	earn: [
		{
			icon: 'decayEvent',
			text: `The first source to pay them, at ${DECAY_EVENTS_PER_SECOND} per second. It opens when you have identified Uranium and Thorium, both made by merging neutron stars.`,
			title: SITES.decay.name,
		},
		{
			icon: 'collider',
			text: 'Pays the same rate on top. It opens once Fermium, the last element of the reactor, is identified.',
			title: SITES.accelerator.name,
		},
		{
			icon: 'starlight',
			text: `Each study level of one of these two sources adds ${DECAY_EVENTS_PER_SECOND} per second. The first costs ${compact(siteStudyCost(0))} Starlight, each next one ${siteStudyCost(1) / siteStudyCost(0)} times more.`,
			title: 'Study the sources',
		},
		{
			icon: 'speed',
			text: `A neutrino crosses the open Periodic Table every ${minutes(NEUTRINO_MIN_INTERVAL_MS)} to ${minutes(NEUTRINO_MAX_INTERVAL_MS)} minutes. Catching it pays ${minutes(NEUTRINO_SKIP_MS)} minutes of Decay Events at once.`,
			title: 'Catch neutrinos',
		},
		{
			icon: 'offline',
			text: 'With the Offline Progress skill, 10% of the rate keeps coming while the game is closed.',
			title: 'Come back later',
		},
	],
	facts: [
		{ icon: 'decayEvent', label: 'Per open source', value: `${DECAY_EVENTS_PER_SECOND} per second` },
		{ icon: 'radiation', label: 'Sources that pay', value: String(DECAY_SITES.length) },
		{ icon: 'upgrade', label: 'Per study level', value: `+${DECAY_EVENTS_PER_SECOND} per second` },
		{ icon: 'milestone', label: 'Elements that need them', value: String(DECAY_ELEMENTS.length) },
	],
	intro: [
		'Decay Events are what unstable elements leave behind. The Periodic Table collects them on its own, slowly, once you reach the radioactive end of it.',
		'They have three uses, all of them big steps: the fuel of the starship, the automation skills of your colonies, and the superheavy elements that no one has measured a spectrum for.',
	],
	resets: 'No prestige touches Decay Events, their sources or the study levels of those sources. The income runs the same before and after a Protonize, an Electronize or an Ionize.',
	spend: [
		{
			icon: 'rocket',
			text: `${pulseUnits.name}, one of the last two ship parts, cost ${priceText(pulseUnits.price)}. They need ${elementNames(pulseUnits.elements)}. The skills below need a colony, so your first Decay Events go here.`,
			title: 'The starship',
		},
		{
			icon: 'skillTreeMaster',
			text: `Colonies open ${SYSTEM_SKILLS.length} skills, from ${skillPrice(SYSTEM_SKILLS[0].id)} to ${skillPrice(SYSTEM_SKILLS.at(-1)!.id)}. All of them cost ${compact(skillsTotal)}.`,
			title: 'Automation skills',
		},
		{
			icon: 'decayEvent',
			text: `The ${DECAY_ELEMENTS.length} elements of the accelerator, from ${DECAY_ELEMENTS[0].name} to ${DECAY_ELEMENTS.at(-1)!.name}, are read with Decay Events instead of Light. The whole set costs ${compact(decayElementsTotal)}.`,
			title: 'Superheavy elements',
		},
	],
	tables: [
		{
			columns: ['Study level', 'Starlight for this level', 'Per second', 'Per day', `Days for ${pulseUnits.name}`],
			note: `For one source. Without any study it makes ${compact(decayRate(0) * DAY)} per day, and ${pulseUnits.name} take ${pulseDays(0)} days.`,
			rows: Array.from({ length: 10 }, (_, i) => [
				i + 1,
				priceCell({ amount: siteStudyCost(i), currency: STARLIGHT }),
				compact(decayRate(i + 1)),
				compact(decayRate(i + 1) * DAY),
				pulseDays(i + 1),
			]),
			title: 'How studies speed them up',
		},
		{
			columns: ['Skill', 'Systems', 'Price', 'What it does'],
			note: 'Systems are colonies you finished building. Each skill also needs the one above it.',
			rows: SYSTEM_SKILLS.map(({ id, systems }) => {
				const { cost, description, icon, name } = SKILL_UPGRADES[id];
				return [{ icon, text: name }, systems, priceCell(cost), description];
			}),
			title: 'Skills paid with Decay Events',
		},
		{
			columns: ['Element', 'Price', 'Beam', 'Target'],
			note: 'The accelerator fires the beam at the target, and both must be forged first.',
			rows: DECAY_ELEMENTS.map(element => [
				`${element.name} (${element.symbol})`,
				priceCell({ amount: decayCost(element), currency: DECAY_EVENTS }),
				...CHAINS.accelerator.seeds[element.z].needs.map(z => ELEMENTS[z - 1].name),
			]),
			title: 'Elements read with Decay Events',
		},
	],
	tips: [
		`Study ${SITES.decay.name} as soon as it opens. Its first levels cost little next to your Starlight income by then, and each one shortens the wait for the ship.`,
		'You do not need a forge on a source to collect its Decay Events. An open source pays even when it has nothing left to forge.',
		'Study the two sources evenly. A level adds the same amount on both, and the price only depends on the level.',
		'Uranium comes at the very end of the neutron star chain. Keep a forge there and read what it makes if you want Decay Events early.',
	],
};

const WORLD_LABELS: Record<WorldArchetype, string> = {
	desert: 'Desert world',
	gas: 'Gas giant',
	ice: 'Ice world',
	lava: 'Lava world',
	ocean: 'Ocean world',
	rocky: 'Rocky world',
};

const bodyLabel = ({ archetype, kind }: GeneratedBody) =>
	kind === 'planet' ? WORLD_LABELS[archetype]
	: kind === 'belt' ? 'Asteroid belt'
	: kind === 'moon' ? 'Moon'
	: kind === 'comet' ? 'Comet'
	: 'Asteroid';

const BODY_ROWS = [...Map.groupBy(NEARBY_BODIES, bodyLabel)]
	.map(([label, bodies]) => ({ bodies, label, most: Math.max(...bodies.map(({ colonists }) => colonists)) }))
	.sort((a, b) => b.most - a.most);

/** Everything a system can ever pay: its own colony and each of its bodies. */
const systemColonists = (star: string) => COLONY_COLONISTS + sum(generateSystem(STARS_BY_ID[star]).bodies.map(({ colonists }) => colonists));

const SHIELD_LIST = Object.values(SHIELDS);
const closeStars = NEARBY_STARS.filter(({ distance, id }) => id !== 'sol' && distance <= CHART_RANGE);
const closeDwarfs = closeStars.filter(({ kind }) => kind === SHIELDS.flare_2.kind).length;
const FIRST_SYSTEMS = STAR_CHART_TARGETS.filter(id => STARS_BY_ID[id].kind === 'sunlike');
const allSystems = NEARBY_STARS.filter(({ id }) => id !== 'sol').map(({ id }) => systemColonists(id));
const averageSystem = Math.round(sum(allSystems) / allSystems.length);
const colonistsBill = DRIVES.daedalus.price + sum(SHIELD_LIST.map(({ colonists }) => colonists));
const daedalusSpeed = Math.round(DRIVES.orion.msPerLy / DRIVES.daedalus.msPerLy);
const topRods = ROD_TIERS.at(-1)!.name;

const colonistsGuide: CurrencyGuide = {
	chapters: ['interstellar', 'reactor'],
	earn: [
		{
			icon: 'globe',
			text: 'Land near a new star and found a colony. The world it stands on pays its Colonists at once.',
			title: 'Found a colony',
		},
		{
			icon: 'colonists',
			text: `When the four pieces are ready, the colony is settled and pays ${COLONY_COLONISTS} Colonists. This is the biggest single payment you can get.`,
			title: 'Finish its four pieces',
		},
		{
			icon: 'radar',
			text: 'The orbital station scans for planets and the inner belt by itself. Fly to each one it locates and hold to survey it. Every world pays once.',
			title: 'Survey the planets',
		},
		{
			icon: 'moon',
			text: 'Once the Comms mast is ready and the first scan is fully surveyed, launch the deep scan. It finds moons, asteroids, the outer belt and comets, which all pay too.',
			title: 'Launch the deep scan',
		},
		{
			icon: 'skillTreeMaster',
			text: `System Autopilot (${skillPrice('colonySystemAutopilot')}) builds and surveys for you, and Ship Autopilot (${skillPrice('colonyShipAutopilot')}) goes on to the next measured star.`,
			title: 'Automate it',
		},
	],
	facts: [
		{ icon: 'colonists', label: 'Per finished colony', value: `+${COLONY_COLONISTS}` },
		{ icon: 'planet', label: 'Per surveyed body', value: range(NEARBY_BODIES.map(({ colonists }) => colonists)) },
		{ icon: 'star', label: 'Per system on average', value: String(averageSystem) },
		{ icon: 'rocket', label: 'To buy everything', value: colonistsBill.toLocaleString('en-US') },
	],
	intro: [
		'Colonists are the people of your colonies, and the currency of Interstellar. You get them by settling around other stars and by surveying what orbits there.',
		'There is no Colonist income per second. Every payment comes from something new: a colony, a planet, a moon, a comet. To get more, you have to go somewhere else.',
		'They open the way further. Shields let the ship survive harsher stars, and the Daedalus drive takes it twice as far.',
	],
	resets: 'Colonists, colonies, shields and drives never reset, whatever the prestige. Surveyed worlds stay surveyed too, so they never pay twice.',
	spend: [
		{
			icon: 'shieldCheck',
			text: `The cheapest purchase, at ${SHIELDS.flare_1.colonists} Colonists. It opens young active stars like Epsilon Eridani. As for every shield, first hold ${compact(SHIELDS.flare_1.cpm)} CPM in the reactor for ${SHIELD_HOLD_MS / 1000} seconds.`,
			title: `${SHIELDS.flare_1.name}`,
		},
		{
			icon: 'shieldCheck',
			text: `Opens red dwarfs, the most common stars around: ${closeDwarfs} of the ${closeStars.length} stars within ${CHART_RANGE} light-years of the Sun.`,
			title: `${SHIELDS.flare_2.name}`,
		},
		{
			icon: 'rocket',
			text: `Costs ${DRIVES.daedalus.price.toLocaleString('en-US')} Colonists and needs a surveyed gas giant, but no reactor test. The ship then reaches stars ${DRIVES.daedalus.reach} light-years away instead of ${DRIVES.orion.reach}, and flies ${daedalusSpeed} times faster. Take it first if your rods are not ready for the shields.`,
			title: 'The Daedalus drive',
		},
		{
			icon: 'shieldCheck',
			text: `${list(SHIELD_LIST.slice(2).map(({ name }) => name))}, in that order. Each one opens a new kind of star, so more systems and more Colonists for the next one.`,
			title: 'The other shields, cheapest first',
		},
	],
	tables: [
		{
			columns: ['Shield', 'Element', 'Opens', 'Price'],
			note: `The reactor test asks for the same output for every shield. Only ${topRods} rods allow it, with a cap of ${compact(reactorCeiling(ROD_TIERS.length))} CPM once everything is bought.`,
			rows: SHIELD_LIST.map(({ colonists, element, kind, name }) => [
				name,
				ELEMENTS[element - 1].name,
				STAR_KINDS[kind].label,
				{ currency: COLONISTS, text: colonists.toLocaleString('en-US') },
			]),
			title: 'Shields',
		},
		{
			columns: ['Body', 'Colonists', 'Starlight per second'],
			note: 'Colonists come once, when you survey the body. Starlight is per second and forever, before Ionizes and boost points, and counts a little less for each colony after the third.',
			rows: BODY_ROWS.map(({ bodies, label }) => [
				label,
				range(bodies.map(({ colonists }) => colonists)),
				range(bodies.map(({ starlight }) => starlight)),
			]),
			title: 'What a survey pays',
		},
		{
			columns: ['Star', 'Kind', 'Light-years', 'Bodies', 'Colonists', 'Shield needed'],
			note: `The ${CHARTS_NEEDED} stars you measure before the first flight. The total counts the finished colony and every body around the star.`,
			rows: STAR_CHART_TARGETS.map(id => {
				const { distance, kind, name } = STARS_BY_ID[id];
				return [
					name,
					STAR_KINDS[kind].label,
					distance.toFixed(1),
					generateSystem(STARS_BY_ID[id]).bodies.length,
					systemColonists(id),
					SHIELD_LIST.find(shield => shield.kind === kind)?.name ?? 'None',
				];
			}),
			title: 'The first stars',
		},
	],
	tips: [
		`Finish the systems you can reach first. ${list(FIRST_SYSTEMS.map(id => STARS_BY_ID[id].name))} pay ${sum(FIRST_SYSTEMS.map(systemColonists))} Colonists together, and ${SHIELDS.flare_1.name} costs ${SHIELDS.flare_1.colonists}.`,
		'Gas giants pay the most per survey and open the Daedalus drive. Go there first when the scan finds one.',
		'Do not leave before the deep scan. Small bodies pay little each, but there are many of them and they are minutes apart.',
		'Later colonies cost more Starlight, but they pay their Colonists in full. Keep settling when you save for the last shields.',
		'Flights and building continue while the game is closed. Start the long flight last, before you leave.',
	],
};

/** Pages of the currencies that appear after the first Ionize, by slug. */
export const LATE_CURRENCY_GUIDES: Record<string, CurrencyGuide> = {
	'blue-light': BLUE,
	colonists: colonistsGuide,
	'decay-events': decayGuide,
	'green-light': GREEN,
	'red-light': RED,
	starlight: starlightGuide,
	'white-light': WHITE,
};
