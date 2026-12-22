/** Scene seconds since the last `step`, from the wall clock, so orbits catch up after a stopped loop (trips run on the wall clock). */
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
