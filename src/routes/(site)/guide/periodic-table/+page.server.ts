import { CHROMATIC_UPGRADES } from '#data/chromatic.js';
import { COSMOS_INSTRUMENTS, COSMOS_OBJECTS_BY_ID } from '#data/cosmos.js';
import { CurrenciesTypes } from '#data/currencies.js';
import {
	decayCost,
	ELEMENT_COUNT,
	ELEMENT_GENERATOR_PERCENT,
	ELEMENTS,
	elementBySymbol,
	elementStat,
	FAMILIES,
	type Family,
	FAMILY_IDS,
	GENERATOR_ELEMENTS,
	LAMP_PAYBACK_SECONDS,
	lightCost,
	SET_BONUS,
	STAT_LABELS,
	TUNING,
} from '#data/elements.js';
import { GENERATOR_TYPES, GENERATORS } from '#data/generators.js';
import { GENERATOR_ICON_NAMES, type IconName } from '#data/iconNames.js';
import { NEUTRINO_FLIGHT_MS, NEUTRINO_MAX_INTERVAL_MS, NEUTRINO_MIN_INTERVAL_MS, NEUTRINO_SKIP_MS } from '#data/neutrinos.js';
import { CHAINS, DECAY_EVENTS_PER_SECOND, FORGE_COST_SECONDS, FORGE_MILESTONES, MAX_FORGES, MAX_UNREAD, SITES, type SiteId, siteStudyCost } from '#data/sites.js';
import { compact, priceCell } from '#lib/server/guide.server.js';
import type { GuideCell } from '#lib/types/guide.js';

const LIST = new Intl.ListFormat('en-GB');

/** In the order the sources usually open, `SITE_IDS` is alphabetical. */
const SITE_ORDER: SiteId[] = ['bigbang', 'whitedwarf', 'lowmass', 'massive', 'cosmic', 'neutron', 'reactor', 'decay', 'accelerator'];

const SITE_ICONS: Record<SiteId, IconName> = {
	accelerator: 'collider',
	bigbang: 'atom',
	cosmic: 'radar',
	decay: 'decayEvent',
	lowmass: 'star',
	massive: 'starlight',
	neutron: 'neutronStar',
	reactor: 'radiation',
	whitedwarf: 'moon',
};

const FAMILY_BOOSTS: Record<Family, { boost: string; icon: IconName }> = {
	actinide: { boost: 'Stability Field capacity', icon: 'stabilityField' },
	alkali: { boost: 'click power', icon: 'click' },
	alkaline: { boost: 'generator output', icon: 'generator' },
	halogen: { boost: 'power-up strength', icon: 'higgsBoson' },
	lanthanide: { boost: 'Light, in the color of its strongest line', icon: 'whiteLight' },
	metalloid: { boost: 'Electrons', icon: 'electron' },
	noble: { boost: 'excited photon chance', icon: 'excitedPhoton' },
	nonmetal: { boost: 'XP', icon: 'level' },
	post: { boost: 'Protons', icon: 'proton' },
	transition: { boost: 'production', icon: 'atom' },
};

/** Elements whose identification opens something big, with what it opens. */
const KEYS: [symbol: string, opens: string][] = [
	['Al', 'The shipyard, with Titanium'],
	['Ti', 'The shipyard, with Aluminium'],
	['Pb', 'Better control rods and the first shield'],
	['Eu', 'The best control rods'],
	['Th', 'The Radioactive decay source, with Uranium'],
	['U', 'The Reactor source, and Radioactive decay with Thorium'],
	['Po', 'The last part of the starship'],
	['Fm', 'The Accelerator source'],
];

const nameOf = (z: number) => ELEMENTS[z - 1].name;

const gateOf = (id: SiteId): string => {
	const { gate, object } = SITES[id];
	if (gate === 'Given') return 'Open from the start';
	if (!object) return gate;
	const { era } = COSMOS_OBJECTS_BY_ID[object];
	return `${gate} (${COSMOS_INSTRUMENTS.find(instrument => instrument.era === era)!.name})`;
};

