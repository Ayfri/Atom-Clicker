<script lang="ts">
	import type { PageProps } from './$types';
	import Atom from '#components/icons/Atom.svelte';
	import { podiumColor } from '#components/leaderboard/podiumColor.js';
	import ProfileHeader from '#components/leaderboard/ProfileHeader.svelte';
	import ProfileStats from '#components/leaderboard/ProfileStats.svelte';
	import { formatRanked } from '#data/rankings.js';
	import { formatNumber } from '#lib/utils.js';
	import { ArrowLeft } from '@lucide/svelte';

	let { data }: PageProps = $props();
</script>

<a class="mb-3 inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-white/60 transition-colors hover:text-white" href="/leaderboard">
	<ArrowLeft aria-hidden="true" size={16} />
	Leaderboard
</a>

<div class="flex flex-col gap-4">
	<ProfileHeader banner={data.banner} entry={data.entry} heading="h1" joinedAt={data.joinedAt} percentile={data.percentile}>
		<span class="flex items-center gap-1">{formatNumber(data.atoms)} <Atom /> <span class="sr-only">Atoms</span></span>
	</ProfileHeader>

	<section class="rounded-2xl border border-white/10 bg-black/20 p-4">
		<h2 class="mb-3 text-xs font-semibold tracking-wider text-white/40 uppercase">Rankings</h2>
		<ul class="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
			{#each data.rankings as { id, label, rank, value } (id)}
				<li>
					<a class="flex items-baseline gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-white/5" href={id === 'atoms' ? '/leaderboard' : `/leaderboard?sort=${id}`}>
						<span class="text-lg font-black tabular-nums" style:color={podiumColor(rank) ?? 'white'}>#{rank}</span>
						<span class="flex min-w-0 flex-col">
							<span class="truncate text-sm text-white/80">{label}</span>
							<span class="truncate text-xs text-white/50 tabular-nums">{formatRanked(id, value)}</span>
						</span>
					</a>
				</li>
			{/each}
		</ul>
	</section>

	{#if data.profile}
		<ProfileStats counts={data.profile.counts} stats={data.profile.stats} />
	{:else}
		<p class="rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-white/50">This player has no cloud save yet, so their stats stay private until they upload one.</p>
	{/if}
</div>
