import { CURRENCIES, CurrenciesTypes } from '#data/currencies.js';
import { RealmTypes, type RealmType } from '#data/realms.js';
import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
import { perfTracker } from '#helpers/perf/perfTracker.js';
import type { Currency } from '#lib/types/game.js';
import { untrack } from 'svelte';

/** Delay plus duration of the arriving realm's swing in `+page.svelte`, rects measured before it ends are still transformed. */
export const REALM_SWITCH_MS = 800;

export interface RealmConfig {
	background?: string;
	/** Tint of the light sweep played when switching to this realm. */
	color: string;
	componentId: string;
	currency: Currency;
	id: RealmType;
	title: string;
}

class RealmManager {
	/** Cosmos object the scene flies to next, read once. */
	cosmosFocus = $state<string | null>(null);
	/**
	 * The panel the Cosmos shows over its scene. It closes with the Cosmos and on a save load, and stays up under the Table, which gives the player
	 * back the ship they left. The map covers the scene, which pauses behind it, the shipyard sheet does not.
	 */
	cosmosPanel = $state<'map' | 'ship' | null>(null);
	/** Element the introduction opens the Table on, read once when it ends. */
	introFocus: number | null = null;
	/** The Periodic Table's introduction covers the whole page while it plays. */
	introPlaying = $state(false);
	/** The shipyard's presentation plays over the Cosmos scene, which keeps rendering behind it. It ends with the Cosmos, the Table and a save load. */
	shipIntroPlaying = $state(false);
	/** Element the Table selects on its next mount, read once. */
	tableFocus = $state<number | null>(null);

	#cosmosOpen = $state(false);
	/** Bumped every 5th commit: reads through `slow` follow it, not the 50 Hz values they read. */
	#pulse = $state(0);
	#tableOpen = $state(false);

	/** The Cosmos is a view above the realms, opened from any of them, the selected realm stays underneath. */
	get cosmosOpen() {
		return this.#cosmosOpen;
	}

	set cosmosOpen(open: boolean) {
		this.#cosmosOpen = open;
		if (!open) {
			this.cosmosPanel = null;
			this.shipIntroPlaying = false;
		}
	}

	/** The Periodic Table is a page-level view above every realm and the Cosmos. */
	get tableOpen() {
		return this.#tableOpen;
	}

	set tableOpen(open: boolean) {
		this.#tableOpen = open;
		if (open) this.shipIntroPlaying = false;
	}

	get selectedRealmId() {
		return gameManager.selectedRealmId;
	}

	realms: RealmConfig[] = [
		{
			background:
				'radial-gradient(circle at 10% 20%, color-mix(in srgb, var(--color-accent-400), transparent 88%) 0%, color-mix(in srgb, var(--color-accent-400), transparent 92%) 30%, transparent 60%), radial-gradient(circle at 95% 90%, color-mix(in srgb, var(--color-accent-400), transparent 88%) 0%, color-mix(in srgb, var(--color-accent-400), transparent 92%) 25%, transparent 50%)',
			color: 'var(--color-accent-400)',
			componentId: 'AtomRealm',
			currency: CURRENCIES[CurrenciesTypes.ATOMS],
			id: RealmTypes.ATOMS,
			title: 'Atoms Realm',
		},
		{
			background:
				'linear-gradient(135deg, color-mix(in srgb, var(--color-realm-500), transparent 90%) 0%, color-mix(in srgb, var(--color-realm-950), transparent 90%) 50%, color-mix(in srgb, var(--color-realm-500), transparent 90%) 100%)',
			color: 'var(--color-realm-400)',
			componentId: 'PhotonRealm',
			currency: CURRENCIES[CurrenciesTypes.PHOTONS],
			id: RealmTypes.PHOTONS,
			title: 'Photon Realm',
		},
		{
			background:
				'radial-gradient(circle at 30% 30%, rgba(30, 70, 32, 0.15) 0%, transparent 50%), radial-gradient(circle at 70% 70%, rgba(57, 255, 20, 0.1) 0%, transparent 40%)',
			color: 'var(--color-radiation)',
			componentId: 'RadiationRealm',
			currency: CURRENCIES[CurrenciesTypes.ELECTRONS],
			id: RealmTypes.RADIATION,
			title: 'Radiation Realm',
		},
	];

