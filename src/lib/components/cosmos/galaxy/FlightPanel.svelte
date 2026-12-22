<script lang="ts">
	import { STARS_BY_ID, starDistance } from '#data/stars.js';
	import { flightLeft, flightProgress } from '#data/starship.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { clamp } from '#helpers/math.js';
	import type { GalaxyFlight } from '#lib/types/game.js';
	import { formatDuration } from '#lib/utils.js';
	import { flightBar } from '#components/cosmos/galaxy/flightBar.js';

	interface Props {
		/** The panel is on screen: off it, the frame clock stops. */
		active: boolean;
		flight: GalaxyFlight;
		onClose: () => void;
	}

	let { active, flight, onClose }: Props = $props();

	/** Ten reads a second, the grain of the last digit below: a frame loop would force a full frame every vsync under reduced motion, where the warp stands still. */
	let now = $state(Date.now());

	$effect(() => {
		if (!active) return;
		const timer = setInterval(() => (now = Date.now()), 100);
		return () => clearInterval(timer);
	});

	const left = $derived(flightLeft(flight, now));
	const total = $derived(starDistance(flight.from, flight.to));
	/** Enough decimals for the last digit to turn about ten times a second: 2 on a 45 s hop, 5 on a 6 h Orion flight. */
	const decimals = $derived(clamp(Math.ceil(-Math.log10((total / Math.max(1, flight.arrivesAt - flight.departedAt)) * 100)), 1, 6));
	const arrival = $derived(new Date(flight.arrivesAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
</script>

<article class="rounded-xl bg-cosmos-hud/95 p-4 shadow-2xl ring-1 ring-white/10">
	<h2 class="text-xs font-semibold text-cosmos-workshop">{galaxyManager.drive.name} · in flight</h2>
	<p class="mt-0.5 text-xl font-bold">{STARS_BY_ID[flight.from].name} → {STARS_BY_ID[flight.to].name}</p>

	<div class="mt-2 flex items-baseline justify-between gap-3">
		<p class="font-mono text-2xl tabular-nums">{formatDuration(left)} left</p>
		<p class="text-xs text-white/60">Lands at {arrival}</p>
	</div>

	<div class="mt-2 h-0.5 bg-white/10">
		<div
			class="h-full origin-left bg-cosmos-reticle"
			{@attach flightBar(flight)}
		></div>
	</div>
	<p class="mt-1 font-mono text-xs text-white/60 tabular-nums">{(flightProgress(flight, now) * total).toFixed(decimals)} of {total.toFixed(1)} ly covered</p>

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
