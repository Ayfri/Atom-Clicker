import { flushSync } from 'svelte';

/** Runs `read` in an effect, which needs runes a plain test file lacks, and keeps what it last returned. */
export function watch<T>(read: () => T) {
	let value: T | undefined;
	const stop = $effect.root(() => {
		$effect(() => {
			value = read();
		});
	});
	flushSync();
	return {
		stop,
		get value() {
			flushSync();
			return value;
		},
	};
}
