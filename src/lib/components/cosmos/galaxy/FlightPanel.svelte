<script lang="ts">
	import { STARS_BY_ID, starDistance } from '#data/stars.js';
	import { DRIVE, flightProgress } from '#data/starship.js';
	import type { GalaxyFlight } from '#lib/types/game.js';
	import { formatDuration } from '#lib/utils.js';
	import FillLine from '#components/cosmos/FillLine.svelte';

	interface Props {
		flight: GalaxyFlight;
		/** Game clock of the last 1 s tick: the panel follows the tick and never a frame loop. */
		now: number;
		onClose: () => void;
	}

	let { flight, now, onClose }: Props = $props();

	/** Capped by the whole flight, so a clock set back never shows more than the trip. */
	const left = $derived(Math.max(0, Math.min(flight.arrivesAt - now, flight.arrivesAt - flight.departedAt)));
	const total = $derived(starDistance(flight.from, flight.to));
	const arrival = $derived(new Date(flight.arrivesAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
</script>

<article class="rounded-xl bg-cosmos-hud/95 p-4 shadow-2xl ring-1 ring-white/10">
	<h2 class="text-xs font-semibold text-cosmos-workshop">{DRIVE.name} · in flight</h2>
	<p class="mt-0.5 text-xl font-bold">{STARS_BY_ID[flight.from].name} → {STARS_BY_ID[flight.to].name}</p>

	<div class="mt-2 flex items-baseline justify-between gap-3">
		<p class="font-mono text-2xl tabular-nums">{formatDuration(left)} left</p>
		<p class="text-xs text-white/60">Lands at {arrival}</p>
	</div>

	<div class="relative mt-2 h-0.5 bg-white/10">
		{#key flight.departedAt}
			<FillLine duration={flight.arrivesAt - flight.departedAt} elapsed={Math.max(0, now - flight.departedAt)} />
		{/key}
	</div>
	<p class="mt-1 font-mono text-xs text-white/60">{(flightProgress(flight, now) * total).toFixed(1)} of {total.toFixed(1)} ly covered</p>

	<div class="mt-3 flex items-end justify-between gap-3">
		<p class="text-xs text-white/60">Everything at home keeps running during the flight.</p>
		<button
			class="min-h-11 shrink-0 rounded-lg bg-white/10 px-4 text-sm font-semibold transition-colors hover:bg-white/15"
			onclick={onClose}
			type="button"
		>
			Keep playing
		</button>
	</div>
</article>
