import { CURRENCIES } from '#data/currencies.js';

function escapeHtml(text: string): string {
	return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Multi-word names also match with a lowercase tail ("Decay events") and in the other number ("Higgs Bosons"), one-word names only exactly.
 * Quarks live outside CURRENCIES and use the `quark-wordmark` of `QuarkLabel`.
 */
const spellings = new Map<string, string>([
	...Object.values(CURRENCIES).flatMap(({ color, name }) => {
		const attributes = `style="color: ${color}"`;
		if (!name.includes(' ')) return [[name, attributes] as const];
		const numbers = [name, name.endsWith('s') ? name.slice(0, -1) : `${name}s`];
		return numbers.flatMap(spelling => [spelling, spelling.replace(/ (.+)$/, tail => tail.toLowerCase())]).map(spelling => [spelling, attributes] as const);
	}),
	['Quarks', 'class="quark-wordmark"'],
]);

function escapeRegExp(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Longest spellings first so "Excited Photons" matches before the shorter "Photons". */
const highlightPattern = new RegExp(
	`\\b(${[...spellings.keys()]
		.sort((a, b) => b.length - a.length)
		.map(escapeRegExp)
		.join('|')})\\b`,
	'g',
);

/** Wraps currency names in a colored `<strong>` so plain-string tutorial copy calls them out the way `CurrencyLabel` does inline. */
export function highlightCurrencies(text: string): string {
	return escapeHtml(text).replace(highlightPattern, name => `<strong ${spellings.get(name)}>${name}</strong>`);
}
