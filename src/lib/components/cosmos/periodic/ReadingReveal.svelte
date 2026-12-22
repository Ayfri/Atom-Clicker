<script lang="ts">
	import { REVEAL_LINE_STEP, REVEAL_LINES_AT, SPECTRUM } from '#components/cosmos/periodic/spectrum.js';
	import type { Reveal } from '#components/cosmos/periodic/tableState.svelte.js';
	import { bonusText } from '#components/cosmos/periodic/tableText.js';
	import { FAMILIES, lineX, wavelengthColor } from '#data/elements.js';
	import { reactionOf } from '#data/sites.js';
	import { fly } from 'svelte/transition';

	interface Props {
		reveal: Reveal | null;
	}

	let { reveal }: Props = $props();
</script>

{#if reveal}
	{const target = $derived(reveal.element)}
	{const color = $derived(FAMILIES[target.family].color)}
	{#key reveal.id}
		<!-- Global transitions: the card sits in a key block inside the if, so local ones would never play when the reveal opens or closes. -->
		<div
			class="pointer-events-none fixed top-[16%] left-1/2 z-55 w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl border border-white/10 bg-[#0a0e1c] p-5 shadow-2xl shadow-black/60"
			data-reveal={reveal.id}
			in:fly|global={{ duration: 320, y: 16 }}
			out:fly|global={{ duration: 260, y: -10 }}
		>
			<div class="flex items-center gap-4">
				<span
					class="reveal-symbol block w-16 shrink-0 text-center text-5xl leading-none font-black"
					style:color
				>
					{target.symbol}
				</span>
				<div class="min-w-0">
					<p class="text-xs text-white/45">{target.z} · Reading its light</p>
					<p class="truncate text-xl leading-tight font-bold">{target.name}</p>
				</div>
			</div>
			<div class="relative mt-4 h-10 overflow-hidden rounded-md bg-black">
				<span
					class="reveal-rainbow absolute inset-0 origin-left"
					style:background-image={SPECTRUM}
				></span>
				{#each target.lines.toSorted((a, b) => a - b) as nm, i (nm)}
					<span
						class="reveal-line absolute inset-y-0 w-0.5 -translate-x-1/2"
						style:animation-delay="{REVEAL_LINES_AT + i * REVEAL_LINE_STEP}ms"
						style:background={wavelengthColor(nm)}
						style:box-shadow="0 0 6px {wavelengthColor(nm)}"
						style:left="{lineX(nm)}%"
						data-line={nm}
					></span>
				{/each}
			</div>
			<div class="mt-1 flex justify-between text-[10px] text-white/30 tabular-nums">
				<span>380 nm</span>
				<span>{target.lines.length ? `${target.lines.length} lines` : 'never measured'}</span>
				<span>780 nm</span>
			</div>
			<div
				class="reveal-late mt-4"
				style:animation-delay="{REVEAL_LINES_AT + target.lines.length * REVEAL_LINE_STEP}ms"
			>
				<p
					class="font-bold"
					style:color
				>
					{bonusText(target)}
				</p>
				<p class="mt-0.5 text-xs text-white/40">{reactionOf(target)}</p>
			</div>
		</div>
	{/key}
{/if}

<style>
	.reveal-rainbow {
		animation: rainbow 1s ease-out both;
	}

	@keyframes rainbow {
		0% {
			opacity: 1;
			transform: scaleX(0);
		}
		45% {
			opacity: 1;
			transform: scaleX(1);
		}
		65% {
			opacity: 1;
		}
		100% {
			opacity: 0.07;
			transform: scaleX(1);
		}
	}

	.reveal-line {
		animation: line 0.35s cubic-bezier(0.3, 1.6, 0.5, 1) both;
	}

	@keyframes line {
		from {
			opacity: 0;
			transform: translateX(-50%) scaleY(0);
		}
		to {
			opacity: 1;
			transform: translateX(-50%) scaleY(1);
		}
	}

	.reveal-symbol {
		animation: symbol 0.6s cubic-bezier(0.3, 1.6, 0.5, 1) both;
	}

	@keyframes symbol {
		from {
			opacity: 0;
			transform: scale(0.5);
		}
		to {
			opacity: 1;
			transform: scale(1);
		}
	}

	.reveal-late {
		animation: late 0.4s ease-out both;
	}

	@keyframes late {
		from {
			opacity: 0;
			transform: translateY(6px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}
</style>