/** Every accelerator element has its own beam and target, too many to list. */
const waitsOf = (id: SiteId): string =>
	id === 'accelerator'
		? 'Two elements for each one'
		: Object.entries(CHAINS[id].seeds)
				.map(([z, { needs, object }]) => `${object ? COSMOS_OBJECTS_BY_ID[object].name : LIST.format(needs.map(nameOf))} for ${nameOf(Number(z))}`)
				.join(', ');

const membersOf = (family: Family) => ELEMENTS.filter(element => element.family === family);

/** The lanthanides split between three stats, each one gets its own total. */
const complete = (family: Family): string => {
	const totals = [...Map.groupBy(membersOf(family), elementStat)].map(([stat, { length }]) => ({
		color: STAT_LABELS[stat]?.split(' ')[0],
		total: `x${compact((1 + (FAMILIES[family].step * length) / 100) * SET_BONUS)}`,
	}));
	return totals.length === 1 ? totals[0].total : totals.map(({ color, total }) => `${total} ${color}`).join(', ');
};

const unmeasured = ELEMENTS.filter(({ lines }) => !lines.length);

export const load = () => ({
	decayElements: unmeasured.length,
	decayFirst: { cost: compact(decayCost(unmeasured[0])), name: unmeasured[0].name },
	decayLast: { cost: compact(decayCost(unmeasured.at(-1)!)), name: unmeasured.at(-1)!.name },
	decayRate: DECAY_EVENTS_PER_SECOND,
	elements: ELEMENT_COUNT,
	families: FAMILY_IDS.map((family): GuideCell[] => {
		const { boost, icon } = FAMILY_BOOSTS[family];
		return [{ icon, text: FAMILIES[family].name }, membersOf(family).length, `+${FAMILIES[family].step}% ${boost}`, complete(family)];
	}),
	forgeCostMinutes: FORGE_COST_SECONDS / 60,
	forgeMilestones: LIST.format(FORGE_MILESTONES.map(String)),
	forges: MAX_FORGES,
	generatorPercent: ELEMENT_GENERATOR_PERCENT,
	generators: GENERATOR_TYPES.flatMap((type): GuideCell[][] => {
		const elements = GENERATOR_ELEMENTS[type];
		return elements ? [[{ icon: GENERATOR_ICON_NAMES[type], text: GENERATORS[type].name }, elements.map(nameOf).join(', ')]] : [];
	}),
	keys: KEYS.map(([symbol, opens]): GuideCell[] => {
		const element = elementBySymbol(symbol);
		const { blue, green, red } = lightCost(element);
		return [
			element.name,
			priceCell({ amount: red, currency: CurrenciesTypes.RED_LIGHT }),
			priceCell({ amount: green, currency: CurrenciesTypes.GREEN_LIGHT }),
			priceCell({ amount: blue, currency: CurrenciesTypes.BLUE_LIGHT }),
			opens,
		];
	}),
	lampDays: LAMP_PAYBACK_SECONDS / 86_400,
	maxUnread: MAX_UNREAD,
	neutrino: {
		crossing: NEUTRINO_FLIGHT_MS / 1000,
		every: `${NEUTRINO_MIN_INTERVAL_MS / 60_000} to ${NEUTRINO_MAX_INTERVAL_MS / 60_000}`,
		skip: NEUTRINO_SKIP_MS / 60_000,
	},
	setBonus: Math.round((SET_BONUS - 1) * 100),
	sources: SITE_ORDER.map((id): GuideCell[] => [{ icon: SITE_ICONS[id], text: SITES[id].name }, gateOf(id), CHAINS[id].steps.length, waitsOf(id)]),
	studyCost: compact(siteStudyCost(0)),
	studyGrowth: siteStudyCost(1) / siteStudyCost(0),
	tuning: { inside: 1 / TUNING.factorIn, outside: TUNING.factorOut, price: compact(CHROMATIC_UPGRADES.prism_tuning.baseCost), width: TUNING.width },
});
