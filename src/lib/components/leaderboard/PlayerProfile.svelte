<script lang="ts">
	import { bannerOf } from '#components/leaderboard/bannerOf.js';
	import ProfileHeader from '#components/leaderboard/ProfileHeader.svelte';
	import ProfileStats from '#components/leaderboard/ProfileStats.svelte';
	import Value from '#components/ui/Value.svelte';
	import { CurrenciesTypes } from '#data/currencies.js';
	import { profileCounts } from '#helpers/profileCounts.js';
	import type { LeaderboardEntry, PublicProfile } from '#lib/types/leaderboard.js';
	import { leaderboard } from '#stores/leaderboard.svelte.js';
	import { ui } from '#stores/ui.svelte.js';
	import { Pencil } from '@lucide/svelte';

	interface Props {
		entry: LeaderboardEntry;
	}

	let { entry }: Props = $props();

	async function loadProfile(userId: string | undefined): Promise<PublicProfile | null> {
		if (!userId) return null;
		const response = await fetch(`/api/profile/${userId}`);
		if (!response.ok) throw new Error('Failed to load profile');
		return response.json();
	}

	/** A primitive, so a leaderboard refresh handing over a fresh entry object never refetches the same player. */
	const userId = $derived(entry.userId);
	const request = $derived(loadProfile(userId));
</script>

<div class="flex flex-col gap-4">
	<ProfileHeader banner={bannerOf(entry)} {entry} joinedAt={request.then(profile => profile?.joinedAt, () => null)} percentile={leaderboard.percentile(entry.rank)}>
		<Value currency={CurrenciesTypes.ATOMS} value={entry.atoms} />
	</ProfileHeader>
	{#if entry.self}
		<button
			class="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-black/20 p-3 text-sm font-semibold text-white/70 transition-colors hover:bg-white/5 hover:text-white"
			onclick={() => ui.openSettings('profile')}
		>
			<Pencil size={16} />
			Edit your profile
		</button>
	{/if}

	{#await request}
		<div class="grid grid-cols-2 gap-3 md:grid-cols-3" aria-busy="true" aria-label="Loading profile" role="status">
			{#each { length: 6 }, index (index)}
				<div class="h-15 animate-pulse rounded-xl bg-white/5"></div>
			{/each}
		</div>
	{:then profile}
		{#if profile?.stats}
			<ProfileStats counts={profileCounts(profile.stats)} stats={profile.stats} />
		{:else if profile}
			<p class="rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-white/50">This player has no cloud save yet, so their stats stay private until they upload one.</p>
		{/if}
	{:catch}
		<p class="rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-white/50">Couldn't load this profile, try again in a moment.</p>
	{/await}
</div>
