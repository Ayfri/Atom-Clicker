import { flightLeft, flightProgress } from '#data/starship.js';
import type { GalaxyFlight } from '#lib/types/game.js';
import type { Attachment } from 'svelte/attachments';

/**
 * Fills a flight's progress bar with one linear compositor animation up to the arrival, so it glides instead of stepping on the 1 s
 * tick (a 45 s hop moves a wide bar by tens of pixels per tick). Flight times are wall clock, the same clock the animation runs on.
 */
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
