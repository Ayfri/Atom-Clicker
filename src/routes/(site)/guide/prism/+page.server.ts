import {
	BLUE_HALF,
	BOOST_SPECTRUM,
	CHROMATIC,
	CHROMATIC_AUTO_DAMAGE,
	CHROMATIC_BASE_SPAWN_INTERVAL,
	CHROMATIC_MAX_ON_SCREEN,
	CHROMATIC_UPGRADES,
	ChromaticColors,
	type ChromaticUpgrade,
	getChromaticUpgradeCost,
	IONIZE_LIGHT_MILESTONES,
	ionizeLightMultiplier,
	KILLS_PER_SPECTRUM_LEVEL,
	SPECTRUM_DROP_GROWTH,
	SPECTRUM_HP_GROWTH,
	SPECTRUM_MAX,
	WHITE_RECIPE,
} from '#data/chromatic.js';
import { CurrenciesTypes } from '#data/currencies.js';
import { LAMP_PAYBACK_SECONDS } from '#data/elements.js';
import { compact, priceCell } from '#lib/server/guide.server.js';
import type { GuideCell } from '#lib/types/guide.js';

/** The order of the game's texts, the data lists them by name. */
const COLORS = [ChromaticColors.RED, ChromaticColors.GREEN, ChromaticColors.BLUE];

const percent = (growth: number) => Math.round((growth - 1) * 100);

const allLevels = (upgrade: ChromaticUpgrade): number =>
	Array.from({ length: upgrade.maxLevel }, (_, level) => getChromaticUpgradeCost(upgrade, level)).reduce((sum, cost) => sum + cost, 0);

const all = Object.values(CHROMATIC_UPGRADES);

const upgrades = [...COLORS, 'prism', 'white'].flatMap(prefix => all.filter(({ id }) => id.startsWith(`${prefix}_`)));

const row = (upgrade: ChromaticUpgrade): GuideCell[] => {
	const [currency] = upgrade.currencies;
	return [
		upgrade.name,
		priceCell({ amount: upgrade.baseCost, currency }),
		priceCell({ amount: allLevels(upgrade), currency }),
		upgrade.maxLevel,
		upgrade.description(upgrade.maxLevel),
	];
};

const isWhite = ({ currencies }: ChromaticUpgrade) => currencies[0] === CurrenciesTypes.WHITE_LIGHT;

const single = upgrades.filter(upgrade => upgrade.currencies.length === 1 && !isWhite(upgrade));

export const load = () => ({
	autoDamage: CHROMATIC_AUTO_DAMAGE * 100,
	boostSpectrum: BOOST_SPECTRUM,
	breaksPerLevel: KILLS_PER_SPECTRUM_LEVEL,
	colors: COLORS.map((color): GuideCell[] => {
		const { currency, drop, hp, lifetime, name } = CHROMATIC[color];
		/** A Blue pays through its two halves. */
		const light = color === ChromaticColors.BLUE ? 2 * BLUE_HALF.drop : drop;
		return [name, hp, `${lifetime / 1000} s`, priceCell({ amount: light, currency })];
	}),
	hpGrowth: percent(SPECTRUM_HP_GROWTH),
	ionizes: [1, ...IONIZE_LIGHT_MILESTONES].map((count): GuideCell[] => [count, `x${compact(ionizeLightMultiplier(count))}`]),
	lampDays: LAMP_PAYBACK_SECONDS / 86_400,
	lightGrowth: percent(SPECTRUM_DROP_GROWTH),
	maxOnScreen: CHROMATIC_MAX_ON_SCREEN,
	maxSpectrum: SPECTRUM_MAX,
	mixed: upgrades
		.filter(({ currencies }) => currencies.length > 1)
		.map((upgrade): GuideCell[] => [upgrade.name, compact(upgrade.baseCost), compact(allLevels(upgrade)), upgrade.maxLevel, upgrade.description(upgrade.maxLevel)]),
	/** The boosts for the other realms come last, they open later. */
	single: [...single.filter(({ unlock }) => !unlock), ...single.filter(({ unlock }) => unlock)].map(row),
	spawnSeconds: CHROMATIC_BASE_SPAWN_INTERVAL / 1000,
	spectrum: Array.from({ length: SPECTRUM_MAX / 10 + 1 }, (_, i) => i * 10).map((level): GuideCell[] => [
		level,
		level * KILLS_PER_SPECTRUM_LEVEL,
		...COLORS.map(color => compact(Math.round(CHROMATIC[color].hp * SPECTRUM_HP_GROWTH ** level))),
		`x${compact(SPECTRUM_DROP_GROWTH ** level)}`,
	]),
	white: upgrades.filter(isWhite).map(row),
	whiteRecipe: WHITE_RECIPE,
});
