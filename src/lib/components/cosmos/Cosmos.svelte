<script lang="ts">
	import { dev } from '$app/env';
	import { COSMOS_OBJECTS_BY_ID } from '#data/cosmos.js';
	import { CurrenciesTypes } from '#data/currencies.js';
	import { GUEST_STARS } from '#data/guestStars.js';
	import { SITE_IDS, SITES } from '#data/sites.js';
	import { STARS_BY_ID } from '#data/stars.js';
	import { generateSystem } from '#data/systems.js';
	import { AmbientField } from '#helpers/canvas/AmbientField.js';
	import { particlesEnabled } from '#helpers/canvas/CanvasLoop.js';
	import { cosmosFx } from '#helpers/cosmosFx.js';
	import { reportError } from '#helpers/errorReporting.js';
	import { tierIconStack } from '#helpers/iconStacks.js';
	import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { perfTracker } from '#helpers/perf/perfTracker.js';
	import { getItem, getJSON, setItem } from '#helpers/safeLocalStorage.js';
	import type { CosmosScene } from '#lib/cosmos/CosmosScene.svelte.js';
	import type { CosmosQuality } from '#lib/cosmos/sceneStage.svelte.js';
	import type { SystemScene } from '#lib/cosmos/system/SystemScene.svelte.js';
	import { formatNumber } from '#lib/utils.js';
	import { toastStore } from '#stores/toasts.svelte.js';
	import { mobile, ui } from '#stores/ui.svelte.js';
	import CosmosHeader from '#components/cosmos/CosmosHeader.svelte';
	import DiscoveryCard from '#components/cosmos/DiscoveryCard.svelte';
	import MapPanel from '#components/cosmos/galaxy/MapPanel.svelte';
	import ShipPanel from '#components/cosmos/galaxy/ShipPanel.svelte';
	import ShipyardIntro from '#components/cosmos/galaxy/ShipyardIntro.svelte';
	import StarLabel from '#components/cosmos/galaxy/StarLabel.svelte';
	import SystemHud from '#components/cosmos/galaxy/SystemHud.svelte';
	import HudKeys from '#components/cosmos/HudKeys.svelte';
	import ObjectPanel from '#components/cosmos/ObjectPanel.svelte';
	import Reticle from '#components/cosmos/Reticle.svelte';
	import SceneFailure from '#components/cosmos/SceneFailure.svelte';
	import SkyActions from '#components/cosmos/SkyActions.svelte';
	import SkyDeck from '#components/cosmos/SkyDeck.svelte';
	import SkyPanel from '#components/cosmos/SkyPanel.svelte';
	import { horizon, lookUp } from '#components/cosmos/transitions.js';
	import Currency from '#components/ui/Currency.svelte';
	import { onMount, tick, untrack } from 'svelte';
	import { cubicIn } from 'svelte/easing';
	import { MediaQuery } from 'svelte/reactivity';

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
	const wide = new MediaQuery('(min-width: 768px)');

	let arrow = $state<HTMLElement>();
	let canvas = $state<HTMLCanvasElement>();
	let caught = $state.raw<Popup | null>(null);
	let caughtKey = 0;
	/** A chart observation started from the shipyard: the sheet comes back once the view is home. */
	let charting = $state(false);
	let attempt = $state(0);
	let failure = $state.raw<Error | null>(null);
	let fx = $state.raw<AmbientField>();
	let popups = $state.raw<Popup[]>([]);
	let progressRing = $state<HTMLElement>();
	/** Only a quality the player picked is saved, the one the slow-start probe drops to is measured again on the next visit. */
	let quality = $state(getJSON<Partial<CosmosView>>(VIEW_KEY, {}).quality);
	let scene = $state.raw<CosmosScene | null>(null);
	let settingsOpen = $state(false);
	let system = $state.raw<SystemScene | null>(null);

	const shipDrawn = $derived(galaxyManager.unlocked && galaxyManager.introSeen && galaxyManager.home);

	/** A ship that lands mid-observation waits for its end, or the atoms paid and the discovery would be lost with the scene. Only Sol's scene observes. */
	const shownStar = $derived(scene?.mode === 'observe' || scene?.mode === 'discovery' ? null : galaxyManager.visiting);

	/** The canvas is keyed on what is visited: a second renderer on one canvas would inherit stale GL state. */
	$effect(() => {
		if (!arrow || !canvas || !progressRing) return;
		failure = null;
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
				scan: galaxyManager.scan(gameManager.tickTime),
				shipBody: galaxyManager.body ?? colony,
				shipFocus: paid === 0,
				star,
				surveyed: galaxyManager.surveyed[star] ?? [],
				trip: galaxyManager.trip,
			};
		});
		const discovered = untrack(() => [...cosmosManager.discovered]);
		const ship = untrack(() => (shipDrawn ? galaxyManager.progress : undefined));
		const focus = untrack(() => realmManager.cosmosFocus) ?? getItem(FOCUS_KEY, 'sessionStorage') ?? undefined;
		untrack(() => (realmManager.cosmosFocus = null));
		let created: CosmosScene | SystemScene | null = null;
		const abort = new AbortController();
		const { signal } = abort;
		let uninstall: (() => void) | undefined;
		(async () => {
			const tools = dev ? await import('#lib/cosmos/devTools.svelte.js') : null;
			if (visiting) {
				const { SystemScene } = await import('#lib/cosmos/system/SystemScene.svelte.js');
				const view = getJSON<Partial<CosmosView>>(VIEW_KEY, {});
				/** Built while the map's arrival run still plays, on purpose: the first shader compile (about 4 s cold) hides behind it. */
				perfTracker.action('galaxy:system');
				const instance = await SystemScene.create(target, {
					...visiting,
					hud,
					/** Only the desktop's rail draws them. */
					maps: !mobile.current,
					onSun: () => galaxyManager.findSun(visiting.star),
					onZoomOut: zoomToMap,
					orbits: view.orbits ?? true,
					quality: view.quality,
					realistic: view.realistic,
					signal,
					webgl: tools?.webglSwitch(),
				});
				if (signal.aborted) return instance.dispose();
				created = instance;
				system = instance;
				cosmosFx.canvas = target;
				cosmosFx.scene = instance;
				uninstall = tools?.installStateTools(instance);
				return;
			}
			/** Three.js is a ~280 KB gzip chunk, fetched only once the Cosmos opens. */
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
				signal,
				timestamps: dev,
			});
			if (signal.aborted) return instance.dispose();
			created = instance;
			scene = instance;
			cosmosFx.canvas = target;
			cosmosFx.scene = instance;
			uninstall = tools?.installDevTools(instance, startChart, () => {
				realmManager.cosmosPanel = null;
				tick().then(zoomToMap);
			});
		})().catch((error: unknown) => {
			if (signal.aborted) return;
			failure = error instanceof Error ? error : new Error(String(error));
			console.error('The 3D view failed to start', error);
			void reportError(failure);
		});
		return () => {
			abort.abort();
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
			/** Nobody sees a popup behind a modal, the Table, an introduction or a hidden tab, and its CSS animation would still run. */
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

	let pointer = $state.raw({ x: 0, y: 0 });
	const hovered = $derived(scene?.hovered ? COSMOS_OBJECTS_BY_ID[scene.hovered] : null);
	const view = $derived(scene ?? system);
	const chartLabel = $derived(view?.charts.label ? { star: STARS_BY_ID[view.charts.label.id], x: view.charts.label.x, y: view.charts.label.y } : null);

	/** Only the Solar System's scene has discoveries and panels that read `mode`. */
	const mode = $derived(scene?.mode);
	/** The reticle is up for an observation of the Solar System's sky, or while the colony's sky hunts for the Sun. */
	const observing = $derived(mode === 'observe' || system?.mode === 'sky');
	const research = $derived(cosmosManager.research);
	const selected = $derived(mode === 'overview' ? scene?.selected : null);
	const mapOpen = $derived(realmManager.cosmosPanel === 'map');
	let mapPanel = $state.raw<ReturnType<typeof MapPanel>>();
	const shipOpen = $derived(realmManager.cosmosPanel === 'ship');
	/** Zooming out of the widest view leaves for the stars, once the map has a measured star to show. */
	function zoomToMap() {
		if (galaxyManager.charts.length > 0 && !realmManager.shipIntroPlaying) realmManager.openMap();
	}

	/** The autopilot launches by itself: a player watching the system follows the ship instead of being cut to the Solar System. */
	let lastFlight = untrack(() => galaxyManager.flight);
	$effect.pre(() => {
		const { flight } = galaxyManager;
		const launched = flight !== null && lastFlight === null;
		lastFlight = flight;
		untrack(() => launched && system && actionable && realmManager.openMap());
	});

	/** On desktop the orbit rail lists the bodies, the Sky list only opens on demand. */
	let skyOpen = $state(wide.current && mobile.current);
	let bodiesOpen = $state(wide.current);
	const bodiesShown = $derived(
		mobile.current && bodiesOpen && !shipOpen && system?.mode === 'overview' && !system.observing && galaxyManager.colonies.some(({ star }) => star === system?.star),
	);

	/** The map is opaque, so the scene, its effects and its timers pause behind it like behind a modal. */
	const actionable = $derived(ui.activeModal === null && !realmManager.tableOpen && !realmManager.introPlaying && !mapOpen);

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
	const sceneRuns = $derived(actionable || (mapPanel?.isLeaving() ?? false));
	$effect(() => scene?.setPaused(!sceneRuns));
	$effect(() => system?.setPaused(!sceneRuns));
	$effect(() => fx?.setActive(actionable));
	$effect(() => scene?.setBuilding(research !== null));
	$effect(() => scene?.setLimit(cosmosManager.limit));
	$effect(() => {
		if (realmManager.shipIntroPlaying) return;
		scene?.setShip(shipDrawn ? galaxyManager.progress : null);
	});

	/** Away from the Earth the sheet still opens, but there is no ship to fly to, to move aside for or to tap. */
	const shipHere = $derived(shipOpen && galaxyManager.home);

	$effect(() => scene?.setShipSheet(shipHere));

	/**
	 * Declared before the effects below, which run in order. A load during the observation can lock the shipyard,
	 * so the sheet only returns where a tap would open it.
	 */
	$effect(() => {
		if (!charting || mode !== 'overview') return;
		charting = false;
		if (galaxyManager.unlocked && galaxyManager.introSeen && !realmManager.shipIntroPlaying && !mapOpen) realmManager.cosmosPanel = 'ship';
	});

	/** Opening the sheet flies to the ship from wherever the camera is, closing it flies back home. It waits for the overview and the end of the presentation. */
	$effect(() => {
		if (scene?.mode !== 'overview' || realmManager.shipIntroPlaying) return;
		const open = shipHere;
		untrack(() => (open ? scene?.focusShip() : scene?.leaveShip()));
	});

	$effect(() => {
		if (shipHere && scene?.mode === 'overview' && !realmManager.shipIntroPlaying && !scene.shipView) realmManager.cosmosPanel = null;
	});

	/** An object asked for while the scene is up. A scene still loading reads it at creation, and the effect drops what it can't fly to now. */
	$effect(() => {
		const id = realmManager.cosmosFocus;
		if (!id || !view) return;
		realmManager.cosmosFocus = null;
		untrack(() => scene?.focus(id));
	});

	const forging = $derived(SITE_IDS.filter(id => SITES[id].object && periodicManager.statuses[id].kind === 'forging').join(' '));
	$effect(() => scene?.setSiteRings(forging ? forging.split(' ') : []));

	let building: string | null = null;
	$effect(() => {
		const id = research?.id ?? null;
		if (building && !id) cosmosFx.built();
		building = id;
	});

	const studyingId = $derived(cosmosManager.studying?.id ?? null);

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

	function catchGuestStar(clientX: number, clientY: number) {
		const amount = gameManager.catchGuestStar();
		const { left, top } = canvas!.getBoundingClientRect();
		caught = amount > 0 ? { key: caughtKey++, text: `+${formatNumber(amount)}`, x: clientX - left, y: clientY - top } : null;
		const fact = GUEST_STARS[(cosmosManager.guestStars - 1) % GUEST_STARS.length];
		toastStore.info({ duration: 8000, icon: tierIconStack('star', 0), message: `${fact.name}: ${fact.text}`, title: 'Guest star caught' });
	}

	/** `observe` runs first and leaves the overview at once, so closing the sheet starts no flight home and a refusal leaves the sheet open. */
	function startChart() {
		const star = galaxyManager.nextChart;
		if (!star || !scene?.observe(star, () => true)) return;
		perfTracker.action('galaxy:chart');
		charting = true;
		realmManager.cosmosPanel = null;
	}

	/** Closes what is open over the scene, one thing per press. */
	function closeTop() {
		if (settingsOpen) settingsOpen = false;
		else if (shipOpen) realmManager.cosmosPanel = null;
		else if (skyOpen) skyOpen = false;
		else if (view?.mode === 'overview') view.selected = null;
	}

	function focusFromList(id: string) {
		if (!wide.current) skyOpen = false;
		scene?.focus(id);
	}
</script>

<svelte:window
	onkeydown={event => {
		if (event.key === 'Escape' && mobile.current) settingsOpen = false;
	}}
	onpointermove={event => (pointer = { x: event.clientX, y: event.clientY })}
/>

{#if !mobile.current}
	<HudKeys
		enabled={actionable && !realmManager.shipIntroPlaying && view !== null}
		onEscape={closeTop}
	/>
{/if}

{#snippet shipSheet()}
	<!-- On desktop the sheet takes the Sky list's column on the left: the realm switcher owns the bottom right corner. -->
	<div
		class={[
			'absolute inset-x-3 bottom-[calc(var(--cosmos-dock-height)+0.75rem)] z-20 flex flex-col md:inset-x-auto md:top-28 md:bottom-auto md:left-4 md:max-h-[calc(100%-17rem)] md:w-96',
			/** On a phone the top half stays free for the ship seen over the Solar System, and at another star the list needs that room. */
			galaxyManager.visiting === null ? 'max-h-[calc(50%-var(--cosmos-dock-height)-0.75rem)]' : 'max-h-[55dvh]',
		]}
	>
		<ShipPanel
			onChart={startChart}
			onClose={() => (realmManager.cosmosPanel = null)}
		/>
	</div>
{/snippet}

<div
	class="fixed inset-x-0 bottom-[var(--mobile-dock-height,0px)] z-45 select-none bg-black text-white lg:left-18"
	style:top="var(--banner-height)"
	in:lookUp|global
	out:lookUp|global={{ duration: 600, easing: cubicIn }}
>
	<div class="absolute inset-0 overflow-hidden">
		{#key `${shownStar ?? 'sol'}:${attempt}`}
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
			<StarLabel
				from={system?.star ?? 'sol'}
				label={chartLabel}
			/>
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

		<CosmosHeader
			bind:bodiesOpen
			{mapOpen}
			onMap={() => (mapOpen ? mapPanel?.close() : realmManager.openMap())}
			bind:quality
			{scene}
			bind:settingsOpen
			{shipOpen}
			bind:skyOpen
			{view}
		/>

		<Reticle
			bind:arrow
			colonySky={system !== null}
			faint={view?.faint ?? false}
			{observing}
			onStop={() => view?.stopObserving()}
			bind:progress={progressRing}
		/>

		{#if failure}
			<SceneFailure
				{failure}
				onRetry={() => {
					failure = null;
					attempt++;
				}}
			/>
		{:else if system}
			<SystemHud
				listOpen={bodiesShown}
				onListClose={() => (bodiesOpen = false)}
				scene={system}
			/>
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
					class="absolute inset-x-3 bottom-[calc(var(--cosmos-dock-height)+0.75rem)] z-20 flex max-h-[55dvh] flex-col md:inset-x-auto md:bottom-40 md:left-4 md:top-28 md:max-h-none md:w-[26rem] lg:bottom-60"
				>
					<SkyPanel
						onBuyInstrument={(id, event) => cosmosManager.purchaseInstrument(id) && cosmosFx.instrument(event)}
						onClose={() => (skyOpen = false)}
						onFocus={focusFromList}
						onStudy={id => gameManager.studyCosmosObject(id)}
					/>
				</div>
			{/if}
			{#if !mobile.current}
				<SkyDeck
					{scene}
					shipHome={shipDrawn}
					{skyOpen}
				/>
			{:else if selected && !shipOpen && (wide.current || !skyOpen)}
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
			<SkyActions
				{actionable}
				{scene}
				selected={!!selected}
				{shipOpen}
				{skyOpen}
			/>
		{:else if mode === 'discovery'}
			<DiscoveryCard {scene} />
		{/if}

		{#if mapOpen}
			<MapPanel
				bind:this={mapPanel}
				builtStar={failure ? galaxyManager.location : (system?.star ?? (scene ? 'sol' : null))}
				onClose={() => (realmManager.cosmosPanel = null)}
			/>
		{/if}
	</div>
</div>

<style>
	.starlight-popup {
		animation: starlight-rise 1.2s ease-out both;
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
