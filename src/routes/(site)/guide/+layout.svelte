<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import GuideIcon from '#components/guide/GuideIcon.svelte';
	import Sidebar from '#components/guide/Sidebar.svelte';
	import { GUIDE_CHAPTERS, GUIDE_CURRENCIES } from '#data/guide.js';
	import { SITE_URL } from '#lib/constants.js';
	import { ArrowLeft, ArrowRight, Menu } from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	interface Props {
		children: Snippet;
	}

	let { children }: Props = $props();

	const PAGES = [
		...GUIDE_CHAPTERS.map(({ icon, late, slug, title }) => ({ color: undefined, href: `/guide/${slug}`, icon, late, title })),
		...GUIDE_CURRENCIES.map(({ color, icon, late, name, slug }) => ({ color, href: `/guide/currencies/${slug}`, icon, late, title: name })),
	];

	/** -1 on the index, which has its own list of pages. */
	const index = $derived(PAGES.findIndex(({ href }) => page.url.pathname === href));
	const current = $derived(PAGES[index]);
	const previous = $derived(PAGES[index - 1]);
	const next = $derived(PAGES[index + 1]);

	/** The game keeps its late systems a surprise, so their names wait for the reader to go there. */
	const titleOf = (target: (typeof PAGES)[number]) => (target.late && !current.late ? 'Late game (spoilers)' : target.title);

	let menuOpen = $state(false);
	afterNavigate(() => (menuOpen = false));

	/** Google shows the path of the page in place of its address. */
	const breadcrumb = $derived(
		JSON.stringify({
			'@context': 'https://schema.org',
			'@type': 'BreadcrumbList',
			itemListElement: [
				{ '@type': 'ListItem', item: `${SITE_URL}/guide`, name: 'Guide', position: 1 },
				{ '@type': 'ListItem', name: current?.title, position: 2 },
			],
		}),
	);
</script>

<svelte:head>
	{#if current}
		{@html `<script type="application/ld+json">${breadcrumb}<\/script>`}
	{/if}
</svelte:head>

<div class="lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-8">
	<!-- Phones get the same list folded above the text. -->
	<details class="mb-6 rounded-xl bg-black/25 lg:hidden" bind:open={menuOpen}>
		<summary class="flex cursor-pointer list-none items-center gap-2.5 px-4 py-3 text-sm font-semibold text-white [&::-webkit-details-marker]:hidden">
			<Menu aria-hidden="true" size={18} />
			All pages
		</summary>
		<div class="px-2 pb-3"><Sidebar /></div>
	</details>
	<div class="hidden lg:block">
		<!-- The gutter keeps the room of the scrollbar, so the titles don't move when the late game unfolds. -->
		<div class="custom-scrollbar sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto pr-2 [scrollbar-gutter:stable]"><Sidebar /></div>
	</div>

	<div class="min-w-0">
		{#if current}
			<article class="guide leading-relaxed text-white/75">
				<h1 class="mb-6 flex items-center gap-3 text-3xl font-bold text-white sm:text-4xl">
					<GuideIcon class="text-accent-300" color={current.color} name={current.icon} size={40} />
					{current.title}
				</h1>
				{@render children()}
			</article>

			<nav aria-label="Previous and next page" class="mt-12 flex justify-between gap-4 border-t border-white/10 pt-6 text-sm">
				{#if previous}
					<a class="group flex flex-col gap-1 py-1" href={previous.href}>
						<span class="flex items-center gap-1 text-white/40"><ArrowLeft aria-hidden="true" size={14} /> Previous</span>
						<span class="font-semibold text-white/80 transition-colors group-hover:text-white">{titleOf(previous)}</span>
					</a>
				{/if}
				{#if next}
					<a class="group ml-auto flex flex-col items-end gap-1 py-1 text-right" href={next.href}>
						<span class="flex items-center gap-1 text-white/40">Next <ArrowRight aria-hidden="true" size={14} /></span>
						<span class="font-semibold text-white/80 transition-colors group-hover:text-white">{titleOf(next)}</span>
					</a>
				{/if}
			</nav>
		{:else}
			{@render children()}
		{/if}
	</div>
</div>

<style>
	.guide {
		& :global(:is(h2, p, ul:not(nav ul), ol)) {
			margin-bottom: 0.875rem;
		}

		& :global(h2) {
			color: white;
			font-size: 1.5rem;
			font-weight: 700;
			margin-top: 2.5rem;
			scroll-margin-top: 5rem;
		}

		& :global(strong) {
			color: white;
			font-weight: 600;
		}

		& :global(:is(ul, ol):not(.ways)) {
			display: flex;
			flex-direction: column;
			gap: 0.5rem;
			padding-left: 1.5rem;
		}

		& :global(ol:not(.ways)) {
			list-style: decimal;
		}

		& :global(ol:not(.ways) > li::marker) {
			color: rgb(255 255 255 / 0.4);
			font-weight: 600;
		}

		& :global(ul:not(.ways)) {
			list-style: disc;
		}

		& :global(:is(p, li) a:not(.cur)) {
			color: var(--color-accent-300);
			text-decoration: underline;
		}
	}
</style>
