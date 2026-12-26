import type { NumberNotation } from '#lib/types/game.js';

export const SUFFIXES = [
	'',
	'K',
	'M',
	'B',
	'T',
	'Qa',
	'Qi',
	'Sx',
	'Sp',
	'Oc',
	'No',
	'Dc',
	'UDc',
	'DDc',
	'TDc',
	'QaDc',
	'QiDc',
	'SxDc',
	'SpDc',
	'OcDc',
	'NoDc',
	'Vg',
	'UVg',
	'DVg',
	'TVg',
	'QaVg',
	'QiVg',
	'SxVg',
	'SpVg',
	'OcVg',
	'NoVg',
	'Tg',
	'UTg',
	'DTg',
	'TTg',
	'QaTg',
	'QiTg',
	'SxTg',
	'SpTg',
	'OcTg',
	'NoTg',
	'Qag',
	'UQag',
	'DQag',
	'TQag',
	'QaQag',
	'QiQag',
	'SxQag',
	'SpQag',
	'OcQag',
	'NoQag',
	'Qig',
	'UQig',
	'DQig',
	'TQig',
	'QaQig',
	'QiQig',
	'SxQig',
	'SpQig',
	'OcQig',
	'NoQig',
	'Sxg',
	'USxg',
	'DSxg',
	'TSxg',
	'QaSxg',
	'QiSxg',
	'SxSxg',
	'SpSxg',
	'OcSxg',
	'NoSxg',
	'Spg',
	'USpg',
	'DSpg',
	'TSpg',
	'QaSpg',
	'QiSpg',
	'SxSpg',
	'SpSpg',
	'OcSpg',
	'NoSpg',
	'Ocg',
	'UOcg',
	'DOcg',
	'TOcg',
	'QaOcg',
	'QiOcg',
	'SxOcg',
	'SpOcg',
	'OcOcg',
	'NoOcg',
	'Nog',
	'UNog',
	'DNog',
	'TNog',
	'QaNog',
	'QiNog',
	'SxNog',
	'SpNog',
	'OcNog',
	'NoNog',
	'Dg',
	'UDg',
	'DDg',
	'TDg',
	'QaDg',
	'QiDg',
	'SxDg',
	'SpDg',
	'OcDg',
	'NoDg',
];

const EPSILON = 0.0001;

/** GameManager points `read` at its reactive settings, so every formatted value in a template rerenders when the player switches notation. */
export const numberNotation: { read: () => NumberNotation } = { read: () => 'suffix' };

/**
 * @example formatNumber(1.5e15) // '1.50Qa', or '1.50e15' with the scientific notation
 */
export function formatNumber(num: number, precision = 2, notation = numberNotation.read()): string {
	if (!Number.isFinite(num)) {
		return '∞';
	}

	const absNum = Math.abs(num);
	/** Rounding to `precision` can reach the next suffix, 999_999 would print 1000.00K. */
	const limit = 1000 - 0.5 / 10 ** precision;

	if (absNum < limit) {
		const rounded = Math.round(num);
		return Math.abs(num - rounded) < EPSILON ? `${rounded}` : num.toFixed(precision);
	}

	if (notation === 'scientific') return num.toExponential(precision).replace('+', '');

	let index = Math.min(Math.floor(Math.log10(absNum) / 3), SUFFIXES.length - 1);
	if (index < SUFFIXES.length - 1 && absNum / 1000 ** index >= limit) index++;

	return `${(num / 1000 ** index).toFixed(precision)}${SUFFIXES[index]}`;
}

export function formatNumberFull(num: number): string {
	if (!Number.isFinite(num)) {
		return '∞';
	}

	return num.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

/** Built on first use: constructing it loads ICU duration data, which costs ~0.5s in Bun on every import of this module. */
let simTimeFormat: Intl.DurationFormat | undefined;

export function formatSimTimePrecise(ms: number): string {
	const h = Math.floor(ms / 3600000);
	const m = Math.floor((ms % 3600000) / 60000);
	const s = Math.floor((ms % 60000) / 1000);
	const msRem = Math.floor(ms % 1000);
	simTimeFormat ??= new Intl.DurationFormat('en', { style: 'narrow' });
	return simTimeFormat.format({ hours: h, milliseconds: msRem, minutes: m, seconds: s });
}

export function formatDuration(ms: number): string {
	const seconds = Math.floor(ms / 1000);
	const minutes = Math.floor(seconds / 60);
	const hours = Math.floor(minutes / 60);
	const days = Math.floor(hours / 24);

	if (days > 0) {
		return `${days}d ${hours % 24}h ${minutes % 60}m`;
	}
	if (hours > 0) {
		return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
	}
	if (minutes > 0) {
		return `${minutes}m ${seconds % 60}s`;
	}
	return `${seconds}s`;
}

export function shortNumberText(num: number): string {
	const names = ['double', 'triple', 'quadruple', 'quintuple', 'sextuple', 'septuple', 'octuple', 'nonuple', 'decuple'];
	return names[num - 2] || `${num}x`;
}

export function capitalize(str: string): string {
	return str.charAt(0).toUpperCase() + str.slice(1);
}

/** `Map.groupBy` needs Safari 17.4 or Chrome 117, the game runs from Safari 16.4 and Chrome 111 (what Tailwind asks for). */
export function groupBy<K, T>(items: Iterable<T>, keyOf: (item: T) => K): Map<K, T[]> {
	const groups = new Map<K, T[]>();
	for (const item of items) {
		const key = keyOf(item);
		const group = groups.get(key);
		if (group) group.push(item);
		else groups.set(key, [item]);
	}
	return groups;
}

export function randomBetween(min: number, max: number): number {
	return Math.random() * (max - min) + min;
}

export function randomValue<T>(array: T[]): T {
	return array[Math.floor(Math.random() * array.length)];
}
