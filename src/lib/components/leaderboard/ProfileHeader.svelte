<script lang="ts">
	import LeaderboardBannerBackdrop from '#components/leaderboard/LeaderboardBannerBackdrop.svelte';
	import LevelChip from '#components/leaderboard/LevelChip.svelte';
	import { podiumColor } from '#components/leaderboard/podiumColor.js';
	import Avatar from '#components/ui/Avatar.svelte';
	import type { BannerDefinition } from '#data/quarkShop.js';
	import type { LeaderboardEntry } from '#lib/types/leaderboard.js';
	import type { Snippet } from 'svelte';

	interface Props {
		banner: BannerDefinition | undefined;
		/** The atoms of the player. */
		children: Snippet;
		entry: Pick<LeaderboardEntry, 'is_online' | 'lastSeen' | 'level' | 'picture' | 'rank' | 'username'>;
		/** Level of the heading, the page and the modal nest it differently. */
		heading?: 'h1' | 'h3';
		/** The game shows the header before the profile is loaded. */
		joinedAt: Promise<number | null | undefined> | number | null;
		percentile: number | null;
	}

	let { banner, children, entry, heading = 'h3', joinedAt, percentile }: Props = $props();

	const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });
	const relativeTime = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

	const metal = $derived(podiumColor(entry.rank));
	const lastSeen = $derived(relativeTime.format(Math.round((entry.lastSeen - Date.now()) / 86_400_000), 'day'));
</script>

<section class="relative overflow-hidden rounded-2xl border border-white/10 bg-black/30">
	<div class="relative isolate h-24 overflow-hidden bg-linear-to-br from-accent-600/40 to-black/40 sm:h-28">
		{#if banner}
			<LeaderboardBannerBackdrop {banner} />
		{/if}
	</div>
	<div class="relative -mt-10 flex flex-col items-center gap-3 px-4 pb-4 text-center sm:-mt-12 sm:flex-row sm:items-end sm:text-left">
		<span class="relative shrink-0 rounded-full ring-4 ring-accent-900" style:box-shadow={metal ? `0 0 0 7px ${metal}, 0 0 28px ${metal}80` : undefined}>
			<Avatar alt={entry.username} class="size-20 text-2xl sm:size-24" src={entry.picture} />
			{#if entry.is_online}
				<span class="absolute right-1 bottom-1 size-4 rounded-full bg-green-500 ring-3 ring-accent-900" aria-label="Online" role="img" title="Online"></span>
			{/if}
		</span>
		<div class="flex w-full min-w-0 flex-1 flex-col items-center gap-1 sm:items-start">
			<svelte:element this={heading} class="max-w-full truncate text-2xl font-bold text-white capitalize">{entry.username}</svelte:element>
			<p class="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm text-white/50 sm:justify-start">
				<LevelChip level={entry.level} />
				{#if entry.is_online}
					<span class="font-semibold text-green-400">Online now</span>
				{:else}
					<span>Seen {lastSeen}</span>
				{/if}
				{#await joinedAt then joined}
					{#if joined}
						<span>· Joined {dateFormat.format(joined)}</span>
					{/if}
				{/await}
			</p>
		</div>
		<div class="flex shrink-0 flex-col items-center leading-none sm:items-end">
			<span class="text-4xl font-black tabular-nums" style:color={metal ?? 'white'}>#{entry.rank}</span>
			{#if percentile}
				<span class="mt-1 text-xs font-semibold text-white/50">Top {percentile}%</span>
			{/if}
		</div>
	</div>
	<div class="flex items-center justify-between gap-3 border-t border-white/10 bg-black/20 px-4 py-3">
		<span class="text-xs font-semibold tracking-wider text-white/40 uppercase">Leaderboard score</span>
		<span class="text-lg font-bold text-accent-300 tabular-nums">{@render children()}</span>
	</div>
</section>
