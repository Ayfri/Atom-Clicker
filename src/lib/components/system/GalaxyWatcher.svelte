<script lang="ts">
	import { ELEMENTS } from '#data/elements.js';
	import { PAID_PART_IDS, PAID_PARTS, type PaidPartId, SHIPYARD_ELEMENTS } from '#data/starship.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { toastStore } from '#stores/toasts.svelte.js';
	import { Rocket } from '@lucide/svelte';
	import { untrack } from 'svelte';

	const SHIPYARD_NAMES = SHIPYARD_ELEMENTS.map(z => ELEMENTS[z - 1].name).join(' and ');

	function visit(panel: 'ship' | null) {
		realmManager.tableOpen = false;
		realmManager.openCosmos();
		realmManager.cosmosPanel = panel;
	}

	let buildableBefore = new Set<PaidPartId>();
	let loadsBefore = -1;
	let wasUnlocked = false;

	/** Announces the shipyard opening and the parts that become buildable. Elements are only identified in the Table, so the player is never looking at the sky then. */
	$effect(() => {
		const { identifiedSet, loads } = periodicManager;
		const { introSeen, unlocked } = galaxyManager;
		const buildable = new Set(PAID_PART_IDS.filter(id => PAID_PARTS[id].elements.every(z => identifiedSet.has(z))));
		/** A loaded save replaces the whole state, that is no news, and an introduction plays its own show. */
		const silent = loads !== loadsBefore || untrack(() => realmManager.introPlaying || realmManager.shipIntroPlaying);
		const opened = !silent && unlocked && !wasUnlocked;
		const fresh = silent || !unlocked || !introSeen ? [] : PAID_PART_IDS.filter(id => buildable.has(id) && !buildableBefore.has(id));
		buildableBefore = buildable;
		loadsBefore = loads;
		wasUnlocked = unlocked;

		if (opened) {
			toastStore.info({
				action: () => visit(null),
				actionLabel: 'Open the Cosmos',
				icon: Rocket,
				message: `With ${SHIPYARD_NAMES} identified, a starship can take shape by the Earth.`,
				title: 'A shipyard opens in orbit',
			});
		}

		for (const id of fresh) {
			toastStore.info({
				action: () => visit('ship'),
				actionLabel: 'Open the shipyard',
				icon: Rocket,
				message: 'Every element it needs is identified.',
				title: `${PAID_PARTS[id].name} can be built`,
			});
		}
	});
</script>