	get availableRealms() {
		return this.realms.filter(r => gameManager.realms[r.id]?.unlocked);
	}

	get selectedIndex() {
		return this.availableRealms.findIndex(r => r.id === this.selectedRealmId);
	}

	/** What fills the screen. */
	get view(): RealmType | 'cosmos' {
		return this.cosmosOpen && cosmosManager.unlocked ? 'cosmos' : this.selectedRealmId;
	}

	/**
	 * What the hints may point at: the Periodic Table covers whatever is on screen, the shipyard sheet takes over the Cosmos controls under it,
	 * and the Cosmos of a star system the ship is parked at has its own scope.
	 */
	get hintScope(): RealmType | 'cosmos' | 'map' | 'ship' | 'system' | 'table' {
		if (this.tableOpen) return 'table';
		if (this.cosmosPanel) return this.cosmosPanel;
		return this.view === 'cosmos' && galaxyManager.visiting !== null ? 'system' : this.view;
	}

	pulse() {
		this.#pulse++;
	}

	/** For UI that may lag 100 ms: reruns on `pulse()` only, so a click handler recomputes from the game state instead of reading the result. */
	slow<T>(read: () => T): T {
		this.#pulse;
		return untrack(read);
	}

	/**
	 * An off-screen realm stays mounted, a value read through this freezes there instead of rerunning on every atom commit.
	 * The opaque Cosmos and Periodic Table hide the selected realm too. On screen it goes through `slow`, `fast` is for counters.
	 */
	live<T>(realm: RealmType, read: () => T, fast = false): T {
		if (this.selectedRealmId !== realm || this.view === 'cosmos' || this.tableOpen) return untrack(read);
		return fast ? read() : this.slow(read);
	}

	/** `objectId` is the Cosmos object the view flies to once it is up. */
	openCosmos(objectId?: string) {
		perfTracker.action('cosmos:open');
		this.cosmosFocus = objectId ?? null;
		this.cosmosOpen = true;
	}

	/** Opens the star map from anywhere: it lives in the Cosmos, above the Table it closes. */
	openMap() {
		perfTracker.action('galaxy:map');
		this.tableOpen = false;
		if (!this.cosmosOpen) this.openCosmos();
		this.cosmosPanel = 'map';
	}

	/** Opens the shipyard sheet from anywhere, over the Cosmos it opens and the Table it closes. A player who never saw its presentation gets it first, from the Cosmos. */
	openShip() {
		perfTracker.action('galaxy:ship');
		this.tableOpen = false;
		if (!this.cosmosOpen) this.openCosmos();
		if (galaxyManager.unlocked && galaxyManager.introSeen) this.cosmosPanel = 'ship';
	}

	/** `z` is the element the Table selects when it opens, a player who never saw the introduction gets it first. */
	openTable(z?: number) {
		if (!periodicManager.unlocked) return;
		if (!periodicManager.introSeen) return this.playIntro(z ?? null);
		perfTracker.action('periodic:open');
		this.tableFocus = z ?? null;
		this.tableOpen = true;
	}

	/** `focus` is the element the Table opens on once the introduction ends with "Open the Table". */
	playIntro(focus: number | null = null) {
		if (!periodicManager.unlocked) return;
		perfTracker.action('periodic:intro');
		this.introFocus = focus;
		this.introPlaying = true;
	}

	playShipIntro() {
		perfTracker.action('galaxy:intro');
		this.shipIntroPlaying = true;
	}

	/** A loaded save can lock the Table, so nothing that shows it stays set. */
	resetTable() {
		this.introFocus = null;
		this.introPlaying = false;
		this.tableOpen = false;
	}

	selectRealm(id: RealmType) {
		if (this.realms.find(r => r.id === id && gameManager.realms[r.id]?.unlocked)) {
			perfTracker.action(`realm:${id}`);
			gameManager.selectedRealmId = id;
		}
	}
}

export const realmManager = new RealmManager();
gameManager.beforeLoad = () => {
	realmManager.resetTable();
	realmManager.cosmosPanel = null;
	realmManager.shipIntroPlaying = false;
};
