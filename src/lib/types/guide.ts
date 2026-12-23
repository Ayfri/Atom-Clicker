import type { CurrencyName } from '#data/currencies.js';
import type { IconName } from '#data/iconNames.js';

/** `currency` draws its icon after the text, as prices look in the game, `icon` goes before it. */
export interface GuideRichCell {
	currency?: CurrencyName;
	icon?: IconName;
	text: string;
}

export type GuideCell = GuideRichCell | number | string;

export interface GuideFact {
	icon: IconName;
	label: string;
	value: string;
}

export interface GuideTable {
	columns: string[];
	rows: GuideCell[][];
}

/** One way to earn or spend a currency. */
export interface GuideWay {
	icon: IconName;
	text: string;
	title: string;
}

/** Everything `/guide/currencies/[slug]` shows, plain text only: the page adds the icons and links. */
export interface CurrencyGuide {
	/** Slugs of the chapters that go further. */
	chapters: string[];
	earn: GuideWay[];
	facts: GuideFact[];
	intro: string[];
	/** Whether each reset takes it, in the words of a player. */
	resets: string;
	spend: GuideWay[];
	/** Prices, gains or upgrades worth a table, with the title of its section. */
	tables: (GuideTable & { note?: string; title: string })[];
	tips: string[];
}
