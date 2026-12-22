<script lang="ts">
	import { FeatureTypes } from '#data/features.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import AutoButton from '#components/ui/AutoButton.svelte';
	import type { TooltipPosition } from '#stores/tooltip.svelte.js';

	interface Props {
		tooltipPosition?: TooltipPosition;
	}

	let { tooltipPosition = 'bottom' }: Props = $props();

	const TOGGLES = [
		{ description: 'Builds the colony here, then flies to every signal and surveys it.', feature: FeatureTypes.SYSTEM_AUTOPILOT, key: 'system', label: 'Auto system' },
		{ description: 'Leaves for the nearest measured star once this system is done, and founds a colony there.', feature: FeatureTypes.SHIP_AUTOPILOT, key: 'ship', label: 'Auto flight' },
	] as const;

	const owned = $derived(TOGGLES.filter(({ feature }) => gameManager.features[feature]));
</script>

{#if owned.length > 0}
	<div
		class="pointer-events-auto flex w-fit shrink-0 gap-2 py-1 max-md:[&_button]:min-h-9 max-md:[&_button]:px-3"
		data-hint="ship-auto"
	>
		{#each owned as { description, key, label } (key)}
			<AutoButton
				{description}
				{label}
				onClick={() => (gameManager.settings.automation[key] = !gameManager.settings.automation[key])}
				toggled={gameManager.settings.automation[key]}
				{tooltipPosition}
			/>
		{/each}
	</div>
{/if}
