<script lang="ts">
	import GuideIcon from '#components/guide/GuideIcon.svelte';
	import type { GuideWay } from '#lib/types/guide.js';

	interface Props {
		/** The order matters: numbers replace the icons and everything reads top to bottom. */
		ordered?: boolean;
		ways: GuideWay[];
	}

	let { ordered = false, ways }: Props = $props();
</script>

<svelte:element this={ordered ? 'ol' : 'ul'} class={['ways my-4 grid', ordered ? 'gap-y-3' : 'gap-x-8 gap-y-5 md:grid-cols-2']}>
	{#each ways as { icon, text, title }, i (title)}
		<li class={['flex', ordered ? 'items-baseline gap-3' : 'gap-3.5']}>
			{#if ordered}
				<span aria-hidden="true" class="w-4 shrink-0 text-right font-semibold text-white/40 tabular-nums">{i + 1}.</span>
			{:else}
				<!-- One color for all, the meaning is in the titles. -->
				<GuideIcon class="mt-0.5" color="var(--color-accent-300)" name={icon} size={22} />
			{/if}
			<div class="min-w-0">
				<h3 class="font-semibold text-white">{title}</h3>
				<p class="mb-0! text-sm">{text}</p>
			</div>
		</li>
	{/each}
</svelte:element>
