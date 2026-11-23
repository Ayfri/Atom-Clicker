<script lang="ts">
	import Currency from '#components/ui/Currency.svelte';
	import { ELEMENTS } from '#data/elements.js';
	import { ROD_MATERIALS, type RodMaterial } from '#data/rods.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
	import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
	import { formatNumber } from '#lib/utils.js';

	/** The rod sprite's gradient (dark side, sheen, mid, far edge) laid along the swatch. */
	const swatch = ({ colors: { stops } }: RodMaterial) => `linear-gradient(90deg, ${stops[0]}, ${stops[1]} 35%, ${stops[2]} 55%, ${stops[3]})`;

	const current = $derived(ROD_MATERIALS[radiationManager.rods]);
	const next = $derived(periodicManager.nextRods);
	const ready = $derived(!!next && next.elements.every(z => periodicManager.identifiedSet.has(z)));
	const affordable = $derived(!!next && currenciesManager.getAmount(next.price.currency) >= next.price.amount);
</script>

<div
	class="flex w-full flex-col gap-1.5 text-xs"
	data-hint="rods"
>
	<div class="flex items-center gap-2">
		<span class="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/40">Rods</span>
		<span
			class="h-2 w-8 shrink-0 rounded-full"
			style:background={swatch(current)}
		></span>
		<span class="min-w-0 flex-1 truncate font-semibold text-white/80">{current.name}</span>
		<span
			class="font-mono tabular-nums text-white/60"
			title="Multiplies the whole output cap"
		>
			x{current.cap} cap
		</span>
	</div>

	{#if next}
		<div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
			<span class="flex min-w-0 flex-1 basis-40 flex-col leading-tight">
				<span class="truncate text-white/70">Next: {next.name}, x{next.cap} cap</span>
				<span class="flex flex-wrap gap-x-1.5 font-mono text-[11px] font-bold">
					{#each next.elements as z (z)}
						<span
							class={periodicManager.identifiedSet.has(z) ? 'text-white/80' : 'text-white/30'}
							title={ELEMENTS[z - 1].name}
						>
							{ELEMENTS[z - 1].symbol}
						</span>
					{/each}
				</span>
			</span>
			<button
				class="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-radiation/15 px-3 font-semibold text-radiation ring-1 ring-radiation/40 enabled:hover:bg-radiation/25 disabled:cursor-not-allowed disabled:bg-white/8 disabled:text-white/40 disabled:ring-white/10 motion-safe:enabled:active:scale-[0.98]"
				disabled={!ready || !affordable}
				onclick={() => periodicManager.fitRods()}
				type="button"
			>
				Fit
				<span class={['flex items-center gap-1 font-mono tabular-nums', ready && !affordable ? 'text-red-300' : '']}>
					<Currency
						name={next.price.currency}
						size={13}
					/>
					{formatNumber(next.price.amount)}
				</span>
			</button>
		</div>
	{/if}
</div>
