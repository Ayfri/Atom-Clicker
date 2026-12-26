<script lang="ts">
	import { browser, dev } from '$app/env';
	import { beforeNavigate } from '$app/navigation';
	import { page, updated } from '$app/state';
	import SignInWelcome from '#components/layout/SignInWelcome.svelte';
	import PrestigeAnimation from '#components/prestige/PrestigeAnimation.svelte';
	import Hints from '#components/tutorial/Hints.svelte';
	import TooltipPortal from '#components/ui/TooltipPortal.svelte';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { perfTracker } from '#helpers/perf/perfTracker.js';
	import { changelog } from '#stores/changelog.svelte.js';
	import { prestigeStore } from '#stores/prestige.svelte.js';
	import { supabaseAuth } from '#stores/supabaseAuth.svelte.js';
	import { toastStore } from '#stores/toasts.svelte.js';
	import { LoaderCircle } from '@lucide/svelte';
	import { onMount, type Snippet } from 'svelte';
	import { fade } from 'svelte/transition';

	interface Props {
		children?: Snippet;
	}

	let { children }: Props = $props();

	/** The benchmark analysis tool stands alone, none of the in-game overlays belong there. */
	const isStandalone = $derived(page.url.pathname.startsWith('/benchmark'));

	let mounted = $state(false);
	let updatePromptShown = false;

	onMount(() => (mounted = true));

	/** The old build's chunks are gone from Cloudflare, so a client-side navigation would hit a dead import. */
	beforeNavigate(navigation => {
		if (navigation.shallow) return;

		if (updated.current && navigation.to?.url) {
			navigation.cancel();
			location.href = navigation.to.url.href;
		}
	});

	/** Nothing the player did starts it (One Tap, login popup), so an incident that follows names it. */
	$effect(() => {
		if (supabaseAuth.welcome) perfTracker.action('auth:welcome');
	});

	$effect(() => {
		if (!updated.current || updatePromptShown) return;
		updatePromptShown = true;
		void promptReload();
	});

	/** An old build can't submit its score, so with the update news turned off the prompt stays and only loses the name of the update. */
	async function promptReload() {
		const bigUpdate = gameManager.settings.gameplay.updateNews ? await changelog.waitingBigUpdate() : null;
		toastStore.info({
			action: () => location.reload(),
			actionLabel: 'Reload',
			duration: 0,
			message: bigUpdate ? 'A big update is waiting. Reload to play it, your progress is saved.' : 'Reload to get the latest version, your progress is saved.',
			title: bigUpdate ?? 'New Version Available',
		});
		if (bigUpdate) await changelog.notifyBigUpdate(bigUpdate);
	}
</script>

<!-- The server-rendered loading shell stays over the app until it mounts, then fades out instead of vanishing. -->
{#if !mounted}
	<div class="fixed inset-0 z-100 flex flex-col items-center justify-center gap-4 bg-page px-6 text-center" out:fade={{ duration: 250 }}>
		<h1 class="text-4xl font-bold">Atom Clicker</h1>
		<p class="max-w-xl text-slate-300">
			A free incremental game. Click atoms, buy generators and upgrades, prestige through protons, electrons and photons, and climb the
			leaderboard.
		</p>
		<LoaderCircle
			size={64}
			class="loading-action rotate-115"
		/>
		<!-- Also the only links to these pages for the crawlers that run no script. -->
		<noscript>
			<p>
				Atom Clicker needs JavaScript enabled to run. You can still read the <a class="underline" href="/guide">guide</a> and the
				<a class="underline" href="/changelog">changelog</a>.
			</p>
		</noscript>
	</div>
{/if}
{#if browser}
	<PrestigeAnimation
		animation={prestigeStore.animation}
		onComplete={() => (prestigeStore.animation = null)}
	/>
	{@render children?.()}
	{#if !isStandalone}
		{#if dev}
			<!-- Lazy so the panel and its tabs stay out of the game chunk. -->
			{#await import('#components/system/devtools/DevToolsPanel.svelte') then { default: DevToolsPanel }}
				<DevToolsPanel />
			{/await}
		{/if}
		<Hints />
		<!-- The redirect flow plays its own welcome on /callback. Above the modals (z-50), click-through so it never blocks a tap. -->
		{#if supabaseAuth.welcome && page.url.pathname !== '/callback'}
			{#key supabaseAuth.welcome}
				<div class="pointer-events-none fixed inset-0 z-60 grid place-items-center" role="status">
					<SignInWelcome
						avatar={supabaseAuth.avatarUrl}
						isNew={supabaseAuth.welcome.isNew}
						name={supabaseAuth.displayName ?? 'scientist'}
						onEnd={() => (supabaseAuth.welcome = null)}
					/>
				</div>
			{/key}
		{/if}
	{/if}
	<TooltipPortal />
{/if}

<style>
	:global(.loading-action) {
		animation: spin 1.25s cubic-bezier(0.75, 0.97, 0.25, 0.03) infinite;
	}

	@keyframes spin {
		0% {
			rotate: 0deg;
		}
		100% {
			rotate: 360deg;
		}
	}
</style>
