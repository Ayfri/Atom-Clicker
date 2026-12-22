const isPress = ({ key }: KeyboardEvent) => key === ' ' || key === 'Enter';

/**
 * A button that has to be held, by pointer or key: spread `events` on it and read `active` while it is held.
 * The button needs `touch-none select-none`, or a finger that drifts scrolls instead of holding.
 */
export class Hold {
	active = $state(false);
	#timer: ReturnType<typeof setTimeout> | undefined;

	constructor(
		private readonly ms: number,
		private readonly onDone: () => void,
	) {}

	start = () => {
		if (this.active) return;
		this.active = true;
		this.#timer = setTimeout(() => {
			this.active = false;
			this.onDone();
		}, this.ms);
	};

	stop = () => {
		clearTimeout(this.#timer);
		this.active = false;
	};

	readonly events = {
		onblur: this.stop,
		/** Only an activation with no key or pointer press gets here with `detail` 0, a screen reader's: it can't hold, so it runs the whole wait. */
		onclick: (event: MouseEvent) => {
			if (event.detail === 0) this.start();
		},
		oncontextmenu: (event: Event) => event.preventDefault(),
		onkeydown: (event: KeyboardEvent) => {
			if (!isPress(event)) return;
			event.preventDefault();
			if (!event.repeat) this.start();
		},
		/** Cancels the click a released key would raise, which would read as a screen reader's. */
		onkeyup: (event: KeyboardEvent) => {
			if (!isPress(event)) return;
			event.preventDefault();
			this.stop();
		},
		onlostpointercapture: this.stop,
		onpointercancel: this.stop,
		onpointerdown: (event: PointerEvent & { currentTarget: HTMLElement }) => {
			if (event.button !== 0) return;
			event.currentTarget.setPointerCapture(event.pointerId);
			this.start();
		},
		onpointerup: this.stop,
	};
}
