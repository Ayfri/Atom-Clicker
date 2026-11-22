<script lang="ts">
	import { dev } from '$app/env';
	import { NEARBY_STARS, type NearbyStar, starColor, starDistance, STARS_BY_ID } from '#data/stars.js';
	import { DRIVE, SUPPORTED_BY_HULL } from '#data/starship.js';
	import { Hyperspace } from '#helpers/canvas/Hyperspace.js';
	import { type MapStar, StarMap } from '#helpers/canvas/StarMap.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { perfTracker } from '#helpers/perf/perfTracker.js';
	import { ui } from '#stores/ui.svelte.js';
	import FlightPanel from '#components/cosmos/galaxy/FlightPanel.svelte';
	import StarSheet, { blocker } from '#components/cosmos/galaxy/StarSheet.svelte';
	import { X } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { prefersReducedMotion } from 'svelte/motion';
	import { MediaQuery } from 'svelte/reactivity';

	interface Props {
		onClose: () => void;
	}

	let { onClose }: Props = $props();

	const wide = new MediaQuery('(min-width: 768px)');

	let arrival = $state<string | null>(null);
	let hyperspace = $state.raw<Hyperspace>();
	let map = $state.raw<StarMap>();
	let phase = $state<'arrive' | 'depart' | null>(null);
	let selected = $state<string | null>(null);
	let sheetHeight = $state(0);

	/** The flight a run started from and the landing it answered: a change from these is what starts an animation, a mount never does. */
	let lastFlight = untrack(() => galaxyManager.flight);
	let lastLanded = untrack(() => galaxyManager.landed);
	let flightCanvas: HTMLCanvasElement | undefined;
	/** Under reduced motion the arrival run is skipped, so the map that replaces it fades in instead. */
	let fadeMapIn = false;

	/** The map gives way to the flight screen for the whole flight, and for the arrival run that follows it. */
	const showFlight = $derived(galaxyManager.flight !== null || phase !== null);

	function lookOf(star: NearbyStar): MapStar['look'] {
		if (star.id === 'sol') return 'home';
		if (!galaxyManager.charts.includes(star.id)) return 'grey';
		return SUPPORTED_BY_HULL.includes(star.kind) ? 'lit' : 'harsh';
	}

	/** A new array only when the measured stars change: the canvas skips its redraw while this identity holds. */
	const stars = $derived(
		NEARBY_STARS.map((star): MapStar => {
			const look = lookOf(star);
			return { color: starColor(star), id: star.id, label: look === 'grey' ? null : star.name, look, position: star.position };
		}),
	);
	const pickable = $derived(stars.filter(star => star.look !== 'grey'));

	const mount: Attachment<HTMLCanvasElement> = canvas => {
		const instance = untrack(() => new StarMap(canvas, id => (selected = id)));
		if (fadeMapIn) canvas.animate([{ opacity: 0 }, { opacity: 1 }], 400);
		fadeMapIn = false;
		map = instance;
		return () => {
			instance.destroy();
			map = undefined;
		};
	};

	const mountHyperspace: Attachment<HTMLCanvasElement> = canvas => {
		const instance = untrack(() => new Hyperspace(canvas));
		flightCanvas = canvas;
		hyperspace = instance;
		return () => {
			instance.destroy();
			flightCanvas = undefined;
			hyperspace = undefined;
		};
	};

	$effect(() => map?.setState({ reach: DRIVE.reach, selected, ship: galaxyManager.location, stars }));
	$effect(() => map?.setInset(wide.current || !selected ? 0 : sheetHeight + 12));

	/** Both run before the DOM updates: a landing clears the flight in the same tick, and the map must not flash between the two screens. */
	$effect.pre(() => {
		const flight = galaxyManager.flight;
		if (lastFlight === null && flight !== null) phase = 'depart';
		lastFlight = flight;
	});

	$effect.pre(() => {
		const landed = galaxyManager.landed;
		if (landed === lastLanded) return;
		lastLanded = landed;
		if (landed === null) return;
		arrival = landed.star;
		phase = 'arrive';
		perfTracker.action('galaxy:arrive');
	});

	$effect(() => {
		const instance = hyperspace;
		const kind = phase;
		if (!instance) return;
		untrack(() => {
			const color = starColor(STARS_BY_ID[galaxyManager.flight?.to ?? arrival ?? galaxyManager.location]);
			if (kind === null) {
				instance.still(color);
				return;
			}
			if (prefersReducedMotion.current) flightCanvas?.animate([{ opacity: 0 }, { opacity: 1 }], 400);
			instance.play(kind, color, () => {
				phase = null;
				if (kind !== 'arrive') return;
				selected = arrival;
				fadeMapIn = prefersReducedMotion.current;
			});
		});
	});

	$effect(() => hyperspace?.setActive(!realmManager.tableOpen && ui.activeModal === null));

	/** Dev only: the DevTools replay a run on this panel, with or without a flight. The tools load lazily so players never fetch them. */
	$effect(() => {
		if (!dev) return;
		let disposed = false;
		let release: (() => void) | undefined;
		import('#lib/cosmos/devTools.svelte.js').then(({ cosmosDev }) => {
			if (disposed) return;
			cosmosDev.hyperspace = kind => (phase = kind);
			release = () => (cosmosDev.hyperspace = null);
		});
		return () => {
			disposed = true;
			release?.();
		};
	});
