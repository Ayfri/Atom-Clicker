<script lang="ts">
	import { untrack } from 'svelte';

	/** A line along the top edge of its positioned parent, filled over `duration` ms on the compositor with `scale`. */
	interface Props {
		color?: string;
		duration: number;
		/** Read once, so a ticking value never restarts the animation. */
		elapsed?: number;
	}

	let { color = '#8ff5ff', duration, elapsed = 0 }: Props = $props();

	const delay = untrack(() => -elapsed);
</script>

<span
	aria-hidden="true"
	class="fill-line pointer-events-none absolute inset-x-0 top-0 h-0.5 origin-left"
	style:animation-delay="{delay}ms"
	style:animation-duration="{duration}ms"
	style:background-color={color}
></span>

<style>
	.fill-line {
		animation: fill-line linear both;
	}

	@keyframes fill-line {
		from {
			scale: 0 1;
		}
	}
</style>
