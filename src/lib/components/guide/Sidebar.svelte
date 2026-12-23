<script lang="ts">
	import { page } from '$app/state';
	import GuideIcon from '#components/guide/GuideIcon.svelte';
	import { GUIDE_CHAPTERS, GUIDE_CURRENCIES } from '#data/guide.js';
	import type { IconName } from '#data/iconNames.js';
	import { ChevronDown } from '@lucide/svelte';

	interface Entry {
		color?: string;
		href: string;
		icon?: IconName;
		label: string;
	}

	const chapters = (late: boolean): Entry[] =>
		GUIDE_CHAPTERS.filter(chapter => !!chapter.late === late).map(({ slug, title }) => ({ href: `/guide/${slug}`, label: title }));
	const currencies = (late: boolean): Entry[] =>
		GUIDE_CURRENCIES.filter(currency => !!currency.late === late).map(({ color, icon, name, slug }) => ({ color, href: `/guide/currencies/${slug}`, icon, label: name }));

	const lateEntries = [...chapters(true), ...currencies(true)];
	/** The late game opens by itself only for a reader who is already in it. */
	const inLateGame = $derived(lateEntries.some(({ href }) => href === page.url.pathname));
</script>

{#snippet group(entries: Entry[])}
	<ul>
		{#each entries as { color, href, icon, label } (href)}
			{const current = $derived(page.url.pathname === href)}
			<li>
				<a
					aria-current={current ? 'page' : undefined}
					class={[
						'group/entry flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors lg:py-1.5',
						current ? 'bg-accent-700/60 font-semibold text-white' : 'text-white/65 hover:bg-white/5 hover:text-white',
					]}
					{href}
				>
					{#if icon}
						<!-- A column of colored icons draws more attention than the text, so only the page being read keeps its color. -->
						<GuideIcon class={['transition-[filter,opacity]', !current && 'opacity-50 grayscale group-hover/entry:opacity-100 group-hover/entry:grayscale-0']} {color} name={icon} size={16} />
					{/if}
					{label}
				</a>
			</li>
		{/each}
	</ul>
{/snippet}

<nav aria-label="Guide" class="flex flex-col gap-5">
	<div>
		<h2 class="mb-1.5 px-2.5 text-xs font-bold tracking-wide text-white/40 uppercase">Chapters</h2>
		{@render group(chapters(false))}
	</div>
	<div>
		<h2 class="mb-1.5 px-2.5 text-xs font-bold tracking-wide text-white/40 uppercase">Currencies</h2>
		{@render group(currencies(false))}
	</div>
	<details class="group/late" open={inLateGame}>
		<summary class="mb-1.5 flex cursor-pointer list-none items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-bold tracking-wide text-white/40 uppercase transition-colors hover:text-white [&::-webkit-details-marker]:hidden">
			Late game, spoilers
			<ChevronDown aria-hidden="true" class="transition-transform group-open/late:rotate-180" size={14} />
		</summary>
		{@render group(lateEntries)}
	</details>
</nav>
