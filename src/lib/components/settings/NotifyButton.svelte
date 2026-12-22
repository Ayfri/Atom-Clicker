<script lang="ts">
	import { changelog } from '#stores/changelog.svelte.js';
</script>

<!-- A browser that has its answer never asks again, so a refusal leaves only the way to undo it. -->
{#if changelog.promptMissed || changelog.notifications === 'denied'}
	<p
		class="max-w-xs text-xs text-white/60"
		role="status"
	>
		{changelog.notifications === 'denied' ? 'Your browser blocks them.' : 'No prompt?'} Tap the icon next to the address, then allow notifications.
	</p>
{/if}
{#if changelog.notifications === 'default'}
	<button
		class="min-h-11 shrink-0 rounded-lg border border-white/10 bg-white/5 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/10"
		onclick={() => changelog.askNotifications()}
		title="Get a browser notification when a big update comes out while the game is open"
		type="button"
	>
		Notify me
	</button>
{/if}
