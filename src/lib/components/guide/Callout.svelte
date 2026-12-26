<script lang="ts">
	import { Lightbulb, TriangleAlert } from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	interface Props {
		children: Snippet;
		/** `warning` for what a player would lose or regret, `tip` for what helps. */
		kind?: 'tip' | 'warning';
	}

	let { children, kind = 'tip' }: Props = $props();
</script>

<aside class="my-5 flex gap-3 rounded-xl bg-accent-800/60 px-4 py-3.5 [&_:is(p,ul,ol):last-child]:mb-0!">
	{#if kind === 'warning'}
		<TriangleAlert aria-label="Warning" class="mt-0.5 shrink-0 text-red-300" size={20} />
	{:else}
		<Lightbulb aria-label="Tip" class="mt-0.5 shrink-0 text-yellow-300" size={20} />
	{/if}
	<div class="min-w-0">{@render children()}</div>
</aside>
