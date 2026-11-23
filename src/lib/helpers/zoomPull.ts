/**
 * A zoom asked past the limit of a view, as the natural log of the distance factor, that adds up until a threshold calls for the next view.
 * A pull stopped for `resetMs` starts over, so one notch too many never leaves the view.
 */
export class ZoomPull {
	#amount = 0;
	#at = 0;

	constructor(
		readonly threshold: number,
		readonly resetMs: number,
	) {}

	/** Adds a zoom past the limit, an amount of 0 or less or a pause over `resetMs` starts over. True once the threshold is reached, which also starts over. */
	add(amount: number, time: number) {
		if (amount <= 0 || time - this.#at > this.resetMs) this.#amount = 0;
		this.#at = time;
		this.#amount += Math.max(0, amount);
		if (this.#amount < this.threshold) return false;
		this.#amount = 0;
		return true;
	}

	reset() {
		this.#amount = 0;
	}
}
