<script lang="ts">
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { ui } from '#stores/ui.svelte.js';
	import type { CosmosScene } from '#lib/cosmos/CosmosScene.svelte.js';
	import { onMount } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade, fly } from 'svelte/transition';

	interface Props {
		scene: CosmosScene;
	}

	const { scene }: Props = $props();

	/** Where each part starts, in ms: the camera flies first, the parts appear one after the other, then the card replaces the caption. */
	const AT = { caption: 1600, final: 6200, reveal: 1400, revealed: 4400 } as const;
	const REVEAL_STEP_MS = 50;

	const reduced = prefersReducedMotion.current;

	let final = $state(reduced);
	let leaving = false;
	let openButton = $state<HTMLButtonElement>();
	let ticker: ReturnType<typeof setInterval> | undefined;
	let timers: ReturnType<typeof setTimeout>[] = [];

	$effect(() => {
		if (final) openButton?.focus({ preventScroll: true });
	});

	function stop() {
		for (const timer of timers) clearTimeout(timer);
		timers = [];
		clearInterval(ticker);
	}

	onMount(() => {
		/** The scene only gets the ship now, so nothing of the shipyard shows before the presentation. */
		scene.setShip(galaxyManager.progress);
		scene.revealShip(reduced ? 1 : 0);
		scene.focusShip();

		if (!reduced) {
			timers.push(
				setTimeout(() => {
					const start = performance.now();
					ticker = setInterval(() => {
						const share = Math.min(1, (performance.now() - start) / (AT.revealed - AT.reveal));
						scene.revealShip(share);
						if (share === 1) clearInterval(ticker);
					}, REVEAL_STEP_MS);
				}, AT.reveal),
				setTimeout(settle, AT.final),
			);
		}

		/** A save load or the Table opening mid-play leaves `introSeen` false, so it plays again: the Cosmos hides or shows the ship by that flag. */
		return stop;
	});

	function settle() {
		stop();
		scene.revealShip(1);
		final = true;
	}

	function end(panel: boolean) {
		if (leaving) return;
		leaving = true;
		stop();
		galaxyManager.introSeen = true;
		scene.revealShip(1);
		if (panel) realmManager.cosmosPanel = 'ship';
		else scene.leaveShip();
		realmManager.shipIntroPlaying = false;
	}
</script>

<svelte:window
	onkeydown={event => {
		if (event.key !== 'Escape' || ui.activeModal !== null) return;
		if (final) end(false);
		else settle();
	}}
/>

<!-- Covers the scene so a tap or a drag can't break the camera's flight, the ship is only shown. -->
<div
	class="absolute inset-0 z-30 text-white select-none"
	aria-label="The Shipyard"
	aria-modal="true"
	role="dialog"
>
	{#if final}
		<section
			class="absolute inset-x-3 bottom-[calc(var(--cosmos-dock-height)+0.75rem)] mx-auto flex max-w-sm flex-col items-center gap-3 rounded-xl bg-cosmos-hud/95 p-5 text-center shadow-2xl ring-1 ring-white/10"
			in:fly|global={{ duration: reduced ? 0 : 500, y: 24 }}
		>
			<h2 class="text-2xl font-black tracking-tight text-[#cfe8ff]">The Shipyard</h2>
			<p class="text-sm text-white/70">Every element you identify becomes a part of a starship. Build them all and it carries you to another star.</p>
			<div class="mt-1 flex w-full flex-col items-center gap-1">
				<button
					bind:this={openButton}
					class="min-h-11 w-full rounded-xl bg-accent-500 px-5 font-bold text-white shadow-[0_0_20px_rgb(74_144_226/0.35)] transition-colors hover:bg-accent-400"
					onclick={() => end(true)}
					type="button"
				>
					Open the shipyard
				</button>
				<button
					class="min-h-11 rounded-xl px-4 text-sm text-white/60 transition-colors hover:text-white"
					onclick={() => end(false)}
					type="button"
				>
					Later
				</button>
			</div>
		</section>
	{:else}
		<p
			class="absolute inset-x-6 bottom-[calc(var(--cosmos-dock-height)+4rem)] text-center text-sm text-white/80 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]"
			in:fade|global={{ delay: AT.caption, duration: 700 }}
			out:fade|global={{ duration: 250 }}
		>
			A shipyard has opened in orbit.
		</p>
		<button
			class="absolute bottom-[calc(var(--cosmos-dock-height)+0.5rem)] left-1/2 min-h-11 -translate-x-1/2 px-3 text-sm text-white/50 transition-colors hover:text-white"
			onclick={settle}
			type="button"
		>
			Skip
		</button>
	{/if}
</div>
