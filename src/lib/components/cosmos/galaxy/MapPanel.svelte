<script lang="ts">
	import { dev } from '$app/env';
	import { NEARBY_STARS, type NearbyStar, starColor, starDistance, STARS_BY_ID } from '#data/stars.js';
	import { CHARTS_NEEDED, flightProgress } from '#data/starship.js';
	import { Hyperspace } from '#helpers/canvas/Hyperspace.js';
	import { type MapStar, OPENING, StarMap } from '#helpers/canvas/StarMap.js';
	import { cosmosFx } from '#helpers/cosmosFx.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { perfTracker } from '#helpers/perf/perfTracker.js';
	import { ui } from '#stores/ui.svelte.js';
	import FlightPanel from '#components/cosmos/galaxy/FlightPanel.svelte';
	import StarSheet, { blocker } from '#components/cosmos/galaxy/StarSheet.svelte';
	import HudButton from '#components/cosmos/HudButton.svelte';
	import StarlightBalance from '#components/cosmos/StarlightBalance.svelte';
	import { Sun, X } from '@lucide/svelte';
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
	/** Its HUD leaves first, so only the sky is seen shrinking into the map. */
	const HUD_FADE_MS = 250;
	/** The scene behind shrinks to `map` into its Sun, on the same curves as the map's own opening, or rushes to `flight` into the screen during a flight. A system just reached grows from `arrive`. */
	const SCENE_MOVE = { arrive: 0.5, flight: 2.2, map: 0.03 } as const;
	const EASE_OUT = 'cubic-bezier(0.215, 0.61, 0.355, 1)';
	const EASE_IN_OUT = 'cubic-bezier(0.645, 0.045, 0.355, 1)';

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
	 * Where the scene showed the Sun when the map opened, in client px, the middle of the scene with the Sun off screen, null for a flight or without an overview.
	 * A scene still growing back from the last panel is measured where it lands.
	 */
	const sun = untrack(() => {
		if (!overScene || flying) return null;
		for (const animation of cosmosFx.canvas?.getAnimations() ?? []) animation.finish();
		const spot = cosmosFx.spot('sun');
		if (spot || !cosmosFx.canvas) return spot ?? null;
		const { height, left, top, width } = cosmosFx.canvas.getBoundingClientRect();
		return { x: left + width / 2, y: top + height / 2 };
	});
	/** Only the first map opens from the Sun and only the first flight screen surges in, not the screens that follow them. */
	let openFromSun = sun !== null;
	let surgeIn = overScene && flying;
	/** The panel's fade out once `close` started it, cancelled if the panel goes another way first so it never closes a later one. */
	let backdrop: HTMLElement | undefined;
	let exit: Animation | null = null;
	let hudFades: Animation[] = [];
	let leaving = $state(false);
	let panel: HTMLElement | undefined;
	let sceneMove: Animation | null = null;

	/** The map gives way to the flight screen for the whole flight, and for the arrival run that follows it. */
	const showFlight = $derived(galaxyManager.flight !== null || phase !== null);
	/** The warp cruises until the destination's scene is built. A boolean, so a rebuild during the departure run never restarts it. */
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
		const instance = untrack(() => new Hyperspace(canvas, () => (galaxyManager.flight ? flightProgress(galaxyManager.flight, Date.now()) : Number(phase === 'arrive'))));
		canvas.animate([{ opacity: 0 }, { opacity: 1 }], FADE_MS);
		if (surgeIn) untrack(() => instance.surge());
		surgeIn = false;
		hyperspace = instance;
		return () => {
			instance.destroy();
			hyperspace = undefined;
		};
	};

	/** What the Cosmos shows over its scene, beside the panel. */
	const hud = (node: HTMLElement) => [...(node.parentElement?.children ?? [])].filter(sibling => sibling !== node && !(sibling instanceof HTMLCanvasElement));

	/** The panel fades in while the paused scene's last frame moves away on the compositor. A removal without `close` still brings the scene back. */
	const openOverScene: Attachment<HTMLElement> = node =>
		untrack(() => {
			panel = node;
			node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: 'ease-out' });
			const scene = cosmosFx.canvas;
			if (!scene || !overScene || prefersReducedMotion.current) return () => exit?.cancel();
			const duration = OPENING.openMs;
			/** The map draws over the shrinking scene, so its black only closes in once the scene is small. */
			if (sun) backdrop?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: duration / 2, easing: 'ease-in' });
			hudFades = hud(node).map(element => element.animate([{ opacity: 0 }], { duration: HUD_FADE_MS, fill: 'forwards' }));
			const rect = scene.getBoundingClientRect();
			const middle = node.querySelector('canvas')!.getBoundingClientRect();
			/** The Sun slides to the middle of the map, where the map eases the same star. */
			const slide = sun ? `translate(${middle.left + middle.width / 2 - sun.x}px, ${middle.top + middle.height / 2 - sun.y}px) ` : '';
			const transformOrigin = sun ? `${sun.x - rect.left}px ${sun.y - rect.top}px` : '50% 50%';
			const away = { opacity: 0, transform: `${slide}scale(${flying ? SCENE_MOVE.flight : SCENE_MOVE.map})`, transformOrigin };
			const home = { opacity: 1, transform: 'translate(0, 0) scale(1)', transformOrigin };
			const move = scene.animate([home, { offset: 0.6, opacity: 1 }, away], { duration, easing: EASE_OUT, fill: 'forwards' });
			sceneMove = move;
			return () => {
				exit?.cancel();
				move.cancel();
				for (const fade of hudFades) fade.cancel();
				if (!exit) scene.animate([away, home], { duration: OPENING.closeMs, easing: EASE_OUT });
			};
		});

	/** The panel is fading out: the scene behind runs again, so a system just reached plays its entry under the fade. */
	export const isLeaving = () => leaving;

	/** Every way out of the panel, the dock's Map button included. It takes no input while it fades: a tap on Launch then would start a flight on a closing panel. */
	export function close() {
		if (exit) return;
		if (!panel || prefersReducedMotion.current) return onClose();
		panel.inert = true;
		leaving = true;
		if (phase !== 'arrive') hyperspace?.surge();
		map?.closeInto();
		const duration = OPENING.closeMs;
		const scene = cosmosFx.canvas;
		if (scene) {
			/** The scene the panel opened over grows back from where it is now, another one was built for the system just reached. */
			const { opacity, transform, transformOrigin } = getComputedStyle(scene);
			const from = sceneMove?.effect instanceof KeyframeEffect && sceneMove.effect.target === scene ? { opacity, transform, transformOrigin } : { opacity: 0, transform: `scale(${SCENE_MOVE.arrive})` };
			sceneMove?.cancel();
			scene.animate([from, { offset: 0.4, opacity: 1 }, { opacity: 1, transform: 'none', transformOrigin: from.transformOrigin ?? transformOrigin }], { duration, easing: EASE_IN_OUT });
		}
		/** The HUD only comes back once the map is mostly gone, or their two titles overlap. */
		for (const fade of hudFades) fade.cancel();
		for (const element of hud(panel)) element.animate([{ opacity: 0 }, {}], { delay: duration * 0.6, duration: duration * 0.4, fill: 'backwards' });
		backdrop?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: duration / 2, easing: 'ease-out', fill: 'forwards' });
		exit = panel.animate([{ opacity: 1 }, { offset: 0.4, opacity: 1 }, { opacity: 0 }], { duration, fill: 'forwards' });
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
	class="absolute inset-0 z-30 flex flex-col pb-(--cosmos-dock-height)"
	aria-label="Star map"
	{@attach openOverScene}
>
	<div
		bind:this={backdrop}
		class="absolute inset-0 bg-black"
		aria-hidden="true"
	></div>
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
		<!-- Where the Cosmos shows it, whose header is hidden under the map. -->
		<StarlightBalance
			class="max-sm:items-end sm:absolute sm:inset-x-0 sm:top-0 sm:p-4 sm:pt-[max(1rem,env(safe-area-inset-top))]"
			compact
		/>
		{#if !showFlight && galaxyManager.location !== 'sol'}
			<HudButton
				class="pointer-events-auto -mt-1 shrink-0"
				active={selected === 'sol'}
				icon={Sun}
				label="Sun"
				labelled="md"
				onclick={() => (selected = 'sol')}
				title="Back to the Sun"
			/>
		{/if}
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
						<p class="text-center text-xs text-white/60 md:text-left">{galaxyManager.shipCharts === CHARTS_NEEDED ? 'Tap a star to measure it or to see if the ship can reach it.' : 'Tap a named star to see if the ship can reach it.'}</p>
					{/if}
				</div>
			{/if}
		</div>
	</div>
</section>
