<script lang="ts">
	import type { GuideFact } from '#lib/types/guide.js';

	interface Props {
		facts: GuideFact[];
	}

	let { facts }: Props = $props();
</script>

<!-- The page in a few numbers, right under its title. -->
<dl class="my-6 grid grid-cols-2 gap-x-6 gap-y-5 border-y border-white/10 py-4 sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]">
	{#each facts as { label, value } (label)}
		<div class="flex min-w-0 flex-col-reverse justify-end">
			<dt class="text-xs text-white/50">{label}</dt>
			<dd class="text-lg leading-tight font-bold text-white">{value}</dd>
		</div>
	{/each}
</dl>
