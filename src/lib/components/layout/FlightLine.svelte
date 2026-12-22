<script lang="ts">
	import { STARS_BY_ID } from '#data/stars.js';
	import { flightLeft } from '#data/starship.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { formatDuration } from '#lib/utils.js';
	import { mobile } from '#stores/ui.svelte.js';
	import { flightBar } from '#components/cosmos/galaxy/flightBar.js';
	import { Rocket } from '@lucide/svelte';
</script>

<!-- The line on the realm area's top edge covers nothing. The label is desktop only: on a phone it would sit on the level bar. -->
{#if galaxyManager.flight && realmManager.view !== 'cosmos' && !realmManager.tableOpen}
	{const flight = $derived(galaxyManager.flight)}
	{const name = $derived(STARS_BY_ID[flight.to].name)}
	{const left = $derived(formatDuration(flightLeft(flight, gameManager.tickTime)))}
	<div
		class="pointer-events-none fixed inset-x-0 z-20 lg:left-18"
		style:top="var(--banner-height)"
	>
		<div class="h-0.5 bg-white/10">
			<div
				class="h-full origin-left bg-cosmos-workshop"
				{@attach flightBar(flight)}
			></div>
		</div>
		{#if !mobile.current}
			<button
				class="pointer-events-auto absolute top-1 right-4 flex min-h-8 items-center gap-1.5 rounded-lg px-2 text-[11px] text-cosmos-workshop/90 transition-colors hover:bg-white/5"
				onclick={() => realmManager.openMap()}
				type="button"
			>
				<Rocket
					aria-hidden="true"
					size={12}
				/>
				{name} · {left}
			</button>
		{/if}
		<span class="sr-only">{galaxyManager.drive.name} in flight to {name}, {left} left</span>
	</div>
{/if}
