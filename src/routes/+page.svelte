<script lang="ts">
	import { COLLIDER_REFRESH_MS } from '#data/collider.js';
	import { FeatureTypes } from '#data/features.js';
	import { colliderManager } from '#helpers/managers/ColliderManager.svelte.js';
	import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
	import { quarksManager } from '#helpers/managers/QuarksManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { perfMonitor } from '#helpers/perf/PerfMonitor.js';
	import { perfTracker } from '#helpers/perf/perfTracker.js';
	import { reveals } from '#helpers/reveals.svelte.js';
	import { getItem, getJSON, isLocalStorageUnavailable, setItem } from '#helpers/safeLocalStorage.js';
	import { autoBuyManager } from '#stores/autoBuy.svelte.js';
	import { autoSave } from '#stores/autoSave.svelte.js';
	import { autoUpgradeManager } from '#stores/autoUpgrade.svelte.js';
	import { changelog } from '#stores/changelog.svelte.js';
	/** Side-effect import: builds the install store at load, it pushes the installed app flag into the game. */
	import '#stores/install.svelte.js';
	import { leaderboard } from '#stores/leaderboard.svelte.js';
	import { saveRecovery } from '#stores/saveRecovery.svelte.js';
	import { supabaseAuth } from '#stores/supabaseAuth.svelte.js';
	import { toastStore } from '#stores/toasts.svelte.js';
	import { mobile, ui } from '#stores/ui.svelte.js';
	import Canvas from '#components/game/Canvas.svelte';
	import Levels from '#components/game/Levels.svelte';
	import FlightLine from '#components/layout/FlightLine.svelte';
	import GoalLine from '#components/layout/GoalLine.svelte';
	import NavBar from '#components/layout/NavBar.svelte';
	import RealmFooter from '#components/layout/RealmFooter.svelte';
	import RealmSwitcher from '#components/layout/RealmSwitcher.svelte';
	import RemoteBanner from '#components/layout/RemoteBanner.svelte';
	import Toaster from '#components/layout/Toaster.svelte';
	import OfflineProgress from '#components/modals/OfflineProgress.svelte';
	import SaveRecovery from '#components/modals/SaveRecovery.svelte';
	import AtomRealm from '#components/realms/AtomRealm.svelte';
	import PhotonRealm from '#components/realms/PhotonRealm.svelte';
	import RadiationRealm from '#components/realms/RadiationRealm.svelte';
	import AppWatcher from '#components/system/AppWatcher.svelte';
	import AutoSaveIndicator from '#components/system/AutoSaveIndicator.svelte';
	import CosmosWatcher from '#components/system/CosmosWatcher.svelte';
	import GalaxyWatcher from '#components/system/GalaxyWatcher.svelte';
	import PeriodicWatcher from '#components/system/PeriodicWatcher.svelte';
	import { onMount, untrack, type Component } from 'svelte';

	const realmComponents: Record<string, Component> = { AtomRealm, PhotonRealm, RadiationRealm };

	const selectedIndex = $derived(realmManager.selectedIndex);

	/**
	 * The next visit opens on what was on screen: the Cosmos, its star map or shipyard sheet and the Periodic Table over either. The Cosmos comes
	 * back at once, the map, the sheet and the Table once the save is loaded: a load closes all three, and they only open on a save that has them.
	 */
	const VIEW_KEY = 'atomic-clicker-view';
	const lastView = getJSON<{ cosmos?: boolean; map?: boolean; ship?: boolean; table?: boolean }>(VIEW_KEY, {});
	let viewRestored = $state(false);
	realmManager.cosmosOpen = lastView.cosmos === true;
	$effect(() => {
		const view = { cosmos: realmManager.cosmosOpen, map: realmManager.cosmosPanel === 'map', ship: realmManager.cosmosPanel === 'ship', table: realmManager.tableOpen };
		if (viewRestored) setItem(VIEW_KEY, JSON.stringify(view));
	});

	autoBuyManager.init();
	autoSave.init();
	autoUpgradeManager.init();
	leaderboard.init();

	const SAVE_INTERVAL = 1000;
	const CLOUD_PULL_WARNING_THRESHOLD_MS = 5_000;
	/**
	 * Gaps up to a second are paid in full at the online rate, covering stalled frames and background tabs, whose timers
	 * run at 1 Hz. Anything longer means the tab was frozen or throttled to one timer per minute, see `awayMs`.
	 */
	const MAX_ONLINE_GAP_MS = 1000;
	/**
	 * Production is committed on a timer at this rate, not from a rAF loop: a pending rAF makes Chrome run a full main
	 * frame at the display rate (179 per second on a 179 Hz screen), while the counters only change at 50 Hz.
	 */
	const COMMIT_INTERVAL_MS = 20;
	/** Everything but the counters reads through `realmManager.slow`, refreshed at 10 Hz. */
	const COMMITS_PER_PULSE = 5;
	let commits = 0;
	let hasCheckedCloudSaveOnLoad = false;
	let accountBootstrapped = $state(false);
	let lastUpdateTime = 0;
	let pendingAtoms = 0;
	/** Time past `MAX_ONLINE_GAP_MS`, piled up while hidden and paid at the offline rates once the player is back. */
	let awayMs = 0;
	let quarkUserId: string | null = null;

	function commitPendingAtoms() {
		if (pendingAtoms <= 0) return;
		gameManager.addAtoms(pendingAtoms);
		pendingAtoms = 0;
	}

	function update() {
		const now = performance.now();
		const elapsed = now - lastUpdateTime;
		perfTracker.commit(elapsed - COMMIT_INTERVAL_MS);
		const paidMs = Math.min(elapsed, MAX_ONLINE_GAP_MS);
		pendingAtoms += ((gameManager.atomsPerSecond + gameManager.clickPower * gameManager.autoClicksPerSecond) * paidMs) / 1000;
		lastUpdateTime = now;
		commitPendingAtoms();
		cosmosManager.radiate(paidMs);
		if (++commits % COMMITS_PER_PULSE === 0) realmManager.pulse();
		perfTracker.track('loop:commit', now);
		perfTracker.flushAfter();

		awayMs += elapsed - paidMs;
		if (document.hidden) return;
		if (awayMs > 0 && gameManager.catchUpOffline(awayMs) && !ui.activeModal) ui.openModal(OfflineProgress);
		awayMs = 0;
	}

	async function checkCloudSaveOnLoad() {
		if (hasCheckedCloudSaveOnLoad || !supabaseAuth.isAuthenticated) return;
		hasCheckedCloudSaveOnLoad = true;

		try {
			const stamp = await supabaseAuth.getCloudSaveStamp();
			if (stamp?.inGameTime != null) {
				const cloudAhead = stamp.inGameTime > (gameManager.inGameTime || 0) + CLOUD_PULL_WARNING_THRESHOLD_MS;
				supabaseAuth.adoptCloudSave(stamp.lastSaveDate, cloudAhead);
				if (cloudAhead) {
					toastStore.warning({
						action: () => ui.openSettings('cloud'),
						actionLabel: 'Open Cloud Save',
						title: 'Cloud Save Available',
						message: 'Your cloud save has more play time. Load it, or save this device over it.',
						duration: 12_000,
					});
				}
			}
		} catch (error) {
			console.warn('Cloud save check failed:', error);
		}
		announceCloudSave();
	}

	/** Said once per account, since the auto-save is on without having been asked for. */
	function announceCloudSave() {
		const key = `cloudSavePromptSeen:${supabaseAuth.user?.id}`;
		if (!autoSave.enabled || supabaseAuth.cloudConflict || getItem(key)) return;
		setItem(key, 'true');
		toastStore.info({
			action: () => ui.openSettings('cloud'),
			actionLabel: 'Change',
			duration: 15_000,
			message: 'Your progress now saves to your account every 30 seconds. You can turn it off in Settings.',
			title: 'Cloud Save Is On',
		});
	}

	function announceBigUpdate() {
		const bigUpdate = changelog.takeBigUpdate();
		if (!bigUpdate || !gameManager.settings.gameplay.updateNews) return;
		toastStore.info({
			action: () => ui.openSettings('changelog'),
			actionLabel: "See what's new",
			duration: 0,
			message: 'A big update is out.',
			title: bigUpdate,
		});
	}

	/** Account bootstrap is network-bound, so it runs beside the game loop instead of delaying it. */
	async function bootstrapAccount() {
		await supabaseAuth.init();
		void perfMonitor.open();

		quarkUserId = supabaseAuth.user?.id ?? null;
		await Promise.all([quarkUserId ? quarksManager.sync() : Promise.resolve(), checkCloudSaveOnLoad()]);
		accountBootstrapped = true;
	}

	$effect(() => {
		const userId = supabaseAuth.user?.id ?? null;
		const authenticated = supabaseAuth.isAuthenticated;
		if (!accountBootstrapped) return;

		untrack(() => {
			if (userId !== quarkUserId) {
				quarkUserId = userId;
				if (userId) quarksManager.sync();
				else quarksManager.clear();
			}
			if (authenticated) checkCloudSaveOnLoad();
		});
	});

	/** The installed app pays its Quarks once per account, after a sync has proven the session and the connection. */
	$effect(() => {
		if (gameManager.installedApp && quarksManager.hasSynced) untrack(() => void quarksManager.claimAppReward());
	});

	/** Quests roll over at UTC midnight, a tab left open overnight resyncs then instead of keeping yesterday's quests and counters. */
	$effect(() => {
		if (!quarksManager.dayKey) return;
		const timer = setTimeout(() => quarksManager.sync(), Date.parse(quarksManager.dayKey) + 86_400_000 - Date.now() + 1000);
		return () => clearTimeout(timer);
	});

	/** Signing in or out swaps the player half of the Collider state, so it re-syncs on each change. */
	$effect(() => {
		if (!accountBootstrapped || !gameManager.features[FeatureTypes.COLLIDER]) return;

		const signedIn = supabaseAuth.isAuthenticated;
		untrack(() => colliderManager.sync(signedIn));
		const interval = setInterval(() => colliderManager.sync(), COLLIDER_REFRESH_MS);
		return () => clearInterval(interval);
	});

	onMount(() => {
		gameManager.initialize();
		/** The `slow` readers rendered before the save was loaded. */
		realmManager.pulse();
		if (lastView.ship === true && realmManager.cosmosOpen && galaxyManager.unlocked && galaxyManager.introSeen) realmManager.cosmosPanel = 'ship';
		else if (lastView.map === true && realmManager.cosmosOpen && galaxyManager.charts.length > 0) realmManager.cosmosPanel = 'map';
		if (lastView.table === true && periodicManager.unlocked && periodicManager.introSeen) realmManager.tableOpen = true;
		viewRestored = true;

		if (isLocalStorageUnavailable()) {
			toastStore.warning({
				title: 'Progress Will Not Be Saved',
				message: 'Your browser is blocking storage for this page, so the game cannot save locally. Sign in to save to the cloud, or allow site data.',
				duration: 20_000,
			});
		}

		if (gameManager.offlineProgressSummary && !ui.activeModal) {
			ui.openModal(OfflineProgress);
		}

		announceBigUpdate();
		reveals.arm();

		lastUpdateTime = performance.now();
		const commitLoop = setInterval(update, COMMIT_INTERVAL_MS);

		const saveGame = () => {
			const start = performance.now();
			try {
				commitPendingAtoms();
				gameManager.save();
			} catch (e) {
				console.error('Failed to save game:', e);
			}
			perfTracker.track('loop:save', start);
		};
		const saveLoop = setInterval(saveGame, SAVE_INTERVAL);

		/** The last event a closing tab reliably fires, phones included, where beforeunload and pagehide are often skipped. */
		const saveOnHide = () => {
			if (!document.hidden) return;
			saveGame();
			autoSave.flush();
		};
		document.addEventListener('visibilitychange', saveOnHide);

		perfMonitor.start();
		bootstrapAccount();
		void leaderboard.fetchPlayerCount();

		return () => {
			document.removeEventListener('visibilitychange', saveOnHide);
			clearInterval(saveLoop);
			clearInterval(commitLoop);
			commitPendingAtoms();
			gameManager.cleanup();
			perfMonitor.stop();
		};
	});
