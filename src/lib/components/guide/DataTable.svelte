<script lang="ts">
	import GuideIcon from '#components/guide/GuideIcon.svelte';
	import Currency from '#components/ui/Currency.svelte';
	import type { CurrencyName } from '#data/currencies.js';
	import type { GuideCell, GuideRichCell, GuideTable } from '#lib/types/guide.js';

	let { columns, rows }: GuideTable = $props();

	const rich = (cell: GuideCell): GuideRichCell => (typeof cell === 'object' ? cell : { text: String(cell) });

	interface Column {
		/** Amounts line up on the right like in the game, text stays on the left. A price counts as an amount. */
		amount: boolean;
		/** A column of prices in a single currency says it once, in its header. */
		currency?: CurrencyName;
		/** Icons help to find a row only when each row has its own, the same one ten times is noise. */
		icons: boolean;
		name: string;
	}

	const shape = $derived(
		columns.map((name, i): Column => {
			const cells = rows.map(row => rich(row[i]));
			const [{ currency }] = cells;
			return {
				amount: i > 0 && cells.every(cell => !!cell.currency || /^[x+-]?[\d.,]+\s?(%|[A-Za-z]{1,3})?$/.test(cell.text)),
				currency: cells.every(cell => cell.currency === currency) ? currency : undefined,
				icons: new Set(cells.map(({ icon }) => icon)).size === rows.length,
				name,
			};
		}),
	);
</script>

<!-- `relative` holds the `sr-only` labels, they are absolute and would widen the page past the scrolling table on a phone. -->
<div class="custom-scrollbar relative my-4 overflow-x-auto rounded-xl bg-black/25">
	<table class="w-full text-left text-sm">
		<thead class="bg-white/5 text-xs tracking-wide text-white/50 uppercase">
			<tr>
				{#each shape as { amount, currency, name } (name)}
					<th class={['px-2.5 py-2.5 font-semibold sm:px-4 sm:whitespace-nowrap', amount && 'text-right']} scope="col">
						<span class="inline-flex items-center gap-1.5">
							{name}
							{#if currency}
								<Currency name={currency} size={14} />
								<span class="sr-only">in {currency}</span>
							{/if}
						</span>
					</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each rows as row, r (r)}
				<tr class="border-t border-white/5 transition-colors hover:bg-white/5">
					{#each row as cell, i (i)}
						{const { amount, currency: shared, icons } = $derived(shape[i])}
						{const { currency, icon, text } = $derived(rich(cell))}
						<td class={['px-2.5 py-2.5 sm:px-4', amount ? 'text-right font-medium whitespace-nowrap text-white tabular-nums' : i === 0 && 'font-semibold text-white sm:whitespace-nowrap']}>
							<span class={['inline-flex items-center gap-2', amount && 'justify-end gap-1.5']}>
								{#if icon && icons}
									<GuideIcon color="var(--color-accent-300)" name={icon} size={18} />
								{/if}
								{text}
								{#if currency && !shared}
									<Currency name={currency} size={16} />
									<span class="sr-only">{currency}</span>
								{/if}
							</span>
						</td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</div>
