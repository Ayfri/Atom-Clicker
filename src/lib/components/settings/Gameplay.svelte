<script lang="ts">
	import NotifyButton from '#components/settings/NotifyButton.svelte';
	import SettingRow from '#components/settings/SettingRow.svelte';
	import Switch from '#components/ui/Switch.svelte';
	import Tabs from '#components/ui/Tabs.svelte';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import type { NumberNotation } from '#lib/types/game.js';
	import { changelog } from '#stores/changelog.svelte.js';
	import { ui } from '#stores/ui.svelte.js';
	import { BellRing, Coffee, Lightbulb, Megaphone, MoonStar, Numbers, Target } from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	const notations: { id: NumberNotation; label: string }[] = [
		{ id: 'suffix', label: '1.50Qa' },
		{ id: 'scientific', label: '1.50e15' },
	];
</script>

{#snippet group(title: string, rows: Snippet)}
	<section class="flex flex-col gap-2">
		<h3 class="px-1 text-xs font-semibold tracking-wider text-white/50 uppercase">{title}</h3>
		<!-- One card per group: the rows lose their own box. -->
		<div class="divide-y divide-white/10 rounded-xl border border-white/10 bg-black/20 *:rounded-none *:border-x-0 *:border-b-0 *:bg-transparent *:first:border-t-0">
			{@render rows()}
		</div>
	</section>
{/snippet}

<div class="mx-auto flex max-w-3xl flex-col gap-6">
	{@render group('Playing', playing)}
	{@render group('Guidance', guidance)}
	{@render group('Updates', updates)}
</div>

{#snippet playing()}
	<SettingRow description="Keep earning while the game is closed." icon={MoonStar} title="Offline progress">
		<Switch bind:checked={gameManager.settings.gameplay.offlineProgressEnabled} label="Offline progress" />
	</SettingRow>

	<SettingRow description="How big numbers are written." icon={Numbers} title="Number notation">
		<Tabs
			buttonClass="px-3 py-1.5 font-mono text-sm"
			class="shrink-0"
			label="Number notation"
			onselect={id => (gameManager.settings.display.notation = id)}
			role="radiogroup"
			selected={gameManager.settings.display.notation}
			tabs={notations}
		/>
	</SettingRow>

	{#if 'wakeLock' in navigator}
		<SettingRow description="Stop the screen from dimming and locking while the game is open." icon={Coffee} title="Keep screen on">
			<Switch bind:checked={gameManager.settings.gameplay.keepScreenOn} label="Keep screen on" />
		</SettingRow>
	{/if}
{/snippet}

{#snippet guidance()}
	<SettingRow description="Show a line naming your next goal and how close you are." icon={Target} title="Next goal">
		<Switch bind:checked={gameManager.settings.gameplay.goalLine} label="Next goal" />
	</SettingRow>

	<SettingRow description="Show tips next to new mechanics as you unlock them." icon={Lightbulb} title="Tips">
		<button
			class="min-h-11 shrink-0 rounded-lg px-3 text-sm font-semibold text-white/60 transition-colors hover:bg-white/10 hover:text-white"
			onclick={() => {
				ui.closeModal();
				gameManager.tutorialManager.forget();
			}}
			title="Show every tip again from the start"
			type="button"
		>
			Replay
		</button>
		<Switch checked={gameManager.tutorialManager.state.enabled} label="Tips" onchange={enabled => gameManager.tutorialManager.setEnabled(enabled)} />
	</SettingRow>
{/snippet}

{#snippet updates()}
	<SettingRow description="Tell me in the game when a big update is out." icon={Megaphone} title="Update news">
		<Switch bind:checked={gameManager.settings.gameplay.updateNews} label="Update news" />
	</SettingRow>

	{#if (changelog.notifications === 'default' || changelog.notifications === 'denied') && gameManager.settings.gameplay.updateNews}
		<SettingRow description="Also tell me when I am on another tab or app, while the game is open." icon={BellRing} title="Browser notification">
			<div class="flex w-36 shrink-0 flex-col items-end gap-2 text-right sm:w-64"><NotifyButton /></div>
		</SettingRow>
	{/if}
{/snippet}
