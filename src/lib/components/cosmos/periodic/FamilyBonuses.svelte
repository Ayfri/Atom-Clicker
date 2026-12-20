<script lang="ts">
	import StatIcon from '#components/cosmos/periodic/StatIcon.svelte';
	import { ELEMENTS, FAMILIES, FAMILY_IDS, SET_BONUS, STAT_LABELS } from '#data/elements.js';
	import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
	import { Star } from '@lucide/svelte';
	import { scale } from 'svelte/transition';

	interface Props {
		/** The width of the table above, so the lines sit under it. */
		width: string;
	}

	let { width }: Props = $props();

	/** Only families with an identified element, so the bonus lines show up one by one, starting with the first bonus. */
	const familyBonuses = $derived(
		FAMILY_IDS.map(family => {
			const members = ELEMENTS.filter(other => other.family === family);
			return { count: members.filter(other => periodicManager.identifiedSet.has(other.z)).length, family, size: members.length };
		}).filter(({ count }) => count > 0),
	);
</script>

<div
	class="mx-auto mt-4 flex flex-wrap justify-center gap-x-6 gap-y-2"
	style:width
>
	{#each familyBonuses as { count, family, size } (family)}
		{const info = $derived(FAMILIES[family])}
		<div
			class="flex flex-col gap-1 text-xs"
			title="{info.name}: {count}/{size} identified, a full family ×{SET_BONUS}"
			in:scale={{ start: 0.85 }}
		>
			<span class="flex items-center gap-1.5">
				<span style:color={info.color}>
					<StatIcon
						size={14}
						stat={info.stat}
					/>
				</span>
				<span class="font-bold tabular-nums">+{count * info.step}%</span>
				<span class="text-white/45">{family === 'lanthanide' ? 'Light gain' : STAT_LABELS[info.stat]}</span>
				{#if count === size}
					<Star
						class="fill-amber-300 text-amber-300"
						size={12}
					/>
				{/if}
			</span>
			<span class="h-0.5 overflow-hidden rounded-full bg-white/8">
				<span
					class="block h-full origin-left transition-transform duration-500"
					style:background={info.color}
					style:transform="scaleX({count / size})"
				></span>
			</span>
		</div>
	{/each}
</div>
