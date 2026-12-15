<script lang="ts">
	import { dev } from '$app/env';
	import { NEARBY_STARS, type NearbyStar, starColor, starDistance, STARS_BY_ID } from '#data/stars.js';
	import { Hyperspace } from '#helpers/canvas/Hyperspace.js';
	import { type MapStar, StarMap } from '#helpers/canvas/StarMap.js';
	import { cosmosFx } from '#helpers/cosmosFx.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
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
		/** The star whose scene is built behind the panel, null while one builds. A failed build counts as built, so an arrival never waits on it. */
		builtStar: string | null;
		onClose: () => void;
	}

	let { builtStar, onClose }: Props = $props();

	/** Fades between screens, so the map, the flight screen and the scene behind never cut into each other. */
	const FADE_MS = 400;
	/** The scene behind shrinks to `map` around its Sun (the map opens from it) or rushes to `flight` into the screen during a flight, and plays backwards over `exitMs`. */
	const SCENE_MOVE = { exitMs: 500, flight: 2.2, map: 0.15, openMs: 650 } as const;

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
	let fadeMapIn = false;
	/** Opened over the Cosmos overview, the view the panel moves away from and back to, and over a flight already under way. */
	const overScene = untrack(() => cosmosFx.scene?.mode === 'overview');
	const flying = untrack(() => galaxyManager.flight !== null);
	/**
	 * Where the scene showed the Sun when the map opened, in client px, null for a flight, without an overview or with the Sun off screen.
	 * A scene still growing back from the last panel is measured where it lands.
	 */
	const sun = untrack(() => {
		if (!overScene || flying) return null;
		for (const animation of cosmosFx.canvas?.getAnimations() ?? []) animation.finish();
		return cosmosFx.spot('sun') ?? null;
	});
	/** Only the first map opens from the Sun and only the first flight screen surges in, not the screens that follow them. */
	let openFromSun = sun !== null;
	let surgeIn = overScene && flying;
	/** The panel's fade out once `close` started it, cancelled if the panel goes another way first so it never closes a later one. */
	let exit: Animation | null = null;
	let panel: HTMLElement | undefined;
	let sceneMove: Animation | null = null;

	/** The map gives way to the flight screen for the whole flight, and for the arrival run that follows it. */
	const showFlight = $derived(galaxyManager.flight !== null || phase !== null);
	/**
	 * The drop out of warp waits for the destination's scene, which builds behind the panel once the ship lands: the warp cruises meanwhile,
	 * so the panel never opens on a scene still compiling. A boolean, so a scene rebuilt during the departure run never restarts it.
	 */
	const holding = $derived(phase === 'arrive' && builtStar !== (arrival ?? galaxyManager.location));

	function lookOf(star: NearbyStar): MapStar['look'] {
		if (star.id === 'sol') return 'home';
		if (!galaxyManager.charts.includes(star.id)) return 'grey';
		return galaxyManager.supportedKinds.includes(star.kind) ? 'lit' : 'harsh';
	}

	/** A new array only when the measured stars, the shields or a colony's progress change: the canvas skips its redraw while this identity holds. */
	const stars = $derived(
		NEARBY_STARS.map((star): MapStar => {
			const look = lookOf(star);
			const progress = galaxyManager.systemProgress(star.id);
			const named = look !== 'grey' || galaxyManager.measurable(star.id);
			const label = !named ? null : progress ? `${star.name} · ${progress.surveyed}/${progress.bodies}` : star.name;
			return { color: starColor(star), id: star.id, label, look, position: star.position, progress };
		}),
	);
	/** A star waiting to be measured is picked too, its sheet sells the measure. */
	const pickable = $derived(stars.filter(star => star.label !== null));

	const mount: Attachment<HTMLCanvasElement> = canvas => {
		/** Zooming in past the closest view goes back down into the Cosmos. */
		const instance = untrack(
			() =>
				new StarMap(
					canvas,
					id => (selected = id),
					() => close(),
				),
		);
		if (fadeMapIn) canvas.animate([{ opacity: 0 }, { opacity: 1 }], FADE_MS);
		if (openFromSun && sun) untrack(() => instance.openFrom(sun.x, sun.y));
		fadeMapIn = openFromSun = false;
		map = instance;
		return () => {
			instance.destroy();
			map = undefined;
		};
	};

	const mountHyperspace: Attachment<HTMLCanvasElement> = canvas => {
		const instance = untrack(() => new Hyperspace(canvas));
		canvas.animate([{ opacity: 0 }, { opacity: 1 }], FADE_MS);
		if (surgeIn) untrack(() => instance.surge());
		surgeIn = false;
		hyperspace = instance;
		return () => {
			instance.destroy();
			hyperspace = undefined;
		};
	};

	/**
	 * The panel fades in while the scene behind moves away (see `SCENE_MOVE`): the scene is paused, so only its last frame moves, on the
	 * compositor. A panel removed without `close` (the Cosmos closing) still brings the scene back.
	 */
	const openOverScene: Attachment<HTMLElement> = node =>
		untrack(() => {
			panel = node;
			node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: 'ease-out' });
			const scene = cosmosFx.canvas;
			if (!scene || !overScene || prefersReducedMotion.current) return () => exit?.cancel();
			const rect = scene.getBoundingClientRect();
			const transformOrigin = sun ? `${sun.x - rect.left}px ${sun.y - rect.top}px` : '50% 50%';
			const away = { opacity: 0, transform: `scale(${flying ? SCENE_MOVE.flight : SCENE_MOVE.map})`, transformOrigin };
			const home = { opacity: 1, transform: 'scale(1)', transformOrigin };
			const move = scene.animate([home, away], { duration: SCENE_MOVE.openMs, easing: 'cubic-bezier(0.55, 0, 0.75, 0.2)', fill: 'forwards' });
			sceneMove = move;
			return () => {
				exit?.cancel();
				move.cancel();
				if (!exit) scene.animate([away, home], { duration: SCENE_MOVE.exitMs, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' });
			};
		});

	/** Every way out of the panel, the dock's Map button included. It takes no input while it fades: a tap on Launch then would start a flight on a closing panel. */
	export function close() {
		if (exit) return;
		if (!panel || prefersReducedMotion.current) return onClose();
		panel.inert = true;
		hyperspace?.surge();
		if (sceneMove) {
			sceneMove.playbackRate = SCENE_MOVE.openMs / SCENE_MOVE.exitMs;
			sceneMove.reverse();
		}
		exit = panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: SCENE_MOVE.exitMs, easing: 'ease-in', fill: 'forwards' });
		exit.onfinish = onClose;
	}

	$effect(() => map?.setState({ reach: galaxyManager.drive.reach, selected, ship: galaxyManager.location, stars }));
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
		const held = holding;
		if (!instance) return;
		untrack(() => {
			const color = starColor(STARS_BY_ID[galaxyManager.flight?.to ?? arrival ?? galaxyManager.location]);
			/** Without a flight, the end of a run hands back to the map, which unmounts this canvas: nothing is left to cruise. */
			if (kind === null || held) {
				if (galaxyManager.flight || held) instance.cruise(color);
				return;
			}
			instance.play(kind, color, () => {
				/** Before `phase` clears: the map canvas would mount under the exit fade. The system the ship landed in is already behind the panel. */
				if (kind === 'arrive' && (arrival ?? galaxyManager.location) !== 'sol') return close();
				phase = null;
				if (kind !== 'arrive') return;
				selected = arrival;
				fadeMapIn = true;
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
		else close();
	}}
/>

<section
	class="absolute inset-0 z-30 flex flex-col bg-black pb-(--cosmos-dock-height)"
	aria-label="Star map"
	{@attach openOverScene}
>
	<!-- The header floats over the canvas, which fills the whole panel: a header in the flow cut the map off under a black band. -->
	<header
		class="pointer-events-none relative z-20 flex items-start gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] [text-shadow:0_1px_3px_rgb(0_0_0/0.8)] sm:p-4 sm:pt-[max(1rem,env(safe-area-inset-top))]"
	>
		<div class="min-w-0 flex-1">
			<h2 class="text-lg font-bold">Star map</h2>
			<p class="text-xs text-white/50">{galaxyManager.drive.name} · reach {galaxyManager.drive.reach} ly</p>
			{#if !showFlight}
				<ul class="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-white/55">
					<li class="flex items-center gap-1"><span class="text-[#ffe9c4]" aria-hidden="true">✦</span> Safe</li>
					<li
						class="flex items-center gap-1"
						data-hint="map-harsh"
					>
						<span class="text-white/60" aria-hidden="true">◎</span> Too harsh
					</li>
					<li class="flex items-center gap-1"><span class="text-[#c8d6ff]/60" aria-hidden="true">•</span> Not measured</li>
				</ul>
			{/if}
		</div>
		<button
			class="pointer-events-auto -mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-white/60 transition-colors hover:bg-white/10 hover:text-white"
			aria-label="Close the map"
			onclick={close}
			type="button"
		>
			<X size={20} />
		</button>
	</header>

	<div class="absolute inset-x-0 top-0 bottom-(--cosmos-dock-height)">
		{#if showFlight}
			<canvas
				class="pointer-events-auto size-full touch-none"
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
					active={!realmManager.tableOpen && ui.activeModal === null}
					flight={galaxyManager.flight}
					onClose={close}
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
