import { parseChangelog } from '#lib/changelog.js';

export const prerender = true;

export const load = async ({ fetch }) => ({
	meta: {
		description: 'Every Atom Clicker update: new realms, upgrades, redesigns and improvements, with the date each one was released.',
		title: 'Changelog',
	},
	/** The unreleased section has no date, players only read what they can play. */
	releases: parseChangelog(await (await fetch('/Changelog.md')).text()).flatMap(({ date, ...release }) => (date ? [{ ...release, date }] : [])),
});
