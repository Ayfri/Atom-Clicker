<script lang="ts">
	import type { CurrencyName } from '#data/currencies.js';
	import Currency from '#components/ui/Currency.svelte';

	/** One line of the target panel: the number first, aligned with the others, then what it is. */
	interface Props {
		color?: string;
		currency?: CurrencyName;
		label: string;
		title?: string;
		value: string;
	}

	let { color = '#fff', currency, label, title, value }: Props = $props();
</script>

<div
	class="flex items-baseline gap-2.5"
	{title}
>
	<dd
		class="min-w-20 shrink-0 font-mono text-[0.95rem] font-bold tabular-nums"
		style:color
	>
		{value}
	</dd>
	<dt class="flex min-w-0 items-center gap-1.5 text-[13px] text-white/65">
		{#if currency}
			<Currency
				name={currency}
				size={14}
			/>
		{/if}
		<span class="truncate first-letter:uppercase">{label}</span>
	</dt>
</div>
