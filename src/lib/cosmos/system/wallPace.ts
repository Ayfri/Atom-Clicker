/**
 * Scene seconds that passed since the last `step`: the wall-clock time at the scene's pace, however long the render loop was stopped in
 * between (a hidden tab, the star map). The bodies orbit on this clock and trips run on the wall clock, so a paused loop catches the
 * orbits up instead of drifting from the trips, whose route then never depends on the frames that were drawn.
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
