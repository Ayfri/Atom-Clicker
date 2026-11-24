/** Scene time zero: recent, so the seconds since it stay small enough for the orbits' angles to keep their precision. */
const SCENE_EPOCH = Date.UTC(2026, 0, 1);

/**
 * The scene clock at wall time `now` (ms) for a scene that ran at `rate` scene seconds per real one: a build starts there, so a reload
 * 10 minutes later finds every body 10 minutes further along its orbit instead of back at its starting place.
 */
export const sceneTime = (now: number, rate: number) => ((now - SCENE_EPOCH) / 1000) * rate;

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
