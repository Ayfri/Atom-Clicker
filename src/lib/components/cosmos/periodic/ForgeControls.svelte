<script lang="ts" module>
	import type { TableState } from '#components/cosmos/periodic/tableState.svelte.js';
	import { studyGains } from '#components/cosmos/periodic/tableText.js';
	import Value from '#components/ui/Value.svelte';
	import { COSMOS_OBJECTS_BY_ID } from '#data/cosmos.js';
	import { CurrenciesTypes } from '#data/currencies.js';
	import { ELEMENTS } from '#data/elements.js';
	import { FORGED_BY, siteStudyCost, SITES, type SiteId } from '#data/sites.js';
	import { periodicManager, type SiteStatus } from '#helpers/managers/PeriodicManager.svelte.js';
	import { reveal as revealIn } from '#helpers/reveals.svelte.js';
	import { ChevronRight } from '@lucide/svelte';

	/** Whether a forge can go to this source now: a free one, or the only one there is. */
	const canAssign = () => periodicManager.freeForges > 0 || periodicManager.forges === 1;

	export { assignControl, cosmosButton, needs, studyBlock, unreadButtons };
</script>

{#snippet studyButton(table: TableState, id: SiteId)}
	{const cost = $derived(siteStudyCost(periodicManager.forge(id).level))}
	<button
		class="inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-full bg-accent-600/80 text-center text-xs font-bold whitespace-nowrap transition-colors enabled:hover:bg-accent-500 disabled:opacity-35"
		disabled={table.starlight < cost}
		onclick={() => table.study(id)}
		title="Study it: {studyGains(id, periodicManager.statuses[id].kind)}"
		in:revealIn
	>
		<!-- No title of its own, the button's has to show over the cost too. -->
		<Value
			class="gap-1.5"
			currency={CurrenciesTypes.STARLIGHT}
			currencyClass="size-3.5"
			title={undefined}
			value={cost}
		/>
	</button>
{/snippet}

{#snippet studyBlock(table: TableState, id: SiteId, effect: string)}
	<div class="flex w-full flex-col gap-1 text-xs">
		<p class="flex items-baseline justify-between gap-3">
			<span class="font-bold whitespace-nowrap text-white/70">Study · Lv {periodicManager.forge(id).level}</span>
			<span class="text-right text-white/55">{effect}</span>
		</p>
		{@render studyButton(table, id)}
	</div>
{/snippet}

{#snippet assignControl(table: TableState, id: SiteId)}
	{#if canAssign()}
		<button
			class="inline-flex min-h-8 max-w-full items-center justify-center rounded-full bg-amber-300 px-4 text-center text-xs font-black whitespace-nowrap text-[#05070f] transition-colors hover:bg-amber-200"
			data-hint="table-start"
			onclick={() => table.assign(id)}
		>
			{periodicManager.freeForges === 0 ? 'Move the forge here' : 'Start forging'}
		</button>
	{:else}
		<button
			class="inline-flex min-h-8 max-w-full items-center justify-center rounded-full bg-white/8 px-4 text-center text-xs font-bold whitespace-nowrap text-white/40"
			disabled
		>
			All forges are busy
		</button>
		<span class="flex flex-wrap items-center gap-1 text-xs text-white/45">
			Stop one:
			{#each periodicManager.active as busy (busy)}
				<button
					class="rounded-full bg-white/6 px-2 py-0.5 font-semibold transition-colors hover:bg-white/12"
					onclick={() => table.showSite(busy)}
					style:color={SITES[busy].color}
				>
					{SITES[busy].short}
				</button>
			{/each}
		</span>
	{/if}
{/snippet}

{#snippet needs(table: TableState, status: Pick<Extract<SiteStatus, { kind: 'waiting' }>, 'missing' | 'object'>)}
	<div class="flex flex-col items-start gap-1.5 text-xs">
		{#each status.missing as z (z)}
			{const from = $derived(SITES[FORGED_BY[z]])}
			<button
				class="inline-flex min-h-8 max-w-full items-center justify-center gap-1.5 rounded-full bg-white/6 px-3 text-center whitespace-nowrap text-amber-200/90 transition-colors hover:bg-white/12"
				onclick={() => table.pick(z)}
			>
				<span class="truncate">
					Needs {ELEMENTS[z - 1].name} from
					<span style:color={from.color}>{from.short}</span>
				</span>
				<ChevronRight
					class="shrink-0"
					size={12}
				/>
			</button>
		{/each}
		{#if status.object}
			{@render cosmosButton(table, `Discover ${COSMOS_OBJECTS_BY_ID[status.object]?.name ?? 'it'}`)}
		{/if}
	</div>
{/snippet}

{#snippet pill(label: string, onclick: () => void, tone: string)}
	<button
		class={['inline-flex min-h-8 max-w-full items-center justify-center gap-1.5 rounded-full bg-white/6 px-3 text-center text-xs whitespace-nowrap transition-colors hover:bg-white/12', tone]}
		{onclick}
	>
		<span class="truncate">{label}</span>
		<ChevronRight
			class="shrink-0"
			size={12}
		/>
	</button>
{/snippet}

{#snippet unreadButtons(table: TableState, unread: number[])}
	<div class="flex flex-col items-start gap-1.5 text-xs">
		{#each unread.slice(0, 3) as z (z)}
			{@render pill(`Read ${ELEMENTS[z - 1].name}`, () => table.select(z), 'text-amber-200/90')}
		{/each}
	</div>
{/snippet}

{#snippet cosmosButton(table: TableState, label: string, objectId?: string)}
	{@render pill(label, () => table.openCosmos(objectId), 'text-[#cfe8ff]')}
{/snippet}