</script>

<div class="flex flex-col min-h-dvh">
	<RemoteBanner />
	<FlightLine />
	{#if gameManager.settings.gameplay.goalLine}
		<GoalLine />
	{/if}
	<NavBar />
	<Toaster />
	<AutoSaveIndicator />
	<AppWatcher />
	<CosmosWatcher />
	<GalaxyWatcher />
	<PeriodicWatcher />
	<Canvas />
	<RealmSwitcher />

	<main
		class="relative flex-1 overflow-clip lg:pb-4 transition-all duration-300"
		style="padding-top: calc(3rem + var(--banner-height));"
	>
		{#if gameManager.features[FeatureTypes.LEVELS]}
			<Levels />
		{/if}

		<!-- Realms sit side by side and swing in like the faces of a cube, the leaving one first, the arriving one after
		     a short delay adding up to REALM_SWITCH_MS. Layout containment makes the panel the containing block of its fixed
		     children, even with reduced motion where it has no transform. -->
		{#each realmManager.availableRealms as realm, i (realm.id)}
			{const RealmComponent = $derived(realmComponents[realm.componentId])}
			{const background = $derived(quarksManager.theme(realm.id)?.background ?? realm.background)}
			{const side = $derived(Math.sign(i - selectedIndex))}

			<!-- `content-visibility` hides off-screen realms, `transition-discrete` holds it visible until the swing out ends.
			     Below opacity 1 the opaque `bg-page` keeps the `backdrop-blur` children from lightening. A leaving panel catches clicks
			     with `::after`: toggling the inherited `pointer-events` restyles the whole realm. -->
			<div
				class="absolute inset-x-0 bottom-0 overflow-hidden bg-page contain-layout transition-[content-visibility,opacity,transform] transition-discrete motion-reduce:transform-none! {(
					side
				) ?
					'[content-visibility:hidden] duration-500 ease-[cubic-bezier(0.55,0,1,0.45)] opacity-0 after:absolute after:inset-0 after:z-1000'
				:	'z-1 delay-100 duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] opacity-100'}"
				style="top: {mobile.current ? 'var(--banner-height)' : '0'}; bottom: var(--mobile-nav-height, 0px); transform: {side ?
					`translateX(${side * 70}%) perspective(1200px) rotateY(${side * 35}deg) scale(0.8)`
				:	'translateX(0)'}; {background ? `background-image: ${background};` : ''}"
			>
				<!-- On phones the realm background runs behind the level bar while the content scrolls below it. -->
				<div
					class="absolute inset-0 overflow-y-auto custom-scrollbar"
					style:top={mobile.current && gameManager.features[FeatureTypes.LEVELS] ? '3rem' : undefined}
				>
					<div class="flex flex-col min-h-full">
						<div class="flex-1">
							<RealmComponent />
						</div>
						<RealmFooter />
					</div>
				</div>
			</div>
		{/each}

		{#if realmManager.view === 'cosmos'}
			<!-- Its chunk and Three.js only load once the player opens it. -->
			{#await import('#components/cosmos/Cosmos.svelte') then { default: Cosmos }}
				<Cosmos />
			{/await}
		{/if}

		{#if realmManager.tableOpen && periodicManager.unlocked}
			<!-- A page-level view like the Cosmos, its chunk only loads once the player opens it. -->
			{#await import('#components/cosmos/periodic/TableView.svelte') then { default: TableView }}
				<TableView />
			{:catch}
				<span hidden {@attach () => void (realmManager.tableOpen = false)}></span>
			{/await}
		{/if}

		{#if realmManager.introPlaying && periodicManager.unlocked}
			<!-- Plays over the Cosmos or the Table, its chunk loads with the first play. -->
			{#await import('#components/cosmos/periodic/TableIntro.svelte') then { default: TableIntro }}
				<TableIntro />
			{:catch}
				<span hidden {@attach () => void (realmManager.introPlaying = false)}></span>
			{/await}
		{/if}

		{#if saveRecovery.hasError}
			<SaveRecovery onClose={() => saveRecovery.clearError()} />
		{/if}
	</main>
</div>
