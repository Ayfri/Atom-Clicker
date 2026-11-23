<script lang="ts">
	import { dev } from '$app/env';
	import { APERTURE_WIDEN_MS, COSMOS_INSTRUMENTS, COSMOS_OBJECTS_BY_ID, formatMagnitude } from '#data/cosmos.js';
	import { CurrenciesTypes } from '#data/currencies.js';
	import { GUEST_STARS } from '#data/guestStars.js';
	import { SITE_IDS, SITES } from '#data/sites.js';
	import { STAR_KINDS, starColor, starDistance, STARS_BY_ID } from '#data/stars.js';
	import { CHARTS_NEEDED, DRIVE, flightLeft, flightProgress, SUPPORTED_BY_HULL } from '#data/starship.js';
	import { generateSystem } from '#data/systems.js';
	import { AmbientField } from '#helpers/canvas/AmbientField.js';
	import { particlesEnabled } from '#helpers/canvas/CanvasLoop.js';
	import { cosmosFx } from '#helpers/cosmosFx.js';
	import { reportError } from '#helpers/errorReporting.js';
	import { tierIconStack } from '#helpers/iconStacks.js';
	import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { perfTracker } from '#helpers/perf/perfTracker.js';
	import { reveal } from '#helpers/reveals.svelte.js';
	import { getItem, getJSON, setItem } from '#helpers/safeLocalStorage.js';
	import type { CosmosScene } from '#lib/cosmos/CosmosScene.svelte.js';
	import type { CosmosQuality } from '#lib/cosmos/sceneStage.svelte.js';
	import type { SystemScene } from '#lib/cosmos/system/SystemScene.svelte.js';
	import { formatDuration, formatNumber } from '#lib/utils.js';
	import { toastStore } from '#stores/toasts.svelte.js';
	import { ui } from '#stores/ui.svelte.js';
	import ActionButton from '#components/cosmos/ActionButton.svelte';
	import Blueprint from '#components/cosmos/Blueprint.svelte';
	import MapPanel from '#components/cosmos/galaxy/MapPanel.svelte';
	import ShipPanel from '#components/cosmos/galaxy/ShipPanel.svelte';
	import ShipyardIntro from '#components/cosmos/galaxy/ShipyardIntro.svelte';
	import SystemHud from '#components/cosmos/galaxy/SystemHud.svelte';
	import Iris from '#components/cosmos/Iris.svelte';
	import ObjectPanel from '#components/cosmos/ObjectPanel.svelte';
	import SiteLine from '#components/cosmos/SiteLine.svelte';
	import SkyPanel from '#components/cosmos/SkyPanel.svelte';
	import TableLink from '#components/cosmos/TableLink.svelte';
	import { horizon, lookUp, rateFlash } from '#components/cosmos/transitions.js';
	import Currency from '#components/ui/Currency.svelte';
	import Switch from '#components/ui/Switch.svelte';
	import { ChevronRight, Contrast, FlaskRound, Gauge, List, Map as MapIcon, Orbit, Rocket, Settings2, Telescope, X } from '@lucide/svelte';
	import { type Component, onMount, tick, untrack } from 'svelte';
	import { cubicIn } from 'svelte/easing';
	import type { HTMLButtonAttributes } from 'svelte/elements';
	import { MediaQuery } from 'svelte/reactivity';
	import { fly } from 'svelte/transition';

	interface HudButtonProps extends HTMLButtonAttributes {
		active?: boolean;
		badge?: number;
		icon: Component<{ class?: string; size?: number }>;
		label: string;
		labelled?: 'always' | 'md';
	}

	interface Popup {
		key: number;
		text: string;
		x: number;
		y: number;
	}

	interface CosmosView {
		orbits: boolean;
		quality?: CosmosQuality;
		realistic: boolean;
	}

	const FOCUS_KEY = 'cosmos-focus';
	const VIEW_KEY = 'cosmos-view';
	const TABLE_LINK = 'max-w-md justify-center text-center [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]';
	const wide = new MediaQuery('(min-width: 768px)');

	let arrow = $state<HTMLElement>();
	let canvas = $state<HTMLCanvasElement>();
	/** The one popup of the last guest star caught, at the tap and relative to the canvas. */
	let caught = $state.raw<Popup | null>(null);
	let caughtKey = 0;
	/** A chart observation started from the shipyard, which comes back once the view is home, measured or given up on. */
	let charting = $state(false);
	/** Bumped by "Try again": it is part of the canvas key, so the scene is built again on a fresh canvas. */
	let attempt = $state(0);
	let copied = $state(false);
	let failure = $state.raw<Error | null>(null);
	let fx = $state.raw<AmbientField>();
	let popups = $state.raw<Popup[]>([]);
	let progressRing = $state<HTMLElement>();
	/** Only a quality the player picked is saved, the one the slow-start probe drops to is measured again on the next visit. */
	let quality = $state(getJSON<Partial<CosmosView>>(VIEW_KEY, {}).quality);
	let scene = $state.raw<CosmosScene | null>(null);
	let settingsOpen = $state(false);
	/** The star system the ship is parked at, in place of the Solar System's `scene`. */
	let system = $state.raw<SystemScene | null>(null);

	/** The canvas is keyed on what is visited, so each scene gets a canvas of its own: a second renderer on one would inherit stale GL state. */
	$effect(() => {
		if (!arrow || !canvas || !progressRing) return;
		const hud = { arrow, progress: progressRing };
		const target = canvas;
		const visiting = untrack(() => {
			const star = galaxyManager.visiting;
			if (!star) return null;
			const { colony } = generateSystem(STARS_BY_ID[star]);
			const founded = galaxyManager.colonies.find(entry => entry.star === star);
			const paid = founded?.pieces.length ?? 0;
			return {
				pieces: founded ? galaxyManager.pieceFractions(star, gameManager.tickTime) : null,
				shipBody: galaxyManager.body ?? colony,
				shipFocus: paid === 0,
				signals: galaxyManager.signals(gameManager.tickTime),
				star,
				surveyed: galaxyManager.surveyed[star] ?? [],
				trip: galaxyManager.trip,
			};
		});
		const discovered = untrack(() => [...cosmosManager.discovered]);
		const ship = untrack(() => (galaxyManager.unlocked && galaxyManager.introSeen && galaxyManager.home ? galaxyManager.progress : undefined));
		const focus = untrack(() => realmManager.cosmosFocus) ?? getItem(FOCUS_KEY, 'sessionStorage') ?? undefined;
		untrack(() => (realmManager.cosmosFocus = null));
		let created: CosmosScene | SystemScene | null = null;
		let disposed = false;
		let uninstall: (() => void) | undefined;
		(async () => {
			const tools = dev ? await import('#lib/cosmos/devTools.svelte.js') : null;
			if (visiting) {
				const { SystemScene } = await import('#lib/cosmos/system/SystemScene.svelte.js');
				const view = getJSON<Partial<CosmosView>>(VIEW_KEY, {});
				/**
				 * Built while the map's arrival run still plays, on purpose: the first shader compile (about four seconds cold) hides behind the
				 * run, deferred it would show up as "Loading the cosmos…" once the run ends. The label names the build for an incident it causes.
				 */
				perfTracker.action('galaxy:system');
				const instance = await SystemScene.create(target, {
					...visiting,
					hud,
					onSun: () => galaxyManager.findSun(visiting.star),
					onZoomOut: zoomToMap,
					orbits: view.orbits ?? true,
					quality: view.quality,
					realistic: view.realistic,
					webgl: tools?.webglSwitch(),
				});
				if (disposed) return instance.dispose();
				created = instance;
				system = instance;
				cosmosFx.canvas = target;
				cosmosFx.scene = instance;
				uninstall = tools?.installStateTools(instance);
				return;
			}
			/** Three.js is a ~280 KB gzip chunk, only fetched once the Cosmos opens. */
			const { CosmosScene } = await import('#lib/cosmos/CosmosScene.svelte.js');
			perfTracker.action('cosmos:scene');
			const instance = await CosmosScene.create(target, {
				discovered,
				focus,
				hud,
				limit: untrack(() => cosmosManager.limit),
				live: tools?.liveSurfaces(focus),
				onChart: id => galaxyManager.chart(id),
				onClick: (id, x, y) => cosmosManager.click(id) && cosmosFx.click(id, { x, y }),
				onDiscover: id => cosmosManager.discover(id),
				onGuestStar: (x, y) => catchGuestStar(x, y),
				onShip: () => {
					if (galaxyManager.unlocked && galaxyManager.introSeen && !realmManager.shipIntroPlaying) realmManager.cosmosPanel = 'ship';
				},
				onZoomOut: zoomToMap,
				...getJSON<CosmosView>(VIEW_KEY, { orbits: true, realistic: false }),
				ship,
				timestamps: dev,
			});
			if (disposed) return instance.dispose();
			created = instance;
			scene = instance;
			cosmosFx.canvas = target;
			cosmosFx.scene = instance;
			uninstall = tools?.installDevTools(instance, startChart, () => {
				realmManager.cosmosPanel = null;
				tick().then(zoomToMap);
			});
		})().catch((error: unknown) => {
			if (disposed) return;
			failure = error instanceof Error ? error : new Error(String(error));
			console.error('The 3D view failed to start', error);
			void reportError(failure);
		});
		return () => {
			disposed = true;
			uninstall?.();
			created?.dispose();
			cosmosFx.canvas = null;
			cosmosFx.scene = null;
			scene = null;
			system = null;
		};
	});

	function mountFx(target: HTMLCanvasElement) {
		if (!particlesEnabled) return;
		const instance = untrack(() => new AmbientField(target, 'cosmos', '#4a90e2', { colors: [], density: 0 }));
		fx = instance;
		return () => {
			instance.destroy();
			fx = undefined;
		};
	}

	$effect(() => ui.cover());

	/** Popups are display only, Starlight accrues in the game tick. The guest star timer runs here too, so only time spent on the sky counts. */
	onMount(() => {
		let key = 0;
		const timer = setInterval(() => {
			/** Behind a modal, the Table, an introduction or a hidden tab nobody sees a popup, and its CSS animation would still run. */
			if (!actionable || realmManager.shipIntroPlaying || document.hidden) {
				if (popups.length) popups = [];
				return;
			}
			if (scene?.mode === 'overview' && !scene.guestStar && cosmosManager.guestStarDue(1000) && scene.spawnGuestStar()) cosmosManager.guestStarSpawned();
			const id = scene?.mode === 'overview' ? scene.selected : null;
			const amount = id ? cosmosManager.starlightOf(id) : 0;
			const spot = amount > 0 ? scene?.onScreen().find(object => object.id === id) : undefined;
			popups = spot ? [{ key: key++, text: `+${formatNumber(amount)}`, x: spot.x, y: spot.y }] : [];
		}, 1000);
		return () => clearInterval(timer);
	});

	let pointer = $state({ x: 0, y: 0 });
	const hovered = $derived(scene?.hovered ? COSMOS_OBJECTS_BY_ID[scene.hovered] : null);
	/** The scene on screen, whichever it is: what the header's buttons, settings and star names read. */
	const view = $derived(scene ?? system);
	const chartLabel = $derived(view?.charts.label ? { star: STARS_BY_ID[view.charts.label.id], x: view.charts.label.x, y: view.charts.label.y } : null);

	/** Only the Solar System's scene has discoveries and panels that read `mode`. */
	const mode = $derived(scene?.mode);
	/** The reticle is up for an observation of the Solar System's sky, or while the colony's sky hunts for the Sun. */
	const observing = $derived(mode === 'observe' || system?.mode === 'sky');
	const next = $derived(cosmosManager.nextDiscovery);
	const instrument = $derived(cosmosManager.nextInstrument);
	const atoms = $derived(currenciesManager.getAmount(CurrenciesTypes.ATOMS));
	const research = $derived(cosmosManager.research);
	const starlight = $derived(currenciesManager.getAmount(CurrenciesTypes.STARLIGHT));
	const revealed = $derived(scene?.revealed ? COSMOS_OBJECTS_BY_ID[scene.revealed] : null);
	const selected = $derived(mode === 'overview' ? scene?.selected : null);
	const mapOpen = $derived(realmManager.cosmosPanel === 'map');
	/** The open map, so the dock's Map button closes it through its own fade instead of cutting it. */
	let mapPanel = $state<ReturnType<typeof MapPanel>>();
	const shipOpen = $derived(realmManager.cosmosPanel === 'ship');
	/** Zooming out of the widest view leaves for the stars, once the map has a measured star to show. */
	function zoomToMap() {
		if (galaxyManager.charts.length > 0 && !realmManager.shipIntroPlaying) realmManager.openMap();
	}
	const chartedStar = $derived(scene?.revealed ? STARS_BY_ID[scene.revealed] : undefined);

	/** Closed on phones, the sheet would cover the main action. */
	let skyOpen = $state(wide.current);

	/** The map is opaque, so the scene, its effects and its timers pause behind it like behind a modal. */
	const actionable = $derived(ui.activeModal === null && !realmManager.tableOpen && !realmManager.introPlaying && !mapOpen);

	/** The Periodic Table's introduction plays once, at the first calm moment on the sky after the Spectroscope. */
	$effect(() => {
		if (periodicManager.unlocked && !periodicManager.introSeen && scene?.mode === 'overview' && actionable) realmManager.playIntro();
	});

	/** The shipyard's presentation waits for the Table's when that one is still due, and plays once for a save that already has its elements too. */
	$effect(() => {
		const tableDue = periodicManager.unlocked && !periodicManager.introSeen;
		if (galaxyManager.unlocked && !galaxyManager.introSeen && !tableDue && scene?.mode === 'overview' && actionable && !realmManager.shipIntroPlaying) {
			realmManager.playShipIntro();
		}
	});
	$effect(() => scene?.setPaused(!actionable));
	$effect(() => system?.setPaused(!actionable));
	$effect(() => fx?.setActive(actionable));
	$effect(() => scene?.setBuilding(research !== null));
	$effect(() => scene?.setLimit(cosmosManager.limit));
	/** Nothing of the ship shows before its presentation, which gives it to the scene itself and is not interrupted here. It is drawn only while parked by the Earth. */
	$effect(() => {
		if (realmManager.shipIntroPlaying) return;
		scene?.setShip(galaxyManager.unlocked && galaxyManager.introSeen && galaxyManager.home ? galaxyManager.progress : null);
	});

	/** Away from the Earth the sheet still opens, but there is no ship to fly to, to move aside for or to tap. */
	const shipHere = $derived(shipOpen && galaxyManager.home);

	$effect(() => scene?.setShipSheet(shipHere));

	/**
	 * Declared before the effects below: they run in order, so the sheet is open when the flight to the ship and the tap-closes-the-sheet check
	 * read it. A save loaded during the observation can lock the shipyard or replay its presentation, so the sheet only comes back where a tap
	 * on the ship would open it.
	 */
	$effect(() => {
		if (!charting || mode !== 'overview') return;
		charting = false;
		if (galaxyManager.unlocked && galaxyManager.introSeen && !realmManager.shipIntroPlaying && !mapOpen) realmManager.cosmosPanel = 'ship';
	});

	/**
	 * Opening the sheet flies to the ship from wherever the camera is, closing it flies back to the home view. It waits for the overview (a
	 * scene still flying in can't go to the ship yet) and for the presentation to end, which leaves the camera on the ship only if the sheet
	 * is open: a save loaded while it played leaves nothing to show.
	 */
	$effect(() => {
		if (scene?.mode !== 'overview' || realmManager.shipIntroPlaying) return;
		const open = shipHere;
		untrack(() => (open ? scene?.focusShip() : scene?.leaveShip()));
	});

	/** A tap on an object ends the ship view by focusing it, the sheet closes with it. */
	$effect(() => {
		if (shipHere && scene?.mode === 'overview' && !realmManager.shipIntroPlaying && !scene.shipView) realmManager.cosmosPanel = null;
	});

	/** An object asked for while the scene is up. A scene still loading reads it at creation, and the effect drops what it can't fly to now. */
	$effect(() => {
		const id = realmManager.cosmosFocus;
		if (!id || !scene) return;
		realmManager.cosmosFocus = null;
		untrack(() => scene?.focus(id));
	});

	/** A string so the sources' per-tick status rebuild doesn't rerun the ring effect. */
	const forging = $derived(SITE_IDS.filter(id => SITES[id].object && periodicManager.statuses[id].kind === 'forging').join(' '));
	$effect(() => scene?.setSiteRings(forging ? forging.split(' ') : []));

	let building: string | null = null;
	$effect(() => {
		const id = research?.id ?? null;
		if (building && !id) cosmosFx.built();
		building = id;
	});

	const studyingId = $derived(cosmosManager.studying?.id ?? null);

	/** The burst plays when the study ends, a loaded save drops the pending one without a level. */
	let studied: { id: string; level: number } | null = null;
	$effect(() => {
		if (studied && !studyingId && cosmosManager.level(studied.id) > studied.level) cosmosFx.study(studied.id);
		studied = studyingId ? { id: studyingId, level: untrack(() => cosmosManager.level(studyingId)) } : null;
	});

	$effect(() => {
		if (scene?.mode === 'overview') setItem(FOCUS_KEY, scene.focused, 'sessionStorage');
	});

	$effect(() => {
		if (view) setItem(VIEW_KEY, JSON.stringify({ orbits: view.orbits, quality, realistic: view.realistic } satisfies CosmosView));
	});

	$effect(() => {
		cosmosManager.guestStarShown = scene?.guestStar ?? false;
		return () => (cosmosManager.guestStarShown = false);
	});

	function catchGuestStar(clientX: number, clientY: number) {
		const amount = gameManager.catchGuestStar();
		const { left, top } = canvas!.getBoundingClientRect();
		caught = amount > 0 ? { key: caughtKey++, text: `+${formatNumber(amount)}`, x: clientX - left, y: clientY - top } : null;
		const fact = GUEST_STARS[(cosmosManager.guestStars - 1) % GUEST_STARS.length];
		toastStore.info({ duration: 8000, icon: tierIconStack('star', 0), message: `${fact.name}: ${fact.text}`, title: 'Guest star caught' });
	}

	/** `observe` runs first and puts the scene out of the overview at once, so closing the sheet starts no flight home and a refusal leaves the sheet open. */
	function startChart() {
		const star = galaxyManager.nextChart;
		if (!star || !scene?.observe(star, () => true)) return;
		perfTracker.action('galaxy:chart');
		charting = true;
		realmManager.cosmosPanel = null;
	}

	function focusFromList(id: string) {
		if (!wide.current) skyOpen = false;
		scene?.focus(id);
	}
