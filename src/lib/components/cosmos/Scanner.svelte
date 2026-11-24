<script lang="ts">
	interface Props {
		/** 0 shows the scanner at rest, anything else runs one scan of that length from the start. */
		durationMs?: number;
		size?: number;
	}

	let { durationMs = 0, size = 20 }: Props = $props();

	/** Contacts on the disc as [x, y, share of the scan at which the sweep finds them]. */
	const CONTACTS = [
		[15.5, 15, 0.3],
		[25, 22.5, 0.55],
		[18.5, 26, 0.8],
	] as const;
</script>

<svg
	style:--scan-duration="{durationMs}ms"
	style:height="{size}px"
	style:width="{size}px"
	class={['shrink-0', durationMs > 0 && 'scanning']}
	aria-hidden="true"
	viewBox="0 0 40 40"
>
	<circle
		class="fill-current stroke-current"
		cx="20"
		cy="20"
		fill-opacity="0.16"
		r="11"
		stroke-width="1.4"
	/>
	<g
		class="stroke-current"
		fill="none"
		stroke-opacity="0.4"
		stroke-width="0.9"
	>
		<ellipse
			cx="20"
			cy="20"
			rx="5"
			ry="11"
		/>
		<path d="M9 20H31" />
	</g>
	{#each CONTACTS as [x, y, at] (x)}
		<circle
			style:--at={at}
			class="contact fill-white"
			cx={x}
			cy={y}
			r="1.4"
		/>
	{/each}
	<g class="sweep">
		<path
			class="fill-current"
			d="M20 20L20 3A17 17 0 0 1 34.7 11.5Z"
			fill-opacity="0.38"
		/>
		<path
			class="stroke-current"
			d="M20 20L34.7 11.5"
			stroke-linecap="round"
			stroke-width="1.4"
		/>
	</g>
	<circle
		class="stroke-current"
		cx="20"
		cy="20"
		fill="none"
		r="18.4"
		stroke-opacity="0.3"
		stroke-width="1.2"
	/>
	<circle
		class="progress stroke-current"
		cx="20"
		cy="20"
		fill="none"
		pathLength="1"
		r="18.4"
		stroke-dasharray="1"
		stroke-linecap="round"
		stroke-width="1.6"
	/>
</svg>

<style>
	.contact {
		opacity: 0;
		transform-box: fill-box;
		transform-origin: center;
	}

	.progress {
		opacity: 0;
		rotate: -90deg;
		transform-origin: 20px 20px;
	}

	.sweep {
		transform-origin: 20px 20px;
	}

	/** Two turns of the sweep, a contact lighting up as it passes and the ring closing, so the hold reads as a scan in progress. */
	@media (prefers-reduced-motion: no-preference) {
		.scanning .contact {
			animation: scan-contact 0.6s ease-out calc(var(--scan-duration) * var(--at)) both;
		}

		.scanning .progress {
			animation: scan-progress var(--scan-duration) linear both;
			opacity: 1;
		}

		.scanning .sweep {
			animation: scan-sweep var(--scan-duration) linear both;
		}
	}

	@keyframes scan-contact {
		from {
			opacity: 0;
			scale: 0.2;
		}
		to {
			opacity: 0.95;
			scale: 1;
		}
	}

	@keyframes scan-progress {
		from {
			stroke-dashoffset: 1;
		}
		to {
			stroke-dashoffset: 0;
		}
	}

	@keyframes scan-sweep {
		to {
			rotate: 720deg;
		}
	}
</style>
