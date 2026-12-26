import { CURRENCIES, CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
import { CURRENCY_ICON_NAMES, type IconName } from '#data/iconNames.js';
import { QUARK_CHARGE_COLORS } from '#data/quarks.js';

export interface GuideCurrency {
	color: string;
	/** Search result text, also shown on the currency's card. */
	description: string;
	icon: IconName;
	late?: boolean;
	name: CurrencyName | 'Quarks';
	slug: string;
}

const currency = (name: CurrencyName, description: string, late = false): GuideCurrency => ({
	color: CURRENCIES[name].color,
	description,
	icon: CURRENCY_ICON_NAMES[name],
	late,
	name,
	slug: name.toLowerCase().replaceAll(' ', '-'),
});

/** In the order a player meets them. */
export const GUIDE_CURRENCIES: readonly GuideCurrency[] = [
	currency(CurrenciesTypes.ATOMS, 'How to earn more Atoms, what multiplies them and what to spend them on.'),
	currency(CurrenciesTypes.HIGGS_BOSON, 'How often the Higgs Boson appears, the boosts it gives and what to spend it on.'),
	currency(CurrenciesTypes.PROTONS, 'How many Protons a Protonize gives, how to get more and the best things to buy with them.'),
	currency(CurrenciesTypes.PHOTONS, 'How to collect Photons faster in the Photon Realm and which upgrades to buy first.'),
	currency(CurrenciesTypes.EXCITED_PHOTONS, 'How to find more Excited Photons and what their upgrades do.'),
	currency(CurrenciesTypes.ELECTRONS, 'How many Electrons an Electronize gives, what raises the gain and what to buy with them.'),
	{
		color: QUARK_CHARGE_COLORS.blue,
		description: 'Every way to earn Quarks, the account currency, and what the Quark shop sells.',
		icon: 'quark',
		name: 'Quarks',
		slug: 'quarks',
	},
	currency(CurrenciesTypes.RED_LIGHT, 'How to earn Red Light from red photons and what to spend it on.', true),
	currency(CurrenciesTypes.GREEN_LIGHT, 'How to earn Green Light from green photons and what to spend it on.', true),
	currency(CurrenciesTypes.BLUE_LIGHT, 'How to earn Blue Light from blue photons and the reactor, and what to spend it on.', true),
	currency(CurrenciesTypes.WHITE_LIGHT, 'How to make White Light and the best upgrades to buy with it.', true),
	currency(CurrenciesTypes.STARLIGHT, 'How to raise your Starlight income in the Cosmos and what to spend it on.', true),
	currency(CurrenciesTypes.DECAY_EVENTS, 'Where Decay Events come from and everything that asks for them.', true),
	currency(CurrenciesTypes.COLONISTS, 'How to gain Colonists from colonies and surveys, and what they pay for.', true),
];

export interface GuideChapter {
	/** Search result text, also shown on the chapter's card. */
	description: string;
	icon: IconName;
	/** File of `static/guide/`. */
	image?: string;
	/** Kept folded on the index: the game shows none of it before the first Ionize. */
	late?: boolean;
	slug: string;
	title: string;
}

/** In the order a player meets the systems, which is also the order of the previous and next links. */
export const GUIDE_CHAPTERS: readonly GuideChapter[] = [
	{
		description: 'Your first hour: clicking, the nine generators, upgrades and the Higgs Boson power-ups.',
		icon: 'atom',
		image: 'atom-realm',
		slug: 'getting-started',
		title: 'Getting started',
	},
	{
		description: 'Every early skill with its price, and the order to buy them in: levels, automation, offline progress and the Stability Field.',
		icon: 'skillTreeMaster',
		image: 'skill-tree',
		slug: 'skill-tree',
		title: 'Skill Tree and automation',
	},
	{
		description: 'When to Protonize, how the Proton gain works, what you keep, and how to spend your Protons and boost points.',
		icon: 'proton',
		image: 'protonize',
		slug: 'protonize',
		title: 'When to Protonize',
	},
	{
		description: 'How to unlock the Photon Realm, collect photons faster and use Excited Photons.',
		icon: 'photon',
		image: 'photon-realm',
		slug: 'photon-realm',
		title: 'The Photon Realm',
	},
	{
		description: 'When to Electronize, how many Electrons you get, and which automations and upgrades to buy with them.',
		icon: 'electron',
		image: 'electronize',
		slug: 'electronize',
		title: 'When to Electronize',
	},
	{
		description: 'How the reactor works, why your output is stuck at a cap, and how to hold the line for your first Ionize.',
		icon: 'radiation',
		image: 'reactor',
		slug: 'reactor',
		title: 'The reactor and Ionize',
	},
	{
		description: 'Red, Green and Blue photons, spectrum levels, White Light and the best uses for each color.',
		icon: 'whiteLight',
		image: 'prism',
		late: true,
		slug: 'prism',
		title: 'The Prism and Light',
	},
	{
		description: 'Observe the sky, widen the Aperture, research instruments and grow your Starlight.',
		icon: 'telescope',
		image: 'cosmos',
		late: true,
		slug: 'cosmos',
		title: 'The Cosmos',
	},
	{
		description: 'Forge and identify the 118 elements: sources, forges, reading costs and what each element gives.',
		icon: 'decayEvent',
		image: 'periodic-table',
		late: true,
		slug: 'periodic-table',
		title: 'The Periodic Table',
	},
	{
		description: 'Build the starship, pick a first destination, found colonies, survey worlds and buy shields.',
		icon: 'rocket',
		image: 'starship',
		late: true,
		slug: 'interstellar',
		title: 'Interstellar',
	},
	{
		description: 'Cloud saves, playing on several devices, offline progress, Quarks, daily quests and how the leaderboard checks scores.',
		icon: 'offline',
		slug: 'saves-and-account',
		title: 'Saves, account and Quarks',
	},
];
