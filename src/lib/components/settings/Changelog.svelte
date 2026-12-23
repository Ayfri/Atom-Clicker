<script lang="ts">
	import NotifyButton from '#components/settings/NotifyButton.svelte';
	import ReleaseNotes from '#components/settings/ReleaseNotes.svelte';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { parseChangelog, type Release } from '#lib/changelog.js';
	import { changelog } from '#stores/changelog.svelte.js';
	import { ChevronDown } from '@lucide/svelte';
	import { onMount } from 'svelte';

	/** Releases shown before the "older updates" button. */
	const SHOWN_RELEASES = 5;
	const relativeFormat = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

	let releases = $state.raw<Release[]>([]);
	let showAll = $state(false);
	const latest = $derived(releases.find(release => release.date));

	function ago(date: Date): string {
		const days = Math.round((date.getTime() - Date.now()) / 86_400_000);
		if (days > -7) return relativeFormat.format(days, 'day');
		if (days > -60) return relativeFormat.format(Math.round(days / 7), 'week');
		if (days > -365) return relativeFormat.format(Math.round(days / 30), 'month');
		return relativeFormat.format(Math.round(days / 365), 'year');
	}

	onMount(async () => {
		gameManager.unlockAchievement('changelog_modal_opener');
		changelog.markSeen();
		try {
			releases = parseChangelog(await (await fetch('/Changelog.md')).text());
		} catch (error) {
			console.error('Failed to load changelog:', error);
		}
	});
</script>

<div class="mx-auto flex max-w-3xl flex-col divide-y divide-white/10">
	{#each showAll ? releases : releases.slice(0, SHOWN_RELEASES) as release (release.title)}
		<ReleaseNotes latest={release === latest} note={release.date ? ago(release.date) : 'Next update'} {release}>
			{#if release === releases[0] && (changelog.notifications === 'default' || changelog.promptMissed) && gameManager.settings.gameplay.updateNews}
				<div class="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-2 self-center"><NotifyButton /></div>
			{/if}
		</ReleaseNotes>
	{/each}

	{#if !showAll && releases.length > SHOWN_RELEASES}
		<button class="flex items-center justify-center gap-2 py-4 text-sm font-medium text-white/50 transition-colors hover:text-white" onclick={() => (showAll = true)}>
			Show {releases.length - SHOWN_RELEASES} older updates
			<ChevronDown size={16} />
		</button>
	{/if}
</div>
