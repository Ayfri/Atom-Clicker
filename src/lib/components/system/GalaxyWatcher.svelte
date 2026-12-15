<script lang="ts">
	import { ELEMENTS } from '#data/elements.js';
	import { STARS_BY_ID } from '#data/stars.js';
	import { type DriveId, DRIVES, isDriveId, PAID_PART_IDS, PAID_PARTS, type PaidPartId, type ShieldId, SHIELDS, SHIPYARD_ELEMENTS } from '#data/starship.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { toastStore } from '#stores/toasts.svelte.js';
	import { ui } from '#stores/ui.svelte.js';
	import { Rocket } from '@lucide/svelte';
	import { untrack } from 'svelte';

	const SHIPYARD_NAMES = SHIPYARD_ELEMENTS.map(z => ELEMENTS[z - 1].name).join(' and ');

	function visit(panel: 'ship' | null) {
		realmManager.tableOpen = false;
		realmManager.openCosmos();
		realmManager.cosmosPanel = panel;
	}

	let buildableBefore = new Set<PaidPartId>();
	let buyableUpgrades = new Set<DriveId | ShieldId>();
	let upgradeLoads = -1;
	let landedBefore = untrack(() => galaxyManager.landed);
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

	/** Announces each drive or shield the moment it can be bought, the Starship button keeps its dot while any is left. A load is no news. */
	$effect(() => {
		const buyable = new Set(galaxyManager.buyableUpgrades);
		const { loads } = periodicManager;
		const fresh = loads === upgradeLoads ? [...buyable].filter(id => !buyableUpgrades.has(id)) : [];
		buyableUpgrades = buyable;
		upgradeLoads = loads;
		for (const id of fresh) {
			toastStore.info({
				action: () => visit('ship'),
				actionLabel: 'Open the shipyard',
				icon: Rocket,
				message: isDriveId(id) ? `The ${DRIVES[id].title.toLowerCase()} is in reach with your Colonists.` : 'The test held and your Colonists cover it.',
				title: isDriveId(id) ? `${DRIVES[id].name} drive can be bought` : `${SHIELDS[id].name} can be fitted`,
			});
		}
	});

	/**
	 * Only `tick` sets a landing and a save load clears it: a load never announces one, a flight that ended with the game closed does.
	 * With the star map open in front of the player, its own arrival run is the announcement.
	 */
	$effect(() => {
		const landed = galaxyManager.landed;
		const fresh = landed !== null && landed !== landedBefore;
		landedBefore = landed;
		if (!fresh) return;
		const watching = untrack(() => realmManager.view === 'cosmos' && realmManager.cosmosPanel === 'map' && !realmManager.tableOpen && ui.activeModal === null) && !document.hidden;
		if (watching) return;
		const { name } = STARS_BY_ID[landed.star];
		const colonized = untrack(() => galaxyManager.colonies.some(colony => colony.star === landed.star));
		toastStore.info(
			landed.star === 'sol' ?
				{ action: () => visit('ship'), actionLabel: 'Open the shipyard', icon: Rocket, message: 'The ship is parked by the Earth again.', title: `${galaxyManager.drive.name} is back home` }
			:	{
					action: () => visit(null),
					actionLabel: 'Explore the system',
					icon: Rocket,
					message: `The ship is in orbit of ${name}.${colonized ? '' : ' Found a colony to explore its worlds.'}`,
					title: `${galaxyManager.drive.name} reached ${name}`,
				},
		);
	});
</script>
