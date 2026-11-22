<script lang="ts" module>
	import { STARS_BY_ID } from '#data/stars.js';
	import { SUPPORTED_BY_HULL } from '#data/starship.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';

	/** What keeps the ship from this star, empty when it can go. */
	export function blocker(starId: string): string {
		if (starId === galaxyManager.location) return 'The ship is here.';
		if (!SUPPORTED_BY_HULL.includes(STARS_BY_ID[starId].kind)) return 'Too harsh for this hull.';
		return galaxyManager.shipReady ? '' : "The ship isn't finished.";
	}
</script>

<script lang="ts">
	import { STAR_KINDS, starDistance } from '#data/stars.js';
	import { DRIVE, flightLabel } from '#data/starship.js';
	import { X } from '@lucide/svelte';

	interface Props {
		onClose: () => void;
		starId: string;
	}

	let { onClose, starId }: Props = $props();

	const star = $derived(STARS_BY_ID[starId]);
	const safe = $derived(SUPPORTED_BY_HULL.includes(star.kind));
	const status = $derived(blocker(starId));
	const subline = $derived(
		[
			star.spectral,
			STAR_KINDS[star.kind].label,
			...(star.planets.length > 0 ? [`${star.planets.length} known planet${star.planets.length > 1 ? 's' : ''}`] : []),
			...(starId === 'sol' ? ['Home'] : []),
		].join(' · '),
	);
</script>

<article class="rounded-xl bg-cosmos-hud/95 p-4 shadow-2xl ring-1 ring-white/10">
	<header class="flex items-start gap-2">
		<div class="min-w-0 flex-1">
			<h2 class="text-xl font-bold">{star.name}</h2>
			<p class="text-xs text-white/50">{subline}</p>
		</div>
		<button
			class="-mt-1.5 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-white/50 transition-colors hover:bg-white/10 hover:text-white"
			aria-label="Close"
			onclick={onClose}
			type="button"
		>
			<X size={18} />
		</button>
	</header>

	<dl class="mt-2 grid grid-cols-4 gap-2">
		<div>
			<dt class="text-[11px] uppercase text-white/50">Distance</dt>
			<dd class="font-mono text-sm">{starDistance(galaxyManager.location, starId).toFixed(1)} ly</dd>
		</div>
		<div>
			<dt class="text-[11px] uppercase text-white/50">Flight</dt>
			<dd class="font-mono text-sm">{starId === galaxyManager.location ? '' : flightLabel(galaxyManager.flightTime(starId))}</dd>
		</div>
		<div>
			<dt class="text-[11px] uppercase text-white/50">Drive</dt>
			<dd class="font-mono text-sm">{DRIVE.name}</dd>
		</div>
		<div>
			<dt class="text-[11px] uppercase text-white/50">Radiation</dt>
			<dd class={['font-mono text-sm', safe ? 'text-cosmos-reticle' : 'text-white/50']}>{safe ? 'Safe' : 'Too harsh'}</dd>
		</div>
	</dl>

	{#if status}
		<p class={['mt-2 text-xs', starId === galaxyManager.location ? 'text-cosmos-reticle' : 'text-white/60']}>{status}</p>
	{/if}
	{#if starId === 'sol' && galaxyManager.location !== 'sol'}
		<p class="mt-1 text-xs text-white/60">Known route: the jump home is quick.</p>
	{/if}
</article>
