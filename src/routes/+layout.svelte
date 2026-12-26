<script lang="ts">
	/** Shared by the game and the text pages: nothing imported here may pull the game engine in, the text pages load without it. */
	import '../app.css';
	import Analytics from '#components/system/Analytics.svelte';
	import SEO from '#components/system/SEO.svelte';
	import type { Snippet } from 'svelte';

	interface Props {
		children: Snippet;
	}

	let { children }: Props = $props();
</script>

<SEO />
<Analytics />

{@render children()}
