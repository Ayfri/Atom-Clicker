<script module lang="ts">
	import { FeatureTypes } from '#data/features.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';

	/** The ship's autopilots that are owned and on. */
	export const autopilots = () => ({
		ship: gameManager.features[FeatureTypes.SHIP_AUTOPILOT] && gameManager.settings.automation.ship,
		system: gameManager.features[FeatureTypes.SYSTEM_AUTOPILOT] && gameManager.settings.automation.system,
	});
</script>

<script lang="ts">
	import { autopilotPlan } from '#helpers/managers/shipAutopilot.js';
	import { formatDuration } from '#lib/utils.js';

	const now = $derived(gameManager.tickTime);
	const steps = $derived(autopilotPlan(now, autopilots()));
</script>

{#if steps.length > 0}
	<ol
		class="flex max-w-72 flex-col gap-0.5 text-xs"
		aria-label="Autopilot plan"
	>
		{#each steps as { active, at, label } (label)}
			<li class={['flex items-center gap-1.5', active ? 'font-semibold text-white/90' : 'text-white/50']}>
				<span
					class={['size-1.5 shrink-0 rounded-full', active ? 'bg-cosmos-reticle' : 'bg-white/25']}
					aria-hidden="true"
				></span>
				<span class="min-w-0 truncate">{label}</span>
				{#if at !== undefined}
					<span class="ml-auto shrink-0 pl-2 font-mono text-cosmos-workshop tabular-nums">{formatDuration(Math.max(0, at - now))}</span>
				{/if}
			</li>
		{/each}
	</ol>
{/if}
