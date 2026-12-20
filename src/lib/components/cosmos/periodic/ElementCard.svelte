<script lang="ts">
	import AtomStage from '#components/cosmos/periodic/AtomStage.svelte';
	import { assignControl, needs, studyBlock, unreadButtons } from '#components/cosmos/periodic/ForgeControls.svelte';
	import StatIcon from '#components/cosmos/periodic/StatIcon.svelte';
	import { LIGHT_HEX, LIGHTS, type TableState } from '#components/cosmos/periodic/tableState.svelte.js';
	import { bonusText, eta, fullText, rateText, speedUp } from '#components/cosmos/periodic/tableText.js';
	import TuningStrip from '#components/cosmos/periodic/TuningStrip.svelte';
	import Currency from '#components/ui/Currency.svelte';
	import { CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
	import {
		decayCost,
		ELEMENT_GENERATOR_PERCENT,
		ELEMENTS,
		elementGenerators,
		elementStat,
		FAMILIES,
		LAMP_PAYBACK_SECONDS,
		lightCost,
		LORE,
		lineX,
		SET_BONUS,
		spectrumGradient,
	} from '#data/elements.js';
	import { GENERATORS } from '#data/generators.js';
	import { GENERATOR_ICON_NAMES } from '#data/iconNames.js';
	import { ICONS } from '#data/icons.js';
	import { FORGED_BY, reactionOf, SITES } from '#data/sites.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
	import { reveal as revealIn } from '#helpers/reveals.svelte.js';
	import { formatNumber } from '#lib/utils.js';
	import { mobile } from '#stores/ui.svelte.js';
	import { ChevronDown } from '@lucide/svelte';
	import { MediaQuery } from 'svelte/reactivity';

	interface Props {
		/** Kept by the parent so the Science section stays open while the card shows a source in between. */
		scienceOpen: boolean;
		table: TableState;
	}

	let { scienceOpen = $bindable(), table }: Props = $props();

	const element = $derived(ELEMENTS[(table.selected ?? 1) - 1]);
	const stageKind = $derived(table.selected === null ? null : (table.looks.get(table.selected)?.kind ?? null));
	const info = $derived(FAMILIES[element.family]);
	const family = $derived(ELEMENTS.filter(other => other.family === element.family));
	const lamp = $derived(lightCost(element));
	const decayNeed = $derived(decayCost(element));
	const siteId = $derived(FORGED_BY[element.z]);
	const site = $derived(SITES[siteId]);
	const lore = $derived(LORE[element.symbol]);
	const fill = $derived(table.sites.find(({ status }) => status.kind === 'forging' && status.z === element.z));
	const paid = $derived(periodicManager.paid[element.z] ?? 0);
	const payable = $derived(periodicManager.canPour(element.z));
	const stat = $derived(elementStat(element));
	/** Tall desktop screens stack the atom above its name, shorter ones keep it beside it so the card never needs a scrollbar. */
	const tall = new MediaQuery('(min-height: 860px)');
	const stacked = $derived(!mobile.current && tall.current);
</script>

{#snippet lightPill(name: CurrencyName, amount: number, need: number, small = false)}
	{const shown = $derived(Math.ceil(need - 1e-6))}
	<span
		class={[
			'flex items-center rounded-full font-semibold tabular-nums',
			small ? 'gap-1 px-2 py-0.5 text-xs' : 'gap-1.5 px-2.5 py-1 text-sm',
			amount >= shown ? 'bg-white/10 text-white' : 'bg-red-500/15 text-red-300',
		]}
	>
		<Currency
			{name}
			size={small ? 13 : 16}
		/>
		{formatNumber(shown)}
	</span>
{/snippet}

{#snippet costPills(small: boolean)}
	{const cost = $derived(periodicManager.costOf(element.z).light)}
	{const left = $derived(1 - paid)}
	{#each LIGHTS as [color, name] (color)}
		{#if cost[color] > 0}
			{@render lightPill(name, table.lights[color], cost[color] * left, small)}
		{/if}
	{/each}
	{#if decayNeed > 0}
		{@render lightPill(CurrenciesTypes.DECAY_EVENTS, table.decayEvents, decayNeed * left, small)}
	{/if}
{/snippet}

{#if stageKind}
	<div class={['flex items-center gap-4', stacked && 'flex-col gap-2 text-center']}>
		<div
			class="shrink-0"
			data-hint="table-stage"
		>
			<AtomStage
				class={stacked ? 'size-[clamp(6rem,calc(100cqh-400px),13rem)]' : 'size-28 lg:size-[clamp(6rem,calc(100cqh-320px),8rem)]'}
				color={info.color}
				kind={stageKind}
				onfeed={center => table.feed(element, center)}
				onpour={fraction => table.pour(element, fraction)}
				onrefuse={() => table.toast(decayNeed > 0 ? 'Not enough Decay events yet' : 'Not enough Light to read it yet', '#ff8a8a')}
				{paid}
				{payable}
				progress={fill && fill.status.kind === 'forging' ? fill.status.progress / element.need : 0}
				siteColor={site.color}
				z={element.z}
			/>
		</div>
		<div class="min-w-0">
			<p
				class="text-xs font-semibold"
				style:color={info.color}
			>
				{element.z} · {info.name}
			</p>
			<h2 class="text-2xl leading-tight font-black">
				{element.name}
				<span class="text-white/30">{element.symbol}</span>
			</h2>
			<p
				class={[
					'mt-1 text-sm font-bold',
					stageKind === 'ready' && (payable ? 'text-white' : 'text-red-300'),
					stageKind === 'reading' && 'text-white/70',
					stageKind === 'waiting' && 'text-amber-200/80',
				]}
				style:color={stageKind === 'identified' ? info.color : stageKind === 'forging' ? site.color : undefined}
			>
				{#if stageKind === 'identified'}
					<span class="inline-flex items-center gap-1.5">
						<StatIcon
							size={16}
							{stat}
						/>
						{bonusText(element)}
					</span>
				{:else if stageKind === 'reading'}
					Reading its light…
				{:else if stageKind === 'ready'}
					{payable ? 'Hold the atom to read its light' : decayNeed > 0 ? 'Not enough Decay events yet' : 'Not enough Light yet'}
					{#if paid > 0}
						<span class="font-normal text-white/50">· {Math.floor(paid * 100)}% read</span>
					{/if}
				{:else if stageKind === 'forging'}
					{site.glyph} Forged by {site.short} · {Math.floor((fill && fill.status.kind === 'forging' ? fill.status.progress / element.need : 0) * 100)}% ·
					{eta(periodicManager.etaOf(siteId))}
				{:else}
					{const sourceKind = $derived(periodicManager.statuses[siteId].kind)}
					{sourceKind === 'idle' ? 'Its source is idle' : sourceKind === 'full' ? 'Its source is full' : "Can't start yet"}
				{/if}
			</p>
		</div>
	</div>

	{#if stageKind === 'ready'}
		<div class={['mt-3 flex flex-wrap gap-1.5 text-xs', stacked && 'justify-center']}>
			{@render costPills(false)}
		</div>
		{#if periodicManager.tuned && element.lines.length}
			<div class={['mt-3 flex', stacked && 'justify-center']}>
				<TuningStrip {element} />
			</div>
		{/if}
	{:else if stageKind === 'forging'}
		<div class={['mt-3 flex flex-col gap-2', stacked ? 'items-center' : 'items-start']}>
			{#if table.hasForged}
				{@render studyBlock(table, siteId, `Speed up ${speedUp(siteId)}`)}
			{/if}
			<div class="flex flex-wrap items-center gap-1.5 text-xs text-white/45">
				Reading costs
				{@render costPills(true)}
			</div>
		</div>
	{:else if stageKind === 'waiting'}
		{const status = $derived(periodicManager.statuses[siteId])}
		{#if status.kind === 'full'}
			<div class={['mt-3 flex flex-col gap-1.5', stacked ? 'items-center' : 'items-start']}>
				<p class="text-xs text-amber-200/90">{fullText(status.unread)}</p>
				{@render unreadButtons(table, status.unread)}
			</div>
		{:else if status.kind === 'waiting' || status.kind === 'idle'}
			<div class={['mt-3 flex flex-col gap-1.5', stacked ? 'items-center' : 'items-start']}>
				{#if status.kind === 'idle'}
					{@render assignControl(table, siteId)}
				{/if}
				{#if status.missing.length || status.object}
					{@render needs(table, status)}
				{/if}
			</div>
		{/if}
	{/if}

	<div class={['mt-3 flex flex-col gap-1 text-xs', stacked ? 'items-center' : 'items-start']}>
		{#if stageKind !== 'identified'}
			<span
				class="flex items-center gap-1"
				style:color={info.color}
			>
				<StatIcon
					size={13}
					{stat}
				/>
				{bonusText(element)}
			</span>
		{:else if element.lines.length}
			<span class="flex items-center gap-2 text-white/60">
				Glows
				{#each LIGHTS as [color] (color)}
					{#if lamp[color] > 0}
						<span class="flex items-center gap-1">
							<span
								class="size-1.5 rounded-full"
								style:background={LIGHT_HEX[color]}
							></span>
							+{rateText((lamp[color] / LAMP_PAYBACK_SECONDS) * gameManager.lightGain[color])}/s
						</span>
					{/if}
				{/each}
			</span>
		{/if}
		{#each elementGenerators(element.z) as type (type)}
			{const Icon = $derived(ICONS[GENERATOR_ICON_NAMES[type]])}
			<span class={['flex items-center gap-1', stageKind === 'identified' ? 'text-white/80' : 'text-white/40']}>
				<Icon
					color="currentColor"
					size={13}
				/>
				+{ELEMENT_GENERATOR_PERCENT}% {GENERATORS[type].name} output
			</span>
		{/each}
		<span
			class={['flex max-w-60 flex-wrap gap-1', stacked && 'justify-center']}
			data-hint="table-family"
			title="{info.name}, a full family ×{SET_BONUS}"
		>
			{#each family as member (member.z)}
				<span
					class="size-1.5 rounded-full"
					style:background={periodicManager.identifiedSet.has(member.z) ? info.color : 'rgb(255 255 255 / 0.12)'}
					title={member.name}
				></span>
			{/each}
		</span>
	</div>

	<p class={['mt-3 text-sm leading-snug text-white/70', stacked && 'text-center']}>{lore.fact}</p>
	<div class="mt-3 flex items-center justify-between gap-2">
		<button
			class="rounded-full bg-white/6 px-2 py-0.5 text-xs transition-colors hover:bg-white/12"
			onclick={() => {
				table.showSite(siteId);
				table.locate(siteId);
			}}
			style:color={site.color}
			title="Open its source"
		>
			{site.glyph} from {site.name}
		</button>
		{#if table.found}
			<button
				class="flex items-center gap-1 text-[11px] font-semibold tracking-wider text-white/40 uppercase hover:text-white/70"
				onclick={() => (scienceOpen = !scienceOpen)}
				in:revealIn
			>
				<ChevronDown
					class={['transition-transform', scienceOpen && 'rotate-180']}
					size={12}
				/>
				Science
			</button>
		{/if}
	</div>
	{#if table.found && scienceOpen}
		<div class="mt-2 space-y-3 text-left text-xs">
			{#if !element.lines.length}
				<p class="rounded bg-[#0b0f1c] px-2 py-1.5 text-white/50">No lab has ever seen its light: it was identified by how it decays, so it costs Decay events.</p>
			{:else}
				<div>
					<div class="relative h-6 overflow-hidden rounded bg-[#0b0f1c]">
						<span
							class={['absolute inset-0', stageKind !== 'identified' && 'opacity-30']}
							style:background-image={spectrumGradient(element.lines)}
						></span>
					</div>
					<div class="relative h-3.5 text-[9px] text-white/35">
						{#each [400, 500, 600, 700] as nm (nm)}
							<span
								class="absolute -translate-x-1/2"
								style:left="{lineX(nm)}%"
							>
								{nm} nm
							</span>
						{/each}
					</div>
				</div>
			{/if}
			<p class="flex flex-wrap gap-x-3 text-[10px]">
				{#each element.origin as [id, share] (id)}
					<span style:color={SITES[id].color}>{SITES[id].glyph} {share < 0.01 ? '<1' : Math.round(share * 100)}% {SITES[id].name}</span>
				{/each}
			</p>
			<p class="font-mono text-white/70">{reactionOf(element)}</p>
			<p class="text-white/45">{lore.discovery}</p>
		</div>
	{/if}
{/if}
