const CONFIRM_MS = 4000;
/** A second press sooner than this is a double click, not an answer. */
const DOUBLE_CLICK_MS = 400;

/** A held Enter clicks a focused button again on every repeat, which must not answer for the player. */
export const ignoreKeyRepeat = (event: KeyboardEvent) => {
	if (event.key === 'Enter' && event.repeat) event.preventDefault();
};

/** A button that asks for a second press: call `press` from its click and change its text while `armed`. */
export class Confirm {
	armed = $state(false);
	#armedAt = 0;
	#timer: ReturnType<typeof setTimeout> | undefined;

	/** Runs `action` at once unless it is `needed` to ask, then on a second press within `CONFIRM_MS`. */
	press(needed: boolean, action: () => void) {
		if (needed) {
			if (!this.armed) {
				this.armed = true;
				this.#armedAt = performance.now();
				this.#timer = setTimeout(this.disarm, CONFIRM_MS);
				return;
			}
			if (performance.now() - this.#armedAt < DOUBLE_CLICK_MS) return;
		}
		this.disarm();
		action();
	}

	disarm = () => {
		clearTimeout(this.#timer);
		this.armed = false;
	};
}
