<script lang="ts">
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import type { ClassValue } from 'svelte/elements';
	import { prefersReducedMotion } from 'svelte/motion';

	interface Props {
		class?: ClassValue;
		index: number;
		star: string;
	}

	let { class: className, index, star }: Props = $props();

	/** Fills in step with the sweep that locates the body, from where it stands when the ring appears. */
	const fill: Attachment<SVGCircleElement> = node =>
		untrack(() => {
			const [detected, located] = [galaxyManager.detectedAt(star, index)!, galaxyManager.locatedAt(star, index)!];
			const left = Math.max(0, located - gameManager.clock());
			const empty = Math.min(1, left / (located - detected));
			node.style.strokeDashoffset = String(empty);
			if (prefersReducedMotion.current) return;
			const animation = node.animate({ strokeDashoffset: [empty, 0] }, { duration: left, easing: 'linear', fill: 'forwards' });
			return () => animation.cancel();
		});
</script>

<svg
	class={['shrink-0 -rotate-90', className]}
	aria-hidden="true"
	viewBox="0 0 16 16"
>
	<circle
		class="stroke-cosmos-signal/25"
		cx="8"
		cy="8"
		fill="none"
		r="6"
		stroke-width="2"
	/>
	<circle
		class="stroke-cosmos-signal"
		{@attach fill}
		cx="8"
		cy="8"
		fill="none"
		pathLength="1"
		r="6"
		stroke-dasharray="1"
		stroke-linecap="round"
		stroke-width="2"
	/>
</svg>
