<script lang="ts">
	import { CurrenciesTypes } from '#data/currencies.js';
	import { SURVEY_HOLD_MS } from '#data/starship.js';
	import type { GeneratedBody, GeneratedSystem } from '#data/systems.js';
	import type { Hold } from '#helpers/Hold.svelte.js';
	import type { ScreenTrack } from '#lib/cosmos/screenTrack.js';
	import { tintOf } from '#lib/cosmos/system/palettes.js';
	import { formatNumber } from '#lib/utils.js';
	import Currency from '#components/ui/Currency.svelte';
	import type { Attachment } from 'svelte/attachments';
	import { fade } from 'svelte/transition';
	import { kindLabel } from './bodyStats.js';

	/** The unknown world under the ship, as a hologram over its signal: held for the whole scan, it turns into the real one behind the scan line. */
	interface Props {
		body: GeneratedBody;
		hold: Hold;
		/** The disc, where the survey's burst starts. */
		tile?: HTMLElement;
		system: GeneratedSystem;
		track: ScreenTrack<number | string>;
	}

	let { body, hold, system, tile = $bindable(), track }: Props = $props();

	/** Side of the disc before the scale that fits it to the world. */
	const SIZE = 200;
	/** A signal is a dot from afar, and a finger or a cursor needs something to press. */
	const MIN_RADIUS = 52;
	const MERIDIANS = [18, 50, 78];
	const PARALLELS = [
		{ cy: 50, rx: 87, ry: 14 },
		{ cy: 100, rx: 100, ry: 17 },
		{ cy: 150, rx: 87, ry: 14 },
	];

	const tint = $derived(tintOf(body));

	const follow: Attachment<HTMLElement> = node =>
		track.follow(body.index, (x, y, radius) => {
			node.style.visibility = radius > 0 ? 'visible' : 'hidden';
			node.style.transform = `translate(${x}px, ${y}px) scale(${(2 * Math.max(MIN_RADIUS, radius)) / SIZE})`;
		});
</script>

<div
	class="pointer-events-none absolute inset-0 overflow-hidden"
	in:fade={{ duration: 250 }}
	out:fade={{ duration: 700 }}
>
	<div
		class="invisible absolute top-0 left-0 size-0"
		{@attach follow}
	>
		<button
			bind:this={tile}
			style:--scan="{SURVEY_HOLD_MS}ms"
			style:height="{SIZE}px"
			style:width="{SIZE}px"
			class={['pointer-events-auto absolute -translate-1/2 cursor-pointer touch-none rounded-full outline-none select-none', hold.active && 'scanning']}
			aria-label="Hold to survey this world"
			tabindex="-1"
			type="button"
			{...hold.events}
		>
			<svg
				class="absolute inset-0 size-full overflow-visible"
				aria-hidden="true"
				fill="none"
				viewBox="0 0 200 200"
			>
				<circle
					cx="100"
					cy="100"
					fill="#0b2c49"
					fill-opacity="0.55"
					r="100"
				/>
				<g class="stroke-cosmos-reticle/35">
					{#each MERIDIANS as rx (rx)}
						<ellipse
							cx="100"
							cy="100"
							{rx}
							ry="100"
						/>
					{/each}
					{#each PARALLELS as { cy, rx, ry } (cy)}
						<ellipse
							cx="100"
							{cy}
							{rx}
							{ry}
						/>
					{/each}
				</g>
				<circle
					class="stroke-cosmos-reticle/75"
					cx="100"
					cy="100"
					r="100"
				/>
			</svg>
			<!-- Two clips that slide against each other: the world shows from the bottom up and stays still, on the compositor. -->
			<span
				class="reveal absolute inset-0 overflow-hidden rounded-full"
				aria-hidden="true"
			>
				<span class="curtain absolute inset-0 overflow-hidden">
					<span
						style:background="radial-gradient(circle at 34% 30%, color-mix(in oklab, {tint}, white 25%), {tint} 38%, color-mix(in oklab, {tint}, #05070f 82%) 92%)"
						class="world absolute inset-0 rounded-full"
					></span>
				</span>
			</span>
			<span
				class="line absolute inset-0"
				aria-hidden="true"
			>
				<span class="absolute -inset-x-2 bottom-0 h-0.5 bg-cosmos-reticle shadow-[0_0_14px_3px_rgb(143_245_255/0.45)]"></span>
			</span>
			<svg
				class="ring absolute -inset-5 -rotate-90"
				aria-hidden="true"
				fill="none"
				viewBox="0 0 240 240"
			>
				<circle
					class="stroke-cosmos-reticle/15"
					cx="120"
					cy="120"
					r="117"
					stroke-width="4"
				/>
				<circle
					class="gauge stroke-cosmos-reticle"
					cx="120"
					cy="120"
					pathLength="1"
					r="117"
					stroke-dasharray="1"
					stroke-width="4"
				/>
			</svg>
		</button>
	</div>
	{#if hold.active}
		<div
			class="absolute top-[24%] left-[calc(50%+21dvh+2rem)] [text-shadow:0_1px_3px_rgb(0_0_0/0.9)]"
			in:fade={{ delay: SURVEY_HOLD_MS * 0.4, duration: 300 }}
		>
			<p class="text-[10px] font-semibold tracking-[0.2em] text-cosmos-reticle uppercase">Reading</p>
			<p class="text-xl font-semibold">{kindLabel(body, system)}</p>
			<p class="mt-1 flex items-center gap-1.5 font-mono text-sm font-bold text-[#ff9e7a] tabular-nums">
				<Currency
					name={CurrenciesTypes.COLONISTS}
					size={15}
				/>
				+{formatNumber(body.colonists)}
			</p>
		</div>
	{/if}
</div>

<style>
	.curtain {
		transform: translateY(100%);
	}

	.world {
		transform: translateY(-100%);
	}

	.line,
	.ring {
		opacity: 0;
	}

	.scanning .curtain {
		animation: rise var(--scan) linear both;
	}

	.scanning .world {
		animation: sink var(--scan) linear both;
	}

	.scanning .line {
		animation: climb var(--scan) linear both;
	}

	.scanning .ring {
		opacity: 1;
	}

	.scanning .gauge {
		animation: gauge var(--scan) linear both;
	}

	@keyframes climb {
		from {
			opacity: 1;
			transform: translateY(0);
		}
		to {
			opacity: 1;
			transform: translateY(-100%);
		}
	}

	@keyframes gauge {
		from {
			stroke-dashoffset: 1;
		}
		to {
			stroke-dashoffset: 0;
		}
	}

	@keyframes rise {
		to {
			transform: translateY(0);
		}
	}

	@keyframes sink {
		to {
			transform: translateY(0);
		}
	}
</style>
