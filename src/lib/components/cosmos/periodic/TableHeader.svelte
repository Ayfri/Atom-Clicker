<script lang="ts">
	import { LIGHTS, type TableState } from '#components/cosmos/periodic/tableState.svelte.js';
	import { rateText } from '#components/cosmos/periodic/tableText.js';
	import Currency from '#components/ui/Currency.svelte';
	import { CURRENCIES, CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
	import { ELEMENT_COUNT, type LightColor } from '#data/elements.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
	import { reveal as revealIn } from '#helpers/reveals.svelte.js';
	import { formatNumber } from '#lib/utils.js';
	import { mobile } from '#stores/ui.svelte.js';
	import { CircleQuestionMark, X } from '@lucide/svelte';
	import { scale } from 'svelte/transition';

	interface Props {
		onClose: () => void;
		table: TableState;
		/** Cells forging and cells shown but idle (ready, reading, queued at a source), the middle segments of the progress bar. */
		tally: { forging: number; shown: number };
	}

	let { onClose, table, tally }: Props = $props();

	const complete = $derived(table.identifiedCount === ELEMENT_COUNT);
	const showDecay = $derived(periodicManager.decayEventsPerSecond > 0 || table.decayEvents > 0);
	const showLights = $derived(periodicManager.ready.length > 0 || table.found);
</script>

{#snippet counter(light: LightColor | 'decay', name: CurrencyName, amount: number, rate: number)}
	{const { color, name: label } = $derived(CURRENCIES[name])}
	<div
		class="flex flex-col items-center leading-tight"
		data-hint={light === 'decay' ? 'table-decay' : undefined}
		data-light={light}
	>
		<span
			class="flex items-center gap-1.5 text-lg font-black tabular-nums lg:text-3xl"
			style:color
			style:text-shadow="0 0 24px color-mix(in srgb, {color} 45%, transparent)"
		>
			<Currency
				{name}
				size={mobile.current ? 18 : 28}
			/>
			{formatNumber(amount)}
		</span>
		<span class="text-[10px] font-bold tracking-[0.3em] text-white/45 uppercase">{label}</span>
		{#if rate > 0}
			<span class="font-mono text-xs text-white/60 tabular-nums">+{rateText(rate)}/s</span>
		{/if}
	</div>
{/snippet}

<header class="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 pt-3 sm:px-4">
	<div class="flex items-center gap-2.5 lg:flex-1">
		{#if table.identifiedCount > 0}
			<div
				class="flex items-center gap-2.5"
				in:revealIn
			>
				<!-- Identified, forging, shown and unknown cells side by side. The full table turns to a rainbow fill with a soft glow. -->
				<span
					class="relative h-1.5 w-16 lg:w-28"
					title="{table.identifiedCount} identified · {tally.forging} forging · {tally.shown} waiting · {ELEMENT_COUNT - table.identifiedCount - tally.forging - tally.shown} unknown"
				>
					{#if complete}
						<span class="complete-glow absolute inset-0 rounded-full"></span>
					{/if}
					<span class="relative flex h-full overflow-hidden rounded-full bg-white/10">
						<span
							class={['h-full transition-[width] duration-500', complete ? 'bg-linear-to-r from-[#4dabf7] via-[#9775fa] to-[#ffd43b]' : 'bg-[#4dabf7]']}
							style:width="{(table.identifiedCount / ELEMENT_COUNT) * 100}%"
						></span>
						<span
							class="h-full bg-cosmos-workshop transition-[width] duration-500"
							style:width="{(tally.forging / ELEMENT_COUNT) * 100}%"
						></span>
						<span
							class="h-full bg-white/30 transition-[width] duration-500"
							style:width="{(tally.shown / ELEMENT_COUNT) * 100}%"
						></span>
					</span>
				</span>
				<span class="text-xs font-bold tabular-nums">{table.identifiedCount}<span class="text-white/40">/{ELEMENT_COUNT}</span></span>
			</div>
		{/if}
	</div>
	{#if showLights || showDecay}
		<div
			class="flex flex-wrap items-start justify-center gap-x-10 gap-y-2 max-lg:order-last max-lg:w-full"
			data-hint="table-lights"
			in:revealIn
		>
			{#if showLights}
				<div
					class="grid w-full grid-cols-3 justify-items-center gap-x-3 lg:flex lg:w-auto lg:gap-10"
					in:revealIn
				>
					{#each LIGHTS as [color, name] (color)}
						{@render counter(color, name, table.lights[color], gameManager.passiveLight[color])}
					{/each}
				</div>
			{/if}
			{#if showDecay}
				<div in:revealIn>
					{@render counter('decay', CurrenciesTypes.DECAY_EVENTS, table.decayEvents, periodicManager.decayEventsPerSecond)}
				</div>
			{/if}
		</div>
	{/if}
	<div class="ml-auto flex items-center gap-2 lg:ml-0 lg:flex-1 lg:justify-end">
		{#if table.hasForged}
			<div
				class="mr-2 flex flex-col items-end leading-tight"
				in:revealIn
			>
				<span
					class="flex items-center gap-1.5 text-base font-black tabular-nums"
					style:color={CURRENCIES[CurrenciesTypes.STARLIGHT].color}
					style:text-shadow="0 0 18px color-mix(in srgb, {CURRENCIES[CurrenciesTypes.STARLIGHT].color} 45%, transparent)"
				>
					<Currency
						name={CurrenciesTypes.STARLIGHT}
						size={16}
					/>
					{formatNumber(currenciesManager.getAmount(CurrenciesTypes.STARLIGHT))}
				</span>
				<span class="text-[10px] font-bold tracking-[0.3em] text-white/45 uppercase">Starlight</span>
			</div>
		{/if}
		{#if table.ready.length}
			<button
				class="flex items-center gap-1.5 rounded-full bg-amber-300 px-3 py-1.5 text-xs font-black text-[#05070f] transition-transform hover:scale-105"
				onclick={() => table.select(table.ready.find(other => other > (table.selected ?? 0)) ?? table.ready[0])}
				in:scale
			>
				{table.ready.length} READY
			</button>
		{/if}
		<button
			class="grid size-9 place-items-center rounded-lg text-white/45 transition-colors hover:bg-white/8 hover:text-white"
			aria-label="Show the tips again"
			onclick={() => gameManager.tutorialManager.startTour('table:')}
			title="Show the tips again"
		>
			<CircleQuestionMark size={16} />
		</button>
		<button
			class="grid size-9 place-items-center rounded-lg border border-accent-500/30 bg-accent-900/80 text-accent-300 transition-colors hover:bg-accent-800"
			aria-label="Close the Periodic Table"
			onclick={onClose}
		>
			<X size={16} />
		</button>
	</div>
</header>

<style>
	.complete-glow {
		box-shadow:
			0 0 6px 1px #9775fa99,
			0 0 12px 2px #ffd43b55;
	}

	/** The one looping glow of the header, opacity only so it stays on the compositor. */
	@media (prefers-reduced-motion: no-preference) {
		.complete-glow {
			animation: glow 2.8s ease-in-out infinite;
		}
	}

	@keyframes glow {
		50% {
			opacity: 0.45;
		}
	}
</style>
