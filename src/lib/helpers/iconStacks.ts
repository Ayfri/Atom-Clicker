import type { IconName } from '#data/iconNames.js';
import { formatNumber } from '#lib/utils.js';

/** Beyond this many copies a stack stops reading as "several" and just looks noisy, so the count moves into the label. */
export const MAX_STACK_COUNT = 3;

export interface IconStackSpec {
	/** Tint applied to every copy (and the label). Defaults to the icon's own color when omitted. */
	color?: string;
	/** How many copies to draw, clamped to `MAX_STACK_COUNT`. */
	count?: number;
	icon: IconName;
	/** Short text badge drawn under the stack, for amounts too large to draw. */
	label?: string;
}

/** Tier N draws N copies of the icon up to 3, past that the 3-copy stack gets a label instead of an unreadable pile. */
export function tierIconStack(icon: IconName, tierIndex: number, tierValue?: number, color?: string): IconStackSpec {
	const count = Math.min(tierIndex + 1, MAX_STACK_COUNT);
	if (tierIndex < MAX_STACK_COUNT || tierValue === undefined) return { color, count, icon };
	return {
		color,
		count,
		icon,
		get label() {
			return formatNumber(tierValue, 0);
		},
	};
}
