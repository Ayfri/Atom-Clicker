import { flushSync } from 'svelte';

/** A derived read outside an effect never caches (`is_dirty` walks its whole tree each read): one effect reading every getter connects the graph. */
export function connectDeriveds(targets: object[]): () => void {
	const stop = $effect.root(() => {
		$effect.pre(() => {
			for (const target of targets) {
				const prototype = Object.getPrototypeOf(target) as object;
				for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(prototype))) {
					if (!descriptor.get) continue;
					try {
						(target as Record<string, unknown>)[key];
					} catch {
						/** A getter that needs the browser is not a derived worth connecting. */
					}
				}
			}
		});
	});

	flushSync();
	return stop;
}
