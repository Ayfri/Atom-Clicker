<script lang="ts">
	import ReleaseGroups from '#components/settings/ReleaseGroups.svelte';
	import { formatReleaseDate, type Release } from '#lib/changelog.js';
	import { Rocket } from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	interface Props {
		/** End of the heading line. */
		children?: Snippet;
		latest: boolean;
		/** Small text next to the date. */
		note?: string;
		release: Release;
	}

	let { children, latest, note, release }: Props = $props();
</script>

<section class="flex flex-col gap-4 py-6 first:pt-0">
	<header class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
		<h3 class={['font-semibold', release.date ? 'text-white' : 'text-accent']}>
			{release.date ? formatReleaseDate(release.date) : release.title}
		</h3>
		{#if note}<p class="text-xs text-white/40">{note}</p>{/if}
		{#if latest}
			<span class="rounded-full bg-accent/15 px-2 py-0.5 text-xs font-medium text-accent">Latest</span>
		{/if}
		{#if release.bigUpdate}
			<span class="flex items-center gap-1.5 self-center rounded-full bg-yellow-400/10 px-2.5 py-0.5 text-xs font-semibold text-yellow-300">
				<Rocket aria-hidden="true" size={13} />
				<span class="sr-only">Big update:</span>
				{release.bigUpdate}
			</span>
		{/if}
		{@render children?.()}
	</header>

	<ReleaseGroups groups={release.groups} />
</section>
