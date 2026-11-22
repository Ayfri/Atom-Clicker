<script lang="ts">
	import { NEARBY_STARS, type NearbyStar, starColor, starDistance } from '#data/stars.js';
	import { DRIVE, SUPPORTED_BY_HULL } from '#data/starship.js';
	import { type MapStar, StarMap } from '#helpers/canvas/StarMap.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { ui } from '#stores/ui.svelte.js';
	import StarSheet, { blocker } from '#components/cosmos/galaxy/StarSheet.svelte';
	import { X } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { MediaQuery } from 'svelte/reactivity';

	interface Props {
		onClose: () => void;
	}

	let { onClose }: Props = $props();

	const wide = new MediaQuery('(min-width: 768px)');

	let map = $state.raw<StarMap>();
	let selected = $state<string | null>(null);
	let sheetHeight = $state(0);

	function lookOf(star: NearbyStar): MapStar['look'] {
		if (star.id === 'sol') return 'home';
		if (!galaxyManager.charts.includes(star.id)) return 'grey';
		return SUPPORTED_BY_HULL.includes(star.kind) ? 'lit' : 'harsh';
	}

	/** A new array only when the measured stars change: the canvas skips its redraw while this identity holds. */
	const stars = $derived(
		NEARBY_STARS.map((star): MapStar => {
			const look = lookOf(star);
			return { color: starColor(star), id: star.id, label: look === 'grey' ? null : star.name, look, position: star.position };
		}),
	);
	const pickable = $derived(stars.filter(star => star.look !== 'grey'));

	const mount: Attachment<HTMLCanvasElement> = canvas => {
		const instance = untrack(() => new StarMap(canvas, id => (selected = id)));
		map = instance;
		return () => {
			instance.destroy();
			map = undefined;
		};
	};

	$effect(() => map?.setState({ reach: DRIVE.reach, selected, ship: galaxyManager.location, stars }));
	$effect(() => map?.setInset(wide.current || !selected ? 0 : sheetHeight + 12));
</script>

<!-- Captured, so a modal that closes on this same Escape is still seen as open: the key closes one layer at a time. -->
<svelte:window
	onkeydowncapture={event => {
		if (event.key !== 'Escape' || ui.activeModal !== null || realmManager.tableOpen) return;
		if (selected) selected = null;
		else onClose();
	}}
/>

<section
	class="absolute inset-0 z-30 flex flex-col bg-cosmos-sky pb-(--cosmos-dock-height)"
	aria-label="Star map"
>
	<header class="flex items-start gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-4 sm:pt-[max(1rem,env(safe-area-inset-top))]">
		<div class="min-w-0 flex-1">
			<h2 class="text-lg font-bold">Star map</h2>
			<p class="text-xs text-white/50">{DRIVE.name} · reach {DRIVE.reach} ly</p>
		</div>
		<button
			class="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-white/60 transition-colors hover:bg-white/10 hover:text-white"
			aria-label="Close the map"
			onclick={onClose}
			type="button"
		>
			<X size={20} />
		</button>
	</header>

	<div class="relative min-h-0 flex-1">
		<canvas
			class="pointer-events-auto size-full touch-none"
			aria-hidden="true"
			{@attach mount}
		></canvas>

		<ul
			class="sr-only"
			aria-label="Measured stars"
		>
			{#each pickable as star (star.id)}
				<li>
					<button
						onclick={() => (selected = star.id)}
						type="button"
					>
						{star.label}, {starDistance(galaxyManager.location, star.id).toFixed(1)} light-years from the ship, {blocker(star.id) || 'the ship can go there'}
					</button>
				</li>
			{/each}
		</ul>

		<div
			bind:offsetHeight={sheetHeight}
			class="pointer-events-none absolute inset-x-3 bottom-3 z-10 *:pointer-events-auto md:inset-x-auto md:bottom-6 md:left-4 md:w-96"
			aria-live="polite"
		>
			{#if selected}
				<StarSheet
					onClose={() => (selected = null)}
					starId={selected}
				/>
			{:else}
				<p class="text-center text-xs text-white/60 md:text-left">Tap a named star to see if the ship can reach it.</p>
			{/if}
		</div>
	</div>
</section>
