<script lang="ts">
	import { assignControl, cosmosButton, needs, studyBlock, unreadButtons } from '#components/cosmos/periodic/ForgeControls.svelte';
	import SourceArt from '#components/cosmos/periodic/SourceArt.svelte';
	import type { TableState } from '#components/cosmos/periodic/tableState.svelte.js';
	import { eta, fullText, studyGains } from '#components/cosmos/periodic/tableText.js';
	import { ELEMENTS, FAMILIES } from '#data/elements.js';
	import { CHAINS, DECAY_SITES, MAX_UNREAD, SITES, type SiteId } from '#data/sites.js';
	import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { periodicManager, type SiteStatus } from '#helpers/managers/PeriodicManager.svelte.js';

	interface Props {
		id: SiteId;
		table: TableState;
	}

	type ChipKind = 'forged' | 'forging' | 'later' | 'waiting';

	let { id, table }: Props = $props();

	const site = $derived(SITES[id]);
	const status = $derived(periodicManager.statuses[id]);
	const level = $derived(periodicManager.forge(id).level);
	const steps = $derived(CHAINS[id].steps);

	/** The Starlight button only exists once something is forged, and for a source that forges or pays Decay events. */
	const canStudy = (kind: SiteStatus['kind']) => table.hasForged && (kind === 'forging' || kind === 'full' || (kind !== 'locked' && DECAY_SITES.includes(id)));

	function chipKind(z: number): ChipKind {
		if (periodicManager.forged.has(z)) return 'forged';
		if (!('z' in status) || status.z !== z) return 'later';
		return status.kind === 'forging' ? 'forging' : 'waiting';
	}
</script>

<div class="flex items-center gap-3">
	<SourceArt
		class={status.kind === 'locked' ? 'size-20 shrink-0 opacity-40 grayscale' : 'size-20 shrink-0'}
		{id}
	/>
	<div class="min-w-0">
		<h2
			class="text-xl leading-tight font-black"
			style:color={status.kind === 'locked' ? undefined : site.color}
		>
			{site.name}
		</h2>
		<p class="text-xs text-white/45">{steps.filter(z => periodicManager.forged.has(z)).length}/{steps.length} elements forged</p>
	</div>
</div>
<p class="mt-3 text-sm leading-snug text-white/70">{site.blurb}</p>
<div class="mt-3 flex flex-col items-start gap-1.5">
	{#if status.kind === 'forging'}
		<p
			class="text-sm font-bold"
			style:color={site.color}
		>
			{site.glyph} Forging {ELEMENTS[status.z - 1].name} · {Math.floor((status.progress / ELEMENTS[status.z - 1].need) * 100)}% · {eta(periodicManager.etaOf(id))}
		</p>
	{:else if status.kind === 'full'}
		<p class="text-sm text-amber-200/90">{fullText(status.unread)}</p>
		{@render unreadButtons(table, status.unread)}
	{:else if status.kind === 'waiting'}
		{@render needs(table, status)}
	{:else if status.kind === 'idle'}
		{const unread = $derived(periodicManager.unreadOf(id))}
		<p class="text-sm text-white/60">Idle, next is {ELEMENTS[status.z - 1].name}</p>
		{#if unread.length >= MAX_UNREAD}
			<p class="text-sm text-amber-200/90">Full: {fullText(unread)}</p>
			{@render unreadButtons(table, unread)}
		{/if}
		{#if status.missing.length || status.object}
			{@render needs(table, status)}
		{/if}
	{:else if status.kind === 'done'}
		<p class="text-sm text-white/45">Complete</p>
	{:else}
		<p class="text-sm text-white/60">{site.gate}</p>
		{#if site.object}
			{@render cosmosButton(table, 'Open the Cosmos')}
		{/if}
	{/if}
	<!-- The objects live in the Solar System's sky, a ship parked at another star shows its own. -->
	{#if site.object && galaxyManager.visiting === null && cosmosManager.unlocked && cosmosManager.discovered.includes(site.object)}
		{@render cosmosButton(table, 'Show in the Cosmos', site.object)}
	{/if}
</div>
{#if status.kind === 'idle'}
	<div class="mt-3 flex flex-col items-start gap-1.5">
		{@render assignControl(table, id)}
	</div>
{:else if status.kind === 'forging' || status.kind === 'full' || status.kind === 'waiting'}
	<button
		class="mt-3 inline-flex min-h-8 max-w-full items-center justify-center rounded-full bg-white/10 px-4 text-center text-xs font-bold whitespace-nowrap transition-colors hover:bg-white/15 self-start"
		onclick={() => periodicManager.release(id)}
	>
		Stop
	</button>
{/if}
<div class="mt-3 flex flex-wrap gap-0.5">
	{#each steps as z (z)}
		{const kind = $derived(chipKind(z))}
		{const member = $derived(ELEMENTS[z - 1])}
		<button
			class={[
				'flex h-6 min-w-6 items-center justify-center gap-0.5 rounded px-1 text-[11px] font-black transition-colors',
				kind === 'later' ? 'text-white/20' : 'cursor-pointer hover:bg-white/10',
				kind === 'waiting' && 'text-white/40',
			]}
			style:color={kind === 'forged' ? FAMILIES[member.family].color : kind === 'forging' ? site.color : undefined}
			disabled={kind === 'later'}
			onclick={() => table.select(z)}
			title={member.name}
		>
			{member.symbol}
			{#if kind === 'forging' && status.kind === 'forging'}
				<span class="text-[9px] font-semibold tabular-nums opacity-70">{Math.floor((status.progress / member.need) * 100)}%</span>
			{/if}
		</button>
	{/each}
</div>
{#if status.kind !== 'locked'}
	<div class="mt-3">
		{#if canStudy(status.kind)}
			{@render studyBlock(table, id, studyGains(id, status.kind))}
		{:else}
			<p class="text-xs text-white/45">Study · Lv {level}</p>
		{/if}
	</div>
{/if}
