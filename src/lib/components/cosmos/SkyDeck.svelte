<script lang="ts">
	import { COSMOS_OBJECTS_BY_ID, formatMagnitude, SKY_SECTIONS, studyCost } from '#data/cosmos.js';
	import { CurrenciesTypes } from '#data/currencies.js';
	import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import type { CosmosScene } from '#lib/cosmos/CosmosScene.svelte.js';
	import ObjectTarget from '#components/cosmos/ObjectTarget.svelte';
	import OrbitRail, { type RailStop } from '#components/cosmos/OrbitRail.svelte';
	import SkyThumbnail from '#components/cosmos/SkyThumbnail.svelte';

	/** The Solar System on desktop: every object of the sky on a rail, from the Sun outwards, then the deep sky. */
	interface Props {
		scene: CosmosScene;
		/** The ship is parked by the Earth. */
		shipHome: boolean;
		skyOpen: boolean;
	}

	let { scene, shipHome, skyOpen }: Props = $props();

	const DEEP_SKY = new Set(SKY_SECTIONS.at(-1));
	const SIZES: Record<string, number> = { asteroid_belt: 30, jupiter: 36, neptune: 30, saturn: 40, sun: 46, uranus: 30 };
	/** Outer worlds and the deep sky show as pictures more than as places, so they share one size. */
	const SIZE = 25;
	const MINOR_SIZE = 15;
	const BRIEFS: Record<string, string> = { cmb: 'Cosmic background', kilonova: 'Kilonova' };

	const selected = $derived(scene.selected);
	const sheetOpen = $derived(realmManager.cosmosPanel === 'ship');
	/** A string, so the 10 Hz read only rebuilds the stops when a study becomes affordable or stops being it. */
	const affordable = $derived(
		realmManager.slow(() => {
			const starlight = currenciesManager.getAmount(CurrenciesTypes.STARLIGHT);
			return cosmosManager.objects.filter(object => studyCost(object, cosmosManager.level(object.id)) <= starlight).map(({ id }) => id).join();
		}),
	);
	const stops = $derived.by(() => {
		const studies = new Set(affordable.split(','));
		const shown = new Set(cosmosManager.objects.map(({ id }) => id));
		return SKY_SECTIONS.flat()
			.filter(id => shown.has(id))
			.map((id): RailStop => {
				const { name, orbits } = COSMOS_OBJECTS_BY_ID[id];
				const level = cosmosManager.level(id);
				return {
					apart: DEEP_SKY.has(id),
					brief: BRIEFS[id],
					hint: id === 'earth' ? 'cosmos-rail' : undefined,
					id,
					label: name,
					minor: orbits !== undefined,
					sub: level ? `Lv ${level}` : '',
					tone: studies.has(id) ? 'affordable' : undefined,
				};
			});
	});
</script>

{#snippet glyph({ id, minor }: RailStop)}
	{const size = $derived(minor ? MINOR_SIZE : (SIZES[id] ?? SIZE))}
	<span
		style:height="{size}px"
		style:width="{size}px"
		class="block"
	>
		<SkyThumbnail
			color={COSMOS_OBJECTS_BY_ID[id].color}
			id={String(id)}
			{size}
			small={minor}
		/>
	</span>
{/snippet}

<div class="pointer-events-none absolute top-7 left-6 z-10 flex flex-col gap-2 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]">
	<h2 class="text-2xl leading-none font-light tracking-[0.2em] text-[#ffe4ad] uppercase">Solar System</h2>
	<p class="font-mono text-xs text-white/60 tabular-nums">{cosmosManager.objects.length} objects · sight to magnitude {formatMagnitude(cosmosManager.limit)}</p>
</div>

{#if selected && !sheetOpen && !skyOpen}
	<ObjectTarget
		id={selected}
		onClose={() => (scene.selected = null)}
		track={scene.track}
	/>
{/if}

<div
	class="pointer-events-none absolute inset-x-0 bottom-0 h-80 bg-linear-to-t from-cosmos-sky via-cosmos-sky/75 via-50% to-transparent"
	aria-hidden="true"
></div>

<!-- The realm switcher owns the corner. -->
<div class="pointer-events-none absolute right-44 bottom-1 left-6 z-10">
	<OrbitRail
		apartLabel="Deep sky"
		{glyph}
		label="Objects of your sky"
		onClear={() => (scene.selected = null)}
		onPick={id => scene.focus(String(id))}
		onShip={() => (realmManager.cosmosPanel = 'ship')}
		{selected}
		ship={shipHome ? { at: 'earth' } : null}
		{stops}
	/>
</div>
