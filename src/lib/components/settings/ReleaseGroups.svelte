<script lang="ts">
	import type { Release } from '#lib/changelog.js';
	import { Paintbrush, Sparkles, TrendingUp } from '@lucide/svelte';

	interface Props {
		/** Two entries side by side, for the page. The Settings tab is too narrow. */
		columns?: boolean;
		groups: Release['groups'];
	}

	const GROUP_ICONS: Record<string, typeof Sparkles> = { Improved: TrendingUp, New: Sparkles, Redesigned: Paintbrush };

	let { columns = false, groups }: Props = $props();
</script>

<div class="flex flex-col gap-6">
	{#each groups as group, g (g)}
		<div class="flex flex-col gap-3">
			{#if group.label}
				{const Icon = $derived(GROUP_ICONS[group.label])}
				<p class="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-white/50 uppercase">
					{#if Icon}<Icon class="text-accent" size={14} />{/if}
					{group.label}
				</p>
			{/if}
			<ul class={['grid gap-x-8', columns ? 'gap-y-4 md:grid-cols-2' : 'gap-y-3']}>
				{#each group.entries as entry, e (e)}
					<li class="text-sm leading-relaxed text-white/70 select-text">
						{#if entry.theme}<span class="block font-semibold text-white">{entry.theme}</span>{/if}
						{#each entry.parts as part, p (p)}{#if p % 2}<strong class="font-semibold text-white">{part}</strong>{:else}{part}{/if}{/each}
					</li>
				{/each}
			</ul>
		</div>
	{/each}
</div>
