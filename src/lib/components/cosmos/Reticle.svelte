<script lang="ts">
	import HudButton from '#components/cosmos/HudButton.svelte';
	import { ChevronRight, X } from '@lucide/svelte';

	interface Props {
		arrow?: HTMLElement;
		colonySky: boolean;
		faint: boolean;
		observing: boolean;
		onStop: () => void;
		progress?: HTMLElement;
	}

	let { arrow = $bindable(), colonySky, faint, observing, onStop, progress = $bindable() }: Props = $props();
</script>

<div class={['pointer-events-none absolute inset-0', !observing && 'hidden']}>
	<div
		class="absolute left-1/2 top-1/2 size-28 -translate-1/2 rounded-full border border-cosmos-reticle/40"
		data-hint="cosmos-reticle"
	>
		<span class="absolute left-1/2 top-0 h-3 w-px -translate-x-1/2 bg-cosmos-reticle/60"></span>
		<span class="absolute bottom-0 left-1/2 h-3 w-px -translate-x-1/2 bg-cosmos-reticle/60"></span>
		<span class="absolute left-0 top-1/2 h-px w-3 -translate-y-1/2 bg-cosmos-reticle/60"></span>
		<span class="absolute right-0 top-1/2 h-px w-3 -translate-y-1/2 bg-cosmos-reticle/60"></span>
	</div>
	<div
		bind:this={progress}
		class="absolute left-1/2 top-1/2 -ml-9 -mt-9 size-18 opacity-0"
	>
		<svg
			class="size-full -rotate-90"
			viewBox="0 0 72 72"
		>
			<circle
				class="stroke-white/10"
				cx="36"
				cy="36"
				fill="none"
				r="32"
				stroke-width="1.5"
			/>
			<circle
				class="stroke-cosmos-reticle [stroke-dashoffset:calc(1-var(--progress,0))]"
				cx="36"
				cy="36"
				fill="none"
				pathLength="1"
				r="32"
				stroke-dasharray="1"
				stroke-linecap="round"
				stroke-width="2"
			/>
		</svg>
	</div>
	<div
		bind:this={arrow}
		class="absolute left-1/2 top-1/2 -ml-4 -mt-4 text-cosmos-reticle opacity-0 transition-opacity"
	>
		<ChevronRight size={32} />
	</div>
	<div class="absolute inset-x-0 bottom-(--cosmos-dock-height) flex flex-col items-center gap-3 px-16 pt-6 pb-3 md:px-6 lg:pb-6">
		<p class={['max-w-sm text-center text-xs [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]', faint ? 'text-cosmos-reticle' : 'text-white/70']}>
			{#if faint}
				Too faint at this zoom, pinch or scroll to zoom in on it.
			{:else if colonySky}
				Find the Sun and keep it inside the reticle until the ring fills. Pinch or scroll to zoom.
			{:else}
				Keep the signal inside the reticle until the ring fills. Pinch or scroll to zoom.
			{/if}
		</p>
		<HudButton
			class="pointer-events-auto"
			icon={X}
			label="Stop observing"
			labelled="always"
			onclick={onStop}
		/>
	</div>
</div>
