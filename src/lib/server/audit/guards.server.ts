/** Client clocks drift, a run start or save date this far ahead of the server is still taken as honest. */
export const CLOCK_TOLERANCE_MS = 10 * 60_000;
export const DATE_TOLERANCE_MS = 24 * 60 * 60_000;

export const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
export const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
export const isAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
export const isUnique = (ids: readonly unknown[]) => new Set(ids).size === ids.length;

/** Sum of `price(level)` for the levels 0 to `count - 1`, stopped once it passes `budget` so a tampered level can't spin the loop: prices grow geometrically. */
export function priced(price: (level: number) => number, count: number, budget: number): number {
	let sum = 0;
	for (let level = 0; level < count && sum <= budget; level++) sum += price(level);
	return sum;
}
