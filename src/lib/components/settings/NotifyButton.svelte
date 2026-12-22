<script lang="ts">
	import { changelog } from '#stores/changelog.svelte.js';
</script>

<!-- Only worth showing while `changelog.notifications` is `default`: a browser that has its answer never asks again. -->
<button
	class="min-h-11 shrink-0 rounded-lg border border-white/10 bg-white/5 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/10"
	onclick={() => changelog.askNotifications()}
	title="Get a browser notification when a big update comes out while the game is open"
	type="button"
>
	Notify me
</button>