</script>

<svelte:window
	onkeydown={event => {
		if (event.key === 'Escape') settingsOpen = false;
	}}
	onpointermove={event => (pointer = { x: event.clientX, y: event.clientY })}
/>

{#snippet hudButton({ active = false, badge = 0, class: className, icon: Icon, label, labelled, ...rest }: HudButtonProps)}
	<button
		class={[
			'relative flex h-11 min-w-11 items-center justify-center gap-2 rounded-lg text-xs font-semibold ring-1 transition-colors disabled:cursor-not-allowed disabled:opacity-40 md:h-10 md:min-w-10',
			!labelled && 'w-11 md:w-10',
			labelled === 'md' && 'px-3 max-md:w-11 max-md:px-0',
			labelled === 'always' && 'px-3',
			active ? 'bg-accent-600 text-white ring-accent-400/60' : 'bg-accent-900/80 text-accent-300 ring-accent-500/30 enabled:hover:bg-accent-800',
			className,
		]}
		aria-label={label}
		type="button"
		{...rest}
	>
		<Icon size={18} />
		{#if labelled}
			<span class={labelled === 'md' ? 'max-md:hidden' : undefined}>{label}</span>
		{/if}
		{#if badge > 0}
			<span class="absolute -top-1.5 -right-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-amber-300 px-1 text-[10px] font-black text-cosmos-sky">{badge}</span>
		{/if}
	</button>
{/snippet}

{#snippet setting(Icon: HudButtonProps['icon'], label: string, checked: boolean, onchange: (on: boolean) => void)}
	<label class="flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 hover:bg-white/5">
		<Icon
			class="text-white/50"
			size={16}
		/>
		<span class="flex-1 text-sm">{label}</span>
		<Switch
			{checked}
			{label}
			{onchange}
		/>
	</label>
{/snippet}

{#snippet shipSheet()}
	<!-- On desktop the sheet takes the Sky list's column on the left: the realm switcher owns the bottom right corner. -->
	<div
		class="absolute inset-x-3 bottom-[calc(var(--cosmos-dock-height)+0.75rem)] z-20 flex max-h-[calc(50%-var(--cosmos-dock-height)-0.75rem)] flex-col md:inset-x-auto md:top-28 md:bottom-auto md:left-4 md:max-h-[calc(100%-17rem)] md:w-96"
	>
		<ShipPanel
			onChart={startChart}
			onClose={() => (realmManager.cosmosPanel = null)}
		/>
	</div>
{/snippet}

<!-- The desktop side nav stays reachable on the left. -->
<div
	class="fixed inset-x-0 bottom-[var(--mobile-dock-height,0px)] z-45 select-none bg-black text-white lg:left-18"
	style:top="var(--banner-height)"
	in:lookUp|global
	out:lookUp|global={{ duration: 600, easing: cubicIn }}
>
	<div class="absolute inset-0 overflow-hidden">
		{#key `${galaxyManager.visiting ?? 'sol'}:${attempt}`}
			<canvas
				bind:this={canvas}
				class={['pointer-events-auto z-0 h-full w-full touch-none', (hovered || (scene?.shipHovered && !shipOpen) || system?.hovered) && 'cursor-pointer']}
				in:lookUp|global={{ lag: 0.35 }}
				onpointerdown={() => (settingsOpen = false)}
				out:lookUp|global={{ duration: 600, easing: cubicIn, lag: 0.35 }}
			></canvas>
		{/key}
		<canvas
			class="z-0 size-full"
			aria-hidden="true"
			{@attach mountFx}
		></canvas>
		<div
			class={[
				'pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-linear-to-t from-[#24407a]/70 via-[#0e1a3a]/30 to-transparent transition-[opacity,visibility] duration-700',
				view ? 'invisible opacity-0' : 'opacity-100',
			]}
			aria-hidden="true"
			out:horizon|global={{ duration: 600, easing: cubicIn }}
		></div>

		{#if hovered && !realmManager.shipIntroPlaying}
			<p
				class="pointer-events-none fixed z-10 flex items-center gap-2 rounded-md bg-cosmos-hud/95 px-2.5 py-1.5 text-xs shadow-lg ring-1 ring-white/10"
				style:left="{pointer.x + 14}px"
				style:top="{pointer.y + 14}px"
			>
				<span
					class="font-semibold"
					style:color={hovered.color}>{hovered.name}</span
				>
				{#if cosmosManager.starlightOf(hovered.id) > 0}
					<span class="flex items-center gap-1 font-mono tabular-nums text-cosmos-starlight">
						<Currency
							name={CurrenciesTypes.STARLIGHT}
							size={12}
						/>
						+{formatNumber(cosmosManager.starlightOf(hovered.id))}/s
					</span>
				{/if}
			</p>
		{/if}

		{#if chartLabel && !realmManager.shipIntroPlaying}
			{@const star = chartLabel.star}
			{@const flight = galaxyManager.flight?.to === star.id ? galaxyManager.flight : null}
			<div
				class="pointer-events-none fixed z-10 flex -translate-x-1/2 flex-col gap-0.5 rounded-md bg-cosmos-hud/95 px-2.5 py-1.5 text-xs whitespace-nowrap shadow-lg ring-1 ring-white/10"
				style:left="clamp(6rem, {chartLabel.x}px, 100vw - 6rem)"
				style:top="{chartLabel.y + 18}px"
			>
				<span
					class="font-semibold"
					style:color={starColor(star)}>{star.name}</span
				>
				<span class="text-[11px] text-white/50 tabular-nums">{starDistance(system?.star ?? 'sol', star.id).toFixed(1)} ly · {star.spectral}</span>
				{#if flight}
					<span class="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-cosmos-workshop tabular-nums">
						<Rocket
							aria-hidden="true"
							size={11}
						/>
						{DRIVE.name} on the way, {formatDuration(flightLeft(flight, gameManager.tickTime))} left
					</span>
					<span class="h-0.5 overflow-hidden rounded-full bg-white/10">
						<span
							class="block h-full origin-left bg-cosmos-workshop"
							style:transform="scaleX({flightProgress(flight, gameManager.tickTime)})"
						></span>
					</span>
				{:else if galaxyManager.flight === null && galaxyManager.location === star.id}
					<span class="text-[11px] font-medium text-cosmos-reticle">The ship is here</span>
				{:else if star.id === 'sol'}
					<span class="text-[11px] text-white/50">Home</span>
				{:else if !galaxyManager.charts.includes(star.id)}
					<span class="text-[11px] text-white/40">Not measured yet</span>
				{:else if SUPPORTED_BY_HULL.includes(star.kind)}
					<span class="text-[11px] text-[#ffe9c4]/80">Calm, the hull holds</span>
				{:else if galaxyManager.supportedKinds.includes(star.kind)}
					<span class="text-[11px] text-[#ffe9c4]/80">{STAR_KINDS[star.kind].label}, the shield holds</span>
				{:else}
					<span class="text-[11px] text-white/50">{STAR_KINDS[star.kind].label}, too harsh for the hull</span>
				{/if}
			</div>
		{/if}

		{#each popups as popup (popup.key)}
			<span
				class="starlight-popup pointer-events-none absolute text-xs font-semibold tabular-nums text-cosmos-starlight [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]"
				style:left="{popup.x}px"
				style:top="{popup.y}px"
			>
				{popup.text}
			</span>
		{/each}

		{#if caught}
			{#key caught.key}
				<span
					class="starlight-popup pointer-events-none absolute text-sm font-bold tabular-nums text-cosmos-starlight [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]"
					style:left="{caught.x}px"
					style:top="{caught.y}px"
					onanimationend={() => (caught = null)}
				>
					{caught.text}
				</span>
			{/key}
		{/if}

		<p
			class="sr-only"
			aria-live="polite"
		>
			{scene?.guestStar && mode === 'overview' ? 'A guest star is flaring in the sky.' : ''}
		</p>
		{#if scene?.guestStar && mode === 'overview'}
			<button
				class="sr-only z-30 rounded-lg bg-cosmos-hud px-3 py-2 text-sm font-semibold text-white ring-1 ring-white/20 focus:not-sr-only focus:absolute focus:top-24 focus:left-1/2 focus:-translate-x-1/2"
				onclick={() => scene?.catchGuestStar()}
				type="button"
			>
				Catch the guest star
			</button>
		{/if}

		<header
			class={[
				'pointer-events-none absolute inset-x-0 top-0 z-25 flex flex-wrap items-start justify-between gap-x-3 gap-y-1 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] transition-[opacity,visibility] duration-500 sm:p-4 sm:pt-[max(1rem,env(safe-area-inset-top))]',
				realmManager.shipIntroPlaying && 'invisible opacity-0',
			]}
			in:fly|global={{ delay: 450, duration: 400, y: -12 }}
		>
			{#if dev && view}
				<p class="font-mono text-[10px] text-white/35 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]">{view.stage.backend} · {view.stage.fps} fps</p>
			{/if}
			<div
				class="order-last flex w-full flex-col items-center text-center [text-shadow:0_1px_3px_rgb(0_0_0/0.8)] sm:absolute sm:inset-x-0 sm:top-0 sm:order-none sm:p-4 sm:pt-[max(1rem,env(safe-area-inset-top))]"
			>
				<p class="flex items-center gap-2.5 text-3xl font-black tabular-nums text-cosmos-starlight sm:text-4xl [text-shadow:0_1px_3px_rgb(0_0_0/0.8),0_0_24px_rgb(207_232_255/0.35)]">
					<Currency
						class="shrink-0 max-sm:size-7"
						name={CurrenciesTypes.STARLIGHT}
						size={32}
					/>
					{formatNumber(starlight)}
				</p>
				<span class="text-[11px] font-bold uppercase tracking-[0.3em] text-white/50">Starlight</span>
				{#key cosmosManager.starlightPerSecond}
					<p
						class="font-mono text-lg font-bold tabular-nums text-white/50"
						in:rateFlash
					>
						+{formatNumber(cosmosManager.starlightPerSecond)}<span class="text-sm">/s</span>
					</p>
				{/key}
			</div>
			{#if view}
				<div class="pointer-events-auto relative ml-auto flex items-start gap-2">
					{#if scene}
						{@render hudButton({
							active: skyOpen,
							'aria-pressed': skyOpen,
							'data-hint': 'cosmos-sky',
							disabled: mode !== 'overview' || shipOpen,
							icon: List,
							label: 'Sky',
							labelled: 'md',
							onclick: () => {
								skyOpen = !skyOpen;
								settingsOpen = false;
							},
						})}
					{/if}
					{#if galaxyManager.unlocked && galaxyManager.introSeen}
						<span
							class="relative inline-flex rounded-lg"
							in:reveal
						>
							{@render hudButton({
								active: shipOpen,
								'aria-pressed': shipOpen,
								'data-hint': 'cosmos-ship',
								disabled: view.mode !== 'overview',
								icon: Rocket,
								label: 'Starship',
								labelled: 'md',
								onclick: () => {
									realmManager.cosmosPanel = shipOpen ? null : 'ship';
									settingsOpen = false;
								},
								title: 'Starship',
							})}
						</span>
					{/if}
					{#if galaxyManager.charts.length > 0}
						<span
							class="relative inline-flex rounded-lg"
							in:reveal
						>
							{@render hudButton({
								active: mapOpen,
								'aria-pressed': mapOpen,
								'data-hint': 'cosmos-map',
								disabled: view.mode !== 'overview',
								icon: MapIcon,
								label: 'Map',
								labelled: 'md',
								onclick: () => {
									if (mapOpen) mapPanel?.close();
									else realmManager.openMap();
									settingsOpen = false;
								},
								title: 'Star map',
							})}
						</span>
					{/if}
					{#if periodicManager.unlocked}
						<span
							class="relative inline-flex rounded-lg"
							in:reveal
						>
							{@render hudButton({
								badge: periodicManager.ready.length,
								'data-hint': 'cosmos-table',
								icon: FlaskRound,
								label: 'Table',
								labelled: 'md',
								onclick: () => {
									realmManager.openTable();
									settingsOpen = false;
								},
							})}
						</span>
					{/if}
					{@render hudButton({
						active: settingsOpen,
						'aria-expanded': settingsOpen,
						icon: Settings2,
						label: 'View settings',
						onclick: () => (settingsOpen = !settingsOpen),
					})}
					{#if settingsOpen}
						<div
							class="absolute right-0 top-full mt-2 flex w-60 flex-col rounded-xl bg-cosmos-hud/95 p-1.5 shadow-2xl ring-1 ring-white/10"
							transition:fly={{ duration: 150, y: -6 }}
						>
							{@render setting(Orbit, 'Orbits', view.orbits, on => view?.setOrbits(on))}
							{@render setting(Contrast, 'Realistic lighting', view.realistic, on => view?.setRealistic(on))}
							{@render setting(Gauge, 'High quality', view.quality === 'high', on => {
								quality = on ? 'high' : 'low';
								view?.setQuality(quality);
							})}
						</div>
					{/if}
				</div>
			{/if}
		</header>

		<div class={['pointer-events-none absolute inset-0', !observing && 'hidden']}>
			<div
				class="absolute left-1/2 top-1/2 size-28 -translate-1/2 rounded-full border border-cosmos-reticle/40"
				data-hint="cosmos-reticle"
			>
				<span class="absolute left-1/2 top-0 h-3 w-px -translate-x-1/2 bg-cosmos-reticle/60"></span>
				<span class="absolute bottom-0 left-1/2 h-3 w-px -translate-x-1/2 bg-cosmos-reticle/60"></span>
				<span class="absolute left-0 top-1/2 h-px w-3 -translate-y-1/2 bg-cosmos-reticle/60"></span>
				<span class="absolute right-0 top-1/2 h-px w-3 -translate-y-1/2 bg-cosmos-reticle/60"></span>
			</div>
			<div
				bind:this={progressRing}
				class="absolute left-1/2 top-1/2 -ml-9 -mt-9 size-18 opacity-0"
			>
				<svg
					class="size-full -rotate-90"
					viewBox="0 0 72 72"
				>
					<circle
						class="stroke-white/10"
						cx="36"
						cy="36"
						fill="none"
						r="32"
						stroke-width="1.5"
					/>
					<circle
						class="stroke-cosmos-reticle [stroke-dashoffset:calc(1-var(--progress,0))]"
						cx="36"
						cy="36"
						fill="none"
						pathLength="1"
						r="32"
						stroke-dasharray="1"
						stroke-linecap="round"
						stroke-width="2"
					/>
				</svg>
			</div>
			<div
				bind:this={arrow}
				class="absolute left-1/2 top-1/2 -ml-4 -mt-4 text-cosmos-reticle opacity-0 transition-opacity"
			>
				<ChevronRight size={32} />
			</div>
			<div class="absolute inset-x-0 bottom-(--cosmos-dock-height) flex flex-col items-center gap-3 px-16 pt-6 pb-3 md:px-6 lg:pb-6">
				<p class={['max-w-sm text-center text-xs [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]', view?.faint ? 'text-cosmos-reticle' : 'text-white/70']}>
					{#if view?.faint}
						Too faint at this zoom, pinch or scroll to zoom in on it.
					{:else if system}
						Find the Sun and keep it inside the reticle until the ring fills. Pinch or scroll to zoom.
					{:else}
						Keep the signal inside the reticle until the ring fills. Pinch or scroll to zoom.
					{/if}
				</p>
				{@render hudButton({
					class: 'pointer-events-auto',
					icon: X,
					label: 'Stop observing',
					labelled: 'always',
					onclick: () => view?.stopObserving(),
				})}
			</div>
		</div>

		{#if failure}
			<div
				class="absolute top-1/2 left-1/2 flex w-[min(28rem,calc(100%-2rem))] -translate-1/2 flex-col gap-3 rounded-xl bg-[#0b1430]/95 p-4 text-sm select-text"
				role="alert"
			>
				<p class="font-semibold text-red-300">The 3D view failed to start.</p>
				<p class="break-words text-white/80">{failure.message}</p>
				{#if dev && failure.stack}
					<pre class="max-h-48 overflow-auto rounded bg-black/40 p-2 font-mono text-[11px] whitespace-pre-wrap text-white/60">{failure.stack}</pre>
				{/if}
				<div class="flex gap-2">
					<button
						class="min-h-11 rounded-lg bg-white/10 px-3 py-1.5 hover:bg-white/15"
						onclick={() => {
							failure = null;
							attempt++;
						}}
					>
						Try again
					</button>
					{#if dev}
						<button
							class="min-h-11 rounded-lg bg-white/10 px-3 py-1.5 hover:bg-white/15"
							onclick={() => {
								void navigator.clipboard.writeText(failure?.stack ?? failure?.message ?? '').then(() => (copied = true));
								setTimeout(() => (copied = false), 1500);
							}}
						>
							{copied ? 'Copied' : 'Copy error'}
						</button>
					{/if}
				</div>
			</div>
		{:else if system}
			<SystemHud scene={system} />
			{#if shipOpen}
				{@render shipSheet()}
			{/if}
		{:else if !scene}
			<p class="absolute inset-x-0 top-1/2 text-center text-sm text-white/50">Loading the cosmos…</p>
		{:else if realmManager.shipIntroPlaying}
			<ShipyardIntro {scene} />
		{:else if mode === 'overview'}
			{#if shipOpen}
				{@render shipSheet()}
			{/if}
			{#if skyOpen && !shipOpen}
				<div
					class="absolute inset-x-3 bottom-[calc(var(--cosmos-dock-height)+0.75rem)] z-20 flex max-h-[55dvh] flex-col md:inset-x-auto md:bottom-40 md:left-4 md:top-28 md:max-h-none md:w-[26rem]"
				>
					<SkyPanel
						onBuyInstrument={(id, event) => cosmosManager.purchaseInstrument(id) && cosmosFx.instrument(event)}
						onClose={() => (skyOpen = false)}
						onFocus={focusFromList}
						onStudy={id => gameManager.studyCosmosObject(id)}
					/>
				</div>
			{/if}
			{#if selected && !shipOpen && (wide.current || !skyOpen)}
				<div
					class="absolute inset-x-3 bottom-[calc(var(--cosmos-dock-height)+0.75rem)] flex max-h-[calc(100%-var(--cosmos-dock-height)-9.5rem)] flex-col md:inset-x-auto md:right-4 md:top-28 md:bottom-auto md:block md:max-h-[calc(100%-8rem-var(--cosmos-dock-height))] md:w-80 md:overflow-y-auto md:rounded-xl lg:max-h-[calc(100%-22rem)]"
				>
					<ObjectPanel
						id={selected}
						onClose={() => scene && (scene.selected = null)}
						onStudy={() => gameManager.studyCosmosObject(selected)}
					/>
				</div>
			{/if}
			<div
				class={[
					'pointer-events-none absolute inset-x-0 bottom-(--cosmos-dock-height) flex-col items-center gap-2 px-16 pt-6 pb-3 md:px-6 lg:pb-6 *:pointer-events-auto',
					shipOpen ? 'hidden' : selected || skyOpen ? 'hidden md:flex' : 'flex',
				]}
			>
				{#if next && cosmosManager.canObserve}
					{const observable = $derived(atoms >= gameManager.observationCost)}
					<ActionButton
						cost={{ affordable: observable, amount: gameManager.observationCost, currency: CurrenciesTypes.ATOMS }}
						disabled={!observable}
						icon={Telescope}
						label="Observe the sky"
						onclick={() => scene?.observe(next.id, () => gameManager.startObservation())}
						pulse={actionable && observable}
					/>
					<p class="max-w-md text-center text-xs text-white/55 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]">A faint signal waits somewhere in the night sky. Tap an object to study it.</p>
				{:else if next || (instrument && !research && !cosmosManager.apertureMaxed)}
					{const widening = $derived(cosmosManager.wideningMs > 0)}
					{const widenable = $derived(starlight >= cosmosManager.nextApertureCost)}
					<ActionButton
						busyMs={widening ? APERTURE_WIDEN_MS : 0}
						cost={widening ? undefined : { affordable: widenable, amount: cosmosManager.nextApertureCost, currency: CurrenciesTypes.STARLIGHT }}
						disabled={widening || !widenable}
						label={widening ? 'Widening the aperture…' : 'Widen the aperture'}
						onclick={event => cosmosManager.purchaseAperture() && cosmosFx.aperture(event)}
						pulse={actionable && !widening && widenable}
					>
						{#snippet tile()}
							<Iris
								durationMs={widening ? APERTURE_WIDEN_MS : 0}
								progress={1 - cosmosManager.wideningMs / APERTURE_WIDEN_MS}
								size={28}
							/>
						{/snippet}
					</ActionButton>
					<p class="max-w-md text-center text-xs text-white/55 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]">
						{#if next}
							The next signal shines at magnitude {formatMagnitude(next.magnitude)}, your sight reaches {formatMagnitude(cosmosManager.limit)}.
						{:else}
							{instrument?.name} needs your sight at magnitude {formatMagnitude(cosmosManager.instrument.reach)}, it reaches {formatMagnitude(cosmosManager.limit)}.
						{/if}
					</p>
					{#if !next && instrument}
						<TableLink
							class={TABLE_LINK}
							instrumentId={instrument.id}
						/>
					{/if}
				{:else if research}
					{const researched = $derived(COSMOS_INSTRUMENTS.find(item => item.id === research.id)!)}
					{const progress = $derived(1 - research.leftMs / researched.researchMs)}
					<div
						class="relative flex h-16 w-full max-w-sm items-center gap-3 overflow-hidden rounded-xl bg-cosmos-hud/90 pl-2 pr-4 ring-1 ring-cosmos-workshop/40"
						role="status"
					>
						<Blueprint
							class="size-12"
							id={researched.id}
							{progress}
						/>
						<span class="flex min-w-0 flex-1 flex-col">
							<span class="text-[10px] font-semibold uppercase tracking-widest text-white/40">Building · {Math.floor(progress * 100)}%</span>
							<span class="truncate text-sm font-semibold">{researched.name}</span>
						</span>
						<span class="shrink-0 whitespace-nowrap font-mono text-sm tabular-nums text-cosmos-workshop">{formatDuration(research.leftMs)}</span>
						<span
							class="absolute inset-x-0 top-0 h-0.5 origin-left bg-cosmos-workshop transition-transform duration-1000 ease-linear"
							style:transform="scaleX({progress})"
						></span>
					</div>
					<p class="max-w-md text-center text-xs text-white/55 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]">The workshop lights up on the Earth while it works. {researched.description}</p>
					<TableLink
						class={TABLE_LINK}
						instrumentId={researched.id}
					/>
				{:else if instrument}
					{const buildable = $derived(starlight >= instrument.cost)}
					<ActionButton
						cost={{ affordable: buildable, amount: instrument.cost, currency: CurrenciesTypes.STARLIGHT }}
						disabled={!buildable}
						hint="cosmos-instrument"
						icon={Telescope}
						label={instrument.name}
						onclick={event => cosmosManager.purchaseInstrument(instrument.id) && cosmosFx.instrument(event)}
						pulse={actionable && buildable}
					/>
					<p class="max-w-md text-center text-xs text-white/55 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]">{instrument.tool ? '' : 'Your instruments have found everything they can. '}{instrument.description}</p>
					<TableLink
						class={TABLE_LINK}
						instrumentId={instrument.id}
					/>
				{:else}
					<p class="max-w-md text-center text-sm text-white/70 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]">Every object your instruments can see is in your sky.</p>
				{/if}
			</div>
		{:else if mode === 'discovery' && revealed}
			<div class="absolute inset-x-0 bottom-(--cosmos-dock-height) flex justify-center p-3 sm:p-4">
				<article
					class="discovery-card flex w-full max-w-sm flex-col gap-3 rounded-xl bg-cosmos-hud/95 p-5 shadow-2xl ring-1 ring-white/10"
					onanimationstart={event => cosmosFx.discovery(event.currentTarget, revealed.color)}
				>
					<div>
						<p class="text-[10px] font-semibold uppercase tracking-widest text-cosmos-signal">New discovery</p>
						<h2
							class="text-2xl font-bold"
							style:color={revealed.color}
						>
							{revealed.name}
						</h2>
						<p class="text-xs text-white/50">{revealed.year} · {revealed.discoverer}</p>
					</div>
					<p class="text-sm text-white/75">{revealed.fact}</p>
					<p class="flex items-center justify-between gap-2 text-sm">
						<span class="font-semibold text-white">+{Math.round(revealed.boost.amount * 100)}% {revealed.boost.label}</span>
						<span class="flex items-center gap-1 font-mono tabular-nums text-cosmos-starlight">
							<Currency
								name={CurrenciesTypes.STARLIGHT}
								size={14}
							/>
							+{formatNumber(cosmosManager.starlightOf(revealed.id))}/s
						</span>
					</p>
					<SiteLine objectId={revealed.id} />
					<ActionButton
						class="w-full"
						icon={ChevronRight}
						label="Continue"
						onclick={() => scene?.continue()}
					/>
				</article>
			</div>
		{:else if mode === 'discovery' && chartedStar}
			{@const kind = STAR_KINDS[chartedStar.kind]}
			{@const supported = SUPPORTED_BY_HULL.includes(chartedStar.kind)}
			<div class="absolute inset-x-0 bottom-(--cosmos-dock-height) flex justify-center p-3 sm:p-4">
				<article
					class="discovery-card flex w-full max-w-sm flex-col gap-3 rounded-xl bg-cosmos-hud/95 p-5 shadow-2xl ring-1 ring-white/10 [--card-delay:0.3s]"
					onanimationstart={event => cosmosFx.discovery(event.currentTarget, starColor(chartedStar))}
				>
					<div>
						<p class="text-[10px] font-semibold uppercase tracking-widest text-cosmos-signal">Star measured · {galaxyManager.charts.length} / {CHARTS_NEEDED}</p>
						<h2
							class="text-2xl font-bold"
							style:color={starColor(chartedStar)}
						>
							{chartedStar.name}
						</h2>
						<p class="text-xs text-white/50">{chartedStar.spectral} · {kind.label} · {chartedStar.distance.toFixed(1)} light-years</p>
					</div>
					<p class="text-sm text-white/75">{kind.text}</p>
					<p class={['text-sm font-semibold', supported ? 'text-cosmos-reticle' : 'text-white/50']}>
						{supported ? 'Calm enough for the Orion hull.' : 'Too harsh for this hull.'}
					</p>
					<ActionButton
						class="w-full"
						icon={Rocket}
						label="Back to the shipyard"
						onclick={() => scene?.continue()}
					/>
				</article>
			</div>
		{/if}

		{#if mapOpen}
			<MapPanel
				bind:this={mapPanel}
				onClose={() => (realmManager.cosmosPanel = null)}
			/>
		{/if}
	</div>
</div>

<style>
	.discovery-card {
		animation: card-in 0.7s var(--card-delay, 1.8s) cubic-bezier(0.2, 0.9, 0.3, 1.2) both;
	}

	.starlight-popup {
		animation: starlight-rise 1.2s ease-out both;
	}

	@keyframes card-in {
		from {
			opacity: 0;
			transform: translateY(24px) scale(0.96);
		}
	}

	@keyframes starlight-rise {
		from {
			opacity: 0;
			transform: translate(-50%, -20px);
		}
		20% {
			opacity: 1;
		}
		to {
			opacity: 0;
			transform: translate(-50%, -56px);
		}
	}
</style>
