import { createSubscriber } from 'svelte/reactivity';

/** Shared 1 s clock behind reactive countdowns (the "next auto-buy in Xs" tooltips), its interval only runs while an effect reads it. */
class Clock {
	#subscribe = createSubscriber((update) => {
		const timer = setInterval(update, 1000);
		return () => clearInterval(timer);
	});

	get now() {
		this.#subscribe();
		return Date.now();
	}
}

export const clock = new Clock();
