<script lang="ts">
	import type { PageProps } from './$types';
	import GuideIcon from '#components/guide/GuideIcon.svelte';
	import LeaderboardBannerBackdrop from '#components/leaderboard/LeaderboardBannerBackdrop.svelte';
	import LevelChip from '#components/leaderboard/LevelChip.svelte';
	import { podiumColor } from '#components/leaderboard/podiumColor.js';
	import Avatar from '#components/ui/Avatar.svelte';
	import { formatRanked, RANKINGS, type RankingId } from '#data/rankings.js';
	import { formatNumberFull } from '#lib/utils.js';
	import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from '@lucide/svelte';

	let { data }: PageProps = $props();

	const { icon, label } = $derived(RANKINGS.find(({ id }) => id === data.sort)!);

	function hrefOf(sort: RankingId, { ascending = false, page = 1 } = {}): string {
		const query = new URLSearchParams();
		if (sort !== 'atoms') query.set('sort', sort);
		if (ascending) query.set('order', 'asc');
		if (page > 1) query.set('page', String(page));
		return query.size ? `/leaderboard?${query}` : '/leaderboard';
	}

	const pageHref = (page: number) => hrefOf(data.sort, { ascending: data.ascending, page });

	const PAGE_LINK = 'flex size-10 items-center justify-center rounded-lg text-sm tabular-nums transition-colors';
</script>

<h1 class="text-3xl font-bold text-white sm:text-4xl">Leaderboard</h1>
<p class="mt-2 text-white/60">
	{#if data.players.length}
		Ranks {data.players[0].rank} to {data.players[data.players.length - 1].rank} of {formatNumberFull(data.total)} players.
	{/if}
	Sign in from the game to join them.
</p>

<nav aria-label="Rank players by" class="my-6 flex flex-wrap gap-1">
	{#each RANKINGS as { icon, id, label } (id)}
		{const current = $derived(id === data.sort)}
		{const Arrow = $derived(data.ascending ? ArrowUp : ArrowDown)}
		<!-- The current one turns the order around. -->
		<a
			aria-current={current ? 'page' : undefined}
			class={['flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium transition-colors', current ? 'bg-accent-600 text-white' : 'bg-white/5 text-white/60 hover:bg-white/10 hover:text-white']}
			data-sveltekit-reset="false"
			href={hrefOf(id, { ascending: current && !data.ascending })}
			title={current ? (data.ascending ? 'Lowest first, show the highest first' : 'Highest first, show the lowest first') : undefined}
		>
			<GuideIcon color="currentColor" name={icon} size={16} />
			{label}
			{#if current}
				<Arrow aria-label={data.ascending ? 'Lowest first' : 'Highest first'} size={15} />
			{/if}
		</a>
	{/each}
</nav>

<!-- Its own rows rather than `LeaderboardRow`, which brings the whole game engine with it. -->
<ol class="flex flex-col gap-2">
	{#each data.players as player (player.id)}
		{const metal = $derived(podiumColor(player.rank))}
		<li>
			<a class="relative isolate flex items-center gap-3 overflow-hidden rounded-xl bg-black/25 p-3 transition-colors hover:bg-white/10 sm:px-4" href="/leaderboard/{player.id}" rel="nofollow">
				{#if player.banner}
					<LeaderboardBannerBackdrop banner={player.banner} />
				{/if}
				<span class="relative w-10 shrink-0 text-center text-lg font-black tabular-nums" style:color={metal ?? 'white'}>{player.rank}</span>
				<Avatar alt={player.username} class="relative size-10 text-sm" loading="lazy" src={player.picture} />
				<span class="relative flex min-w-0 flex-1 flex-col items-start gap-1">
					<span class="max-w-full truncate font-bold text-white capitalize">{player.username}</span>
					<LevelChip level={player.level} />
				</span>
				<span class="relative flex shrink-0 items-center gap-1.5 font-bold text-white tabular-nums">
					{formatRanked(data.sort, player.value)}
					<GuideIcon class="text-accent-300" name={icon} />
					<span class="sr-only">{label}</span>
				</span>
			</a>
		</li>
	{/each}
</ol>

{#if data.pages > 1}
	<nav aria-label="Leaderboard pages" class="mt-8 flex flex-wrap items-center justify-center gap-1">
		{#if data.current > 1}
			<a aria-label="Previous page" class="{PAGE_LINK} text-white/60 hover:bg-white/10 hover:text-white" href={pageHref(data.current - 1)}><ChevronLeft size={18} /></a>
		{/if}
		{#each { length: data.pages }, i}
			{const page = $derived(i + 1)}
			<a
				aria-current={page === data.current ? 'page' : undefined}
				aria-label="Page {page}"
				class={[PAGE_LINK, page === data.current ? 'bg-accent-600 font-bold text-white' : 'text-white/60 hover:bg-white/10 hover:text-white']}
				href={pageHref(page)}
			>
				{page}
			</a>
		{/each}
		{#if data.current < data.pages}
			<a aria-label="Next page" class="{PAGE_LINK} text-white/60 hover:bg-white/10 hover:text-white" href={pageHref(data.current + 1)}><ChevronRight size={18} /></a>
		{/if}
	</nav>
{/if}
