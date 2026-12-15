<script lang="ts">
	import { dev } from '$app/env';
	import { CurrenciesTypes } from '#data/currencies.js';
	import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { reveal } from '#helpers/reveals.svelte.js';
	import type { CosmosScene } from '#lib/cosmos/CosmosScene.svelte.js';
	import type { CosmosQuality } from '#lib/cosmos/sceneStage.svelte.js';
	import type { SystemScene } from '#lib/cosmos/system/SystemScene.svelte.js';
	import { formatNumber } from '#lib/utils.js';
	import { mobile } from '#stores/ui.svelte.js';
	import HudButton, { type HudButtonProps } from '#components/cosmos/HudButton.svelte';
	import { rateFlash } from '#components/cosmos/transitions.js';
	import GoalLine from '#components/layout/GoalLine.svelte';
	import Currency from '#components/ui/Currency.svelte';
	import Switch from '#components/ui/Switch.svelte';
	import { Contrast, FlaskRound, Gauge, List, Map as MapIcon, Orbit, Rocket, Settings2 } from '@lucide/svelte';
	import { fly } from 'svelte/transition';

	interface Props {
		bodiesOpen: boolean;
		mapOpen: boolean;
		onMap: () => void;
		quality: CosmosQuality | undefined;
		scene: CosmosScene | null;
		settingsOpen: boolean;
		shipOpen: boolean;
		skyOpen: boolean;
		view: CosmosScene | SystemScene | null;
	}

	let { bodiesOpen = $bindable(), mapOpen, onMap, quality = $bindable(), scene, settingsOpen = $bindable(), shipOpen, skyOpen = $bindable(), view }: Props = $props();

	const starlight = $derived(currenciesManager.getAmount(CurrenciesTypes.STARLIGHT));
</script>

{#snippet setting(Icon: HudButtonProps['icon'], label: string, checked: boolean, onchange: (on: boolean) => void)}
	<label class="flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 hover:bg-white/5">
		<Icon
			class="text-white/50"
			size={16}
		/>
		<span class="flex-1 text-sm">{label}</span>
		<Switch
			{checked}
			{label}
			{onchange}
		/>
	</label>
{/snippet}

<header
	class={[
		'pointer-events-none absolute inset-x-0 top-0 z-25 flex flex-wrap items-start justify-between gap-x-3 gap-y-1 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] transition-[opacity,visibility] duration-500 sm:p-4 sm:pt-[max(1rem,env(safe-area-inset-top))]',
		realmManager.shipIntroPlaying && 'invisible opacity-0',
	]}
	in:fly|global={{ delay: 450, duration: 400, y: -12 }}
>
	{#if dev && view}
		<p class="font-mono text-[10px] text-white/35 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]">{view.stage.backend} · {view.stage.fps} fps</p>
	{/if}
	<div
		class="order-last flex w-full flex-col items-center text-center [text-shadow:0_1px_3px_rgb(0_0_0/0.8)] sm:absolute sm:inset-x-0 sm:top-0 sm:order-none sm:p-4 sm:pt-[max(1rem,env(safe-area-inset-top))]"
		data-hud-obstacle
	>
		<p class="flex items-center gap-2.5 text-3xl font-black tabular-nums text-cosmos-starlight sm:text-4xl [text-shadow:0_1px_3px_rgb(0_0_0/0.8),0_0_24px_rgb(207_232_255/0.35)]">
			<Currency
				class="shrink-0 max-sm:size-7"
				name={CurrenciesTypes.STARLIGHT}
				size={32}
			/>
			{formatNumber(starlight)}
		</p>
		<span class="text-[11px] font-bold uppercase tracking-[0.3em] text-white/50">Starlight</span>
		{#key cosmosManager.starlightPerSecond}
			<p
				class="font-mono text-lg font-bold tabular-nums text-white/50"
				in:rateFlash
			>
				+{formatNumber(cosmosManager.starlightPerSecond)}<span class="text-sm">/s</span>
			</p>
		{/key}
	</div>
	<!-- Before the buttons in the markup, so their settings menu stays above it. Phones show the dock row instead. -->
	{#if view && !mobile.current && gameManager.settings.gameplay.goalLine}
		<GoalLine placement="cosmos" />
	{/if}
	{#if view}
		<div
			class="pointer-events-auto relative ml-auto flex items-start gap-2"
			data-hud-obstacle
		>
			{#if scene}
				<HudButton
					active={skyOpen}
					aria-pressed={skyOpen}
					data-hint="cosmos-sky"
					disabled={scene.mode !== 'overview' || shipOpen}
					icon={List}
					label="Sky"
					labelled="md"
					onclick={() => {
						skyOpen = !skyOpen;
						settingsOpen = false;
					}}
				/>
			{:else if galaxyManager.colonies.some(({ star }) => star === galaxyManager.visiting)}
				<HudButton
					active={bodiesOpen}
					aria-pressed={bodiesOpen}
					data-hint="system-bodies"
					disabled={view.mode !== 'overview' || shipOpen}
					icon={List}
					label="Bodies"
					labelled="md"
					onclick={() => {
						bodiesOpen = !bodiesOpen;
						settingsOpen = false;
					}}
				/>
			{/if}
			{#if galaxyManager.unlocked && galaxyManager.introSeen}
				<span
					class="relative inline-flex rounded-lg"
					in:reveal
				>
					<HudButton
						active={shipOpen}
						aria-pressed={shipOpen}
						data-hint="cosmos-ship"
						disabled={view.mode !== 'overview'}
						icon={Rocket}
						label="Starship"
						labelled="md"
						notification={galaxyManager.buyableUpgrades.length > 0}
						onclick={() => {
							realmManager.cosmosPanel = shipOpen ? null : 'ship';
							settingsOpen = false;
						}}
						title="Starship"
					/>
				</span>
			{/if}
			{#if galaxyManager.charts.length > 0}
				<span
					class="relative inline-flex rounded-lg"
					in:reveal
				>
					<HudButton
						active={mapOpen}
						aria-pressed={mapOpen}
						data-hint="cosmos-map"
						disabled={view.mode !== 'overview'}
						icon={MapIcon}
						label="Map"
						labelled="md"
						onclick={() => {
							onMap();
							settingsOpen = false;
						}}
						title="Star map"
					/>
				</span>
			{/if}
			{#if periodicManager.unlocked}
				<span
					class="relative inline-flex rounded-lg"
					in:reveal
				>
					<HudButton
						data-hint="cosmos-table"
						icon={FlaskRound}
						label="Table"
						labelled="md"
						notification={periodicManager.ready.length > 0}
						onclick={() => {
							realmManager.openTable();
							settingsOpen = false;
						}}
					/>
				</span>
			{/if}
			<HudButton
				active={settingsOpen}
				aria-expanded={settingsOpen}
				icon={Settings2}
				label="View settings"
				onclick={() => (settingsOpen = !settingsOpen)}
			/>
			{#if settingsOpen}
				<div
					class="absolute right-0 top-full mt-2 flex w-60 flex-col rounded-xl bg-cosmos-hud/95 p-1.5 shadow-2xl ring-1 ring-white/10"
					transition:fly={{ duration: 150, y: -6 }}
				>
					{@render setting(Orbit, 'Orbits', view.orbits, on => view?.setOrbits(on))}
					{@render setting(Contrast, 'Realistic lighting', view.realistic, on => view?.setRealistic(on))}
					{@render setting(Gauge, 'High quality', view.quality === 'high', on => {
						quality = on ? 'high' : 'low';
						view?.setQuality(quality);
					})}
				</div>
			{/if}
		</div>
	{/if}
</header>
