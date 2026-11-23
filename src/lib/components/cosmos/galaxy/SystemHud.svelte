<script lang="ts">
	import { CurrenciesTypes } from '#data/currencies.js';
	import { starColor, STARS_BY_ID } from '#data/stars.js';
	import { generateSystem } from '#data/systems.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import type { SystemScene } from '#lib/cosmos/system/SystemScene.svelte.js';
	import { formatNumber } from '#lib/utils.js';
	import ActionButton from '#components/cosmos/ActionButton.svelte';
	import Currency from '#components/ui/Currency.svelte';
	import { Flag, Orbit } from '@lucide/svelte';

	interface Props {
		scene: SystemScene;
	}

	let { scene }: Props = $props();

	const star = $derived(STARS_BY_ID[scene.star]);
	const system = $derived(generateSystem(star));
	const world = $derived(system.bodies[system.colony]);
	const colony = $derived(galaxyManager.colonies.some(({ star: id }) => id === scene.star));
	const surveyed = $derived(galaxyManager.surveyed[scene.star] ?? []);
	/** A string so the once-a-second clock only reruns the effect when a signal appears. */
	const signalKey = $derived(galaxyManager.signals(gameManager.tickTime).join(' '));

	$effect(() => scene.setBodies(signalKey ? signalKey.split(' ').map(Number) : [], surveyed));
	$effect(() => scene.setShip(galaxyManager.body ?? system.colony, galaxyManager.trip));

	function found() {
		if (galaxyManager.foundColony(gameManager.clock())) scene.focusShip();
	}
</script>

<!-- Under the header's Starlight on a phone, where it takes a row of its own. -->
<div class="pointer-events-none absolute top-40 left-3 z-10 flex flex-col gap-0.5 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)] sm:top-8 sm:left-4">
	<h2
		class="text-xl font-bold"
		style:color={starColor(star)}
	>
		{star.name}
	</h2>
	<p class="text-xs text-white/55 tabular-nums">{surveyed.length} of {system.bodies.length} bodies</p>
	<p class="flex items-center gap-1.5 text-xs font-semibold text-cosmos-reticle tabular-nums">
		<Orbit
			aria-hidden="true"
			size={13}
		/>
		{galaxyManager.systems} Systems
	</p>
	<p class="flex items-center gap-1.5 font-mono text-xs text-[#ff9e7a] tabular-nums">
		<Currency
			name={CurrenciesTypes.COLONISTS}
			size={13}
		/>
		{formatNumber(currenciesManager.getAmount(CurrenciesTypes.COLONISTS))} Colonists
	</p>
</div>

<div class={['pointer-events-none absolute inset-x-3 bottom-(--cosmos-dock-height) z-10 flex flex-col items-center gap-2 pt-6 pb-3 *:pointer-events-auto md:inset-x-6 lg:pb-6', realmManager.cosmosPanel === 'ship' && 'max-md:hidden']}>
	{#if !colony}
		<ActionButton
			hint="system-colony"
			icon={Flag}
			label="Found colony"
			onclick={found}
			sub="+{formatNumber(world.colonists)} Colonists"
		/>
		<p class="max-w-md text-center text-xs text-white/55 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]">{world.name} can hold a colony. Founding it is free.</p>
	{/if}
</div>
