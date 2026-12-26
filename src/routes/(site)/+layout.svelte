<script lang="ts">
	import { page } from '$app/state';
	import SiteFooter from '#components/guide/SiteFooter.svelte';
	import Atom from '#components/icons/Atom.svelte';
	import type { Snippet } from 'svelte';

	interface Props {
		children: Snippet;
	}

	let { children }: Props = $props();

	const LINKS = [
		{ href: '/guide', label: 'Guide' },
		{ href: '/leaderboard', label: 'Leaderboard' },
		{ href: '/changelog', label: 'Changelog' },
	] as const;

	const { pathname } = $derived(page.url);
	/** The guide and the changelog have a sidebar, the leaderboard is a single column that would be hard to read any wider. */
	const width = $derived(
		pathname.startsWith('/guide') ? 'max-w-7xl'
		: pathname === '/changelog' ? 'max-w-6xl'
		: 'max-w-4xl',
	);
</script>

<div class="flex min-h-dvh flex-col">
	<header class="sticky top-0 z-10 border-b border-white/10 bg-page">
		<div class={['mx-auto flex items-center gap-x-1 px-4 py-2 sm:gap-x-2', width]}>
			<!-- A full load, so the game always starts on the current build. -->
			<a aria-label="Atom Clicker" class="mr-auto flex items-center gap-2 py-2 font-bold text-white" data-sveltekit-reload href="/">
				<Atom size={24} />
				<span class="hidden sm:inline">Atom Clicker</span>
			</a>
			<nav aria-label="Pages" class="flex">
				{#each LINKS as { href, label } (href)}
					{const current = $derived(pathname === href)}
					{const inside = $derived(pathname.startsWith(href))}
					<a
						aria-current={current ? 'page' : undefined}
						class={['px-2 py-2.5 text-sm transition-colors hover:text-white', inside ? 'font-semibold text-white' : 'text-white/60']}
						{href}
					>
						{label}
					</a>
				{/each}
			</nav>
			<a class="rounded-lg bg-accent-600 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-accent-500" data-sveltekit-reload href="/">Play</a>
		</div>
	</header>

	<main class={['mx-auto w-full flex-1 px-4 py-8 **:select-text', width]}>
		{@render children()}
	</main>

	<SiteFooter />
</div>
