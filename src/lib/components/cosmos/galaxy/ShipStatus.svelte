<script lang="ts">
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { autopilotPlan } from '#helpers/managers/shipAutopilot.js';
	import type { GeneratedSystem } from '#data/systems.js';
	import ShipGlyph from '#components/cosmos/ShipGlyph.svelte';
	import { autopilots } from './AutopilotPlan.svelte';
	import AutopilotToggles from './AutopilotToggles.svelte';

	/** What the ship does and what comes next, with its autopilots: over the left end of the rail on desktop. */
	interface Props {
		onShip: () => void;
		surveyed: readonly number[];
		system: GeneratedSystem;
	}

	let { onShip, surveyed, system }: Props = $props();

	const now = $derived(gameManager.tickTime);
	const here = $derived(galaxyManager.body);
	const trip = $derived(galaxyManager.trip);
	const worldName = (index: number) => (surveyed.includes(index) ? system.bodies[index].name : 'a signal');
	const doing = $derived(
		trip ? `Flying to ${worldName(trip.to)}`
		: here !== null && !surveyed.includes(here) ? 'At an unknown signal'
		: `Parked at ${system.bodies[here ?? system.colony].name}`,
	);
	/** The trip is the headline already. */
	const plan = $derived(autopilotPlan(now, autopilots()).filter(({ label }) => !label.startsWith('Flying to')));
	const next = $derived(plan.length ? plan.slice(0, 2).map(({ label }, i) => (i ? label[0].toLowerCase() + label.slice(1) : label)).join(', then ') : null);
</script>

<div
	class="flex w-80 items-center gap-3 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]"
	data-hud-obstacle
>
	<button
		class="pointer-events-auto grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-cosmos-hud/90 text-cosmos-workshop ring-1 ring-cosmos-workshop/45 transition-colors hover:ring-cosmos-workshop"
		aria-label="Look at the ship"
		onclick={onShip}
		title="Look at the ship"
		type="button"
	>
		<ShipGlyph class="size-6 rotate-45" />
	</button>
	<div class="flex min-w-0 flex-col">
		<p
			class="truncate text-sm font-semibold"
			role="status"
		>
			{doing}
		</p>
		{#if next}
			<p
				class="truncate text-xs text-white/55"
				title={next}
			>
				{next}
			</p>
		{/if}
		<AutopilotToggles tooltipPosition="top" />
	</div>
</div>
