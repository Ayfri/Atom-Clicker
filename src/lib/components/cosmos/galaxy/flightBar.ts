import { flightLeft, flightProgress } from '#data/starship.js';
import type { GalaxyFlight } from '#lib/types/game.js';
import type { Attachment } from 'svelte/attachments';

/** Fills the progress bar with one linear compositor animation to the arrival instead of 1 s steps. Flight times are wall clock. */
export const flightBar =
	(flight: GalaxyFlight): Attachment<HTMLElement> =>
	node => {
		const now = Date.now();
		const animation = node.animate([{ transform: `scaleX(${flightProgress(flight, now)})` }, { transform: 'scaleX(1)' }], {
			duration: flightLeft(flight, now),
			fill: 'forwards',
		});
		return () => animation.cancel();
	};