</script>

<!-- Captured, so a modal that closes on this same Escape is still seen as open: the key closes one layer at a time. -->
<svelte:window
	onkeydowncapture={event => {
		if (event.key !== 'Escape' || ui.activeModal !== null || realmManager.tableOpen) return;
		if (selected && !showFlight) selected = null;
		else onClose();
	}}
/>

<section
	class="absolute inset-0 z-30 flex flex-col bg-cosmos-sky pb-(--cosmos-dock-height)"
	aria-label="Star map"
>
	<header
		class="flex items-start gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] [text-shadow:0_1px_3px_rgb(0_0_0/0.8)] sm:p-4 sm:pt-[max(1rem,env(safe-area-inset-top))]"
	>
		<div class="min-w-0 flex-1">
			<h2 class="text-lg font-bold">Star map</h2>
			<p class="text-xs text-white/50">{DRIVE.name} · reach {DRIVE.reach} ly</p>
			{#if !showFlight}
				<ul class="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-white/55">
					<li class="flex items-center gap-1"><span class="text-[#ffe9c4]" aria-hidden="true">✦</span> Calm</li>
					<li class="flex items-center gap-1"><span class="text-white/60" aria-hidden="true">◎</span> Too harsh</li>
					<li class="flex items-center gap-1"><span class="text-[#c8d6ff]/60" aria-hidden="true">•</span> Not measured</li>
				</ul>
			{/if}
		</div>
		<button
			class="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-white/60 transition-colors hover:bg-white/10 hover:text-white"
			aria-label="Close the map"
			onclick={onClose}
			type="button"
		>
			<X size={20} />
		</button>
	</header>

	<div class="relative min-h-0 flex-1">
		{#if showFlight}
			<canvas
				class="size-full"
				aria-hidden="true"
				{@attach mountHyperspace}
			></canvas>
		{:else}
			<canvas
				class="pointer-events-auto size-full touch-none"
				aria-hidden="true"
				{@attach mount}
			></canvas>

			<ul
				aria-label="Measured stars"
			>
				{#each pickable as star (star.id)}
					<li>
						<button
							class="sr-only z-30 rounded-lg bg-cosmos-hud px-3 py-2 text-sm font-semibold text-white ring-1 ring-white/20 focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:max-w-[calc(100%-1.5rem)]"
							onclick={() => (selected = star.id)}
							type="button"
						>
							{star.label}, {starDistance(galaxyManager.location, star.id).toFixed(1)} light-years from the ship, {blocker(star.id) || 'the ship can go there'}
						</button>
					</li>
				{/each}
			</ul>
		{/if}

		<div
			bind:offsetHeight={sheetHeight}
			class="pointer-events-none absolute inset-x-3 bottom-3 z-10 *:pointer-events-auto md:inset-x-auto md:bottom-6 md:left-4 md:w-96"
		>
			{#if galaxyManager.flight}
				<FlightPanel
					flight={galaxyManager.flight}
					now={gameManager.tickTime}
					{onClose}
				/>
			{:else if phase === 'arrive'}
				<p
					class="text-center text-sm text-white/70"
					aria-live="polite"
				>
					Arriving at {STARS_BY_ID[arrival ?? galaxyManager.location].name}
				</p>
			{:else if !showFlight}
				<div aria-live="polite">
					{#if selected}
						<StarSheet
							onClose={() => (selected = null)}
							starId={selected}
						/>
					{:else}
						<p class="text-center text-xs text-white/60 md:text-left">Tap a named star to see if the ship can reach it.</p>
					{/if}
				</div>
			{/if}
		</div>
	</div>
</section>
