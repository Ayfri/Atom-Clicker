<script lang="ts">
	import { CurrenciesTypes } from '#data/currencies.js';
	import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { formatNumber } from '#lib/utils.js';
	import { rateFlash } from '#components/cosmos/transitions.js';
	import Currency from '#components/ui/Currency.svelte';
	import type { ClassValue } from 'svelte/elements';

	interface Props {
		class?: ClassValue;
		/** On a phone, smaller and without its name, to share a row with a title. */
		compact?: boolean;
	}

	let { class: className, compact = false }: Props = $props();
</script>

<div
	class={['flex flex-col items-center text-center [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]', className]}
	data-hud-obstacle
>
	<p
		class={[
			'flex items-center font-black tabular-nums text-cosmos-starlight sm:gap-2.5 sm:text-4xl [text-shadow:0_1px_3px_rgb(0_0_0/0.8),0_0_24px_rgb(207_232_255/0.35)]',
			compact ? 'gap-1.5 text-xl' : 'gap-2.5 text-3xl',
		]}
	>
		<Currency
			class="shrink-0 {compact ? 'max-sm:size-5' : 'max-sm:size-7'}"
			name={CurrenciesTypes.STARLIGHT}
			size={32}
		/>
		{formatNumber(currenciesManager.getAmount(CurrenciesTypes.STARLIGHT))}
	</p>
	<span class={['text-[11px] font-bold uppercase tracking-[0.3em] text-white/50', compact && 'max-sm:sr-only']}>Starlight</span>
	{#key cosmosManager.starlightPerSecond}
		<p
			class={['font-mono font-bold tabular-nums text-white/50', compact ? 'text-xs sm:text-lg' : 'text-lg']}
			in:rateFlash
		>
			+{formatNumber(cosmosManager.starlightPerSecond)}<span class={compact ? 'sm:text-sm' : 'text-sm'}>/s</span>
		</p>
	{/key}
</div>
