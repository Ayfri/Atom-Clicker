<script lang="ts">
	import { type NearbyStar, STAR_KINDS, starColor, starDistance } from '#data/stars.js';
	import { flightLeft, SUPPORTED_BY_HULL } from '#data/starship.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { formatDuration } from '#lib/utils.js';
	import { flightBar } from '#components/cosmos/galaxy/flightBar.js';
	import { Rocket } from '@lucide/svelte';

	interface Props {
		/** The star id the distance is measured from: the star system the ship is parked at, or Sol. */
		from: string;
		label: { star: NearbyStar; x: number; y: number };
	}

	let { from, label }: Props = $props();

	const star = $derived(label.star);
	const flight = $derived(galaxyManager.flight?.to === star.id ? galaxyManager.flight : null);
</script>

<div
	class="pointer-events-none fixed z-10 flex -translate-x-1/2 flex-col gap-0.5 rounded-md bg-cosmos-hud/95 px-2.5 py-1.5 text-xs whitespace-nowrap shadow-lg ring-1 ring-white/10"
	style:left="clamp(6rem, {label.x}px, 100vw - 6rem)"
	style:top="{label.y + 18}px"
>
	<span
		class="font-semibold"
		style:color={starColor(star)}>{star.name}</span
	>
	<span class="text-[11px] text-white/50 tabular-nums">{starDistance(from, star.id).toFixed(1)} ly · {star.spectral}</span>
	{#if flight}
		<span class="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-cosmos-workshop tabular-nums">
			<Rocket
				aria-hidden="true"
				size={11}
			/>
			{galaxyManager.drive.name} on the way, {formatDuration(flightLeft(flight, gameManager.tickTime))} left
		</span>
		<span class="h-0.5 overflow-hidden rounded-full bg-white/10">
			<span
				class="block h-full origin-left bg-cosmos-workshop"
				{@attach flightBar(flight)}
			></span>
		</span>
	{:else if galaxyManager.flight === null && galaxyManager.location === star.id}
		<span class="text-[11px] font-medium text-cosmos-reticle">The ship is here</span>
	{:else if star.id === 'sol'}
		<span class="text-[11px] text-white/50">Home</span>
	{:else if !galaxyManager.charts.includes(star.id)}
		<span class="text-[11px] text-white/40">Not measured yet</span>
	{:else if SUPPORTED_BY_HULL.includes(star.kind)}
		<span class="text-[11px] text-[#ffe9c4]/80">Calm, the hull holds</span>
	{:else if galaxyManager.supportedKinds.includes(star.kind)}
		<span class="text-[11px] text-[#ffe9c4]/80">{STAR_KINDS[star.kind].label}, the shield holds</span>
	{:else}
		<span class="text-[11px] text-white/50">{STAR_KINDS[star.kind].label}, too harsh for the hull</span>
	{/if}
</div>
