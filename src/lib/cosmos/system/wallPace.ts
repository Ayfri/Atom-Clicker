/**
 * Scene seconds since the last `step`: the wall-clock time at the scene's pace, however long the render loop was stopped (a hidden tab,
 * the star map). Trips run on the wall clock, so a paused loop must catch the orbits up instead of drifting from them.
 */
export class WallPace {
	#at: number;

	constructor(now: number) {
		this.#at = now;
	}

	step(now: number, rate: number) {
		const seconds = ((now - this.#at) / 1000) * rate;
		this.#at = now;
		return seconds;
	}
}
