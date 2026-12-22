<script lang="ts">
	import { APERTURE_WIDEN_MS, COSMOS_INSTRUMENTS, formatMagnitude } from '#data/cosmos.js';
	import { CurrenciesTypes } from '#data/currencies.js';
	import { cosmosFx } from '#helpers/cosmosFx.js';
	import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import type { CosmosScene } from '#lib/cosmos/CosmosScene.svelte.js';
	import { formatDuration } from '#lib/utils.js';
	import { mobile } from '#stores/ui.svelte.js';
	import ActionButton from '#components/cosmos/ActionButton.svelte';
	import Blueprint from '#components/cosmos/Blueprint.svelte';
	import Iris from '#components/cosmos/Iris.svelte';
	import OrbAction from '#components/cosmos/OrbAction.svelte';
	import TableLink from '#components/cosmos/TableLink.svelte';
	import { Telescope } from '@lucide/svelte';

	interface Props {
		actionable: boolean;
		scene: CosmosScene;
		selected: boolean;
		shipOpen: boolean;
		skyOpen: boolean;
	}

	let { actionable, scene, selected, shipOpen, skyOpen }: Props = $props();

	/** On desktop the action sits over the orbit rail. */
	const Action = $derived(mobile.current ? ActionButton : OrbAction);
	const NOTE = 'max-w-md text-center text-xs text-white/55 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]';
	const TABLE_LINK = 'max-w-md justify-center text-center [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]';

	/** Both balances only tell what can be paid, so they follow the 10 Hz pulse. */
	const atoms = $derived(realmManager.slow(() => currenciesManager.getAmount(CurrenciesTypes.ATOMS)));
	const instrument = $derived(cosmosManager.nextInstrument);
	const next = $derived(cosmosManager.nextDiscovery);
	const research = $derived(cosmosManager.research);
	const starlight = $derived(realmManager.slow(() => currenciesManager.getAmount(CurrenciesTypes.STARLIGHT)));
</script>

<div
	class={[
		'pointer-events-none absolute inset-x-0 bottom-(--cosmos-dock-height) flex-col items-center gap-2 px-16 pt-6 pb-3 md:px-6 lg:bottom-31 lg:z-10 lg:pb-0 *:pointer-events-auto',
		shipOpen ? 'hidden' : selected || skyOpen ? 'hidden md:flex' : 'flex',
	]}
>
	{#if next && cosmosManager.canObserve}
		{const observable = $derived(atoms >= gameManager.observationCost)}
		<Action
			cost={{ affordable: observable, amount: gameManager.observationCost, currency: CurrenciesTypes.ATOMS }}
			disabled={!observable}
			icon={Telescope}
			label="Observe the sky"
			onclick={() => scene.observe(next.id, () => gameManager.startObservation())}
			pulse={actionable && observable}
		/>
		<p class={NOTE}>A faint signal waits somewhere in the night sky. Tap an object to study it.</p>
	{:else if next || (instrument && !research && !cosmosManager.apertureMaxed)}
		{const widening = $derived(cosmosManager.wideningMs > 0)}
		{const widenable = $derived(starlight >= cosmosManager.nextApertureCost)}
		<Action
			busyMs={widening ? APERTURE_WIDEN_MS : 0}
			cost={widening ? undefined : { affordable: widenable, amount: cosmosManager.nextApertureCost, currency: CurrenciesTypes.STARLIGHT }}
			disabled={widening || !widenable}
			label={widening ? 'Widening the aperture…' : 'Widen the aperture'}
			onclick={event => cosmosManager.purchaseAperture() && cosmosFx.aperture(event)}
			pulse={actionable && !widening && widenable}
		>
			{#snippet tile()}
				<Iris
					durationMs={widening ? APERTURE_WIDEN_MS : 0}
					progress={1 - cosmosManager.wideningMs / APERTURE_WIDEN_MS}
					size={28}
				/>
			{/snippet}
		</Action>
		<p class={NOTE}>
			{#if next}
				The next signal shines at magnitude {formatMagnitude(next.magnitude)}, your sight reaches {formatMagnitude(cosmosManager.limit)}.
			{:else}
				{instrument?.name} needs your sight at magnitude {formatMagnitude(cosmosManager.instrument.reach)}, it reaches {formatMagnitude(cosmosManager.limit)}.
			{/if}
		</p>
		{#if !next && instrument}
			<TableLink
				class={TABLE_LINK}
				instrumentId={instrument.id}
			/>
		{/if}
	{:else if research}
		{const researched = $derived(COSMOS_INSTRUMENTS.find(item => item.id === research.id)!)}
		{const progress = $derived(1 - research.leftMs / researched.researchMs)}
		{#if !mobile.current}
			<OrbAction
				kicker="Building"
				label={researched.name}
				{progress}
				sub={formatDuration(research.leftMs)}
			>
				{#snippet tile()}
					<Blueprint
						class="size-7 rounded-full bg-transparent ring-0"
						id={researched.id}
						{progress}
					/>
				{/snippet}
			</OrbAction>
		{:else}
			<div
				class="relative flex h-16 w-full max-w-sm items-center gap-3 overflow-hidden rounded-xl bg-cosmos-hud/90 pl-2 pr-4 ring-1 ring-cosmos-workshop/40"
				role="status"
			>
				<Blueprint
					class="size-12"
					id={researched.id}
					{progress}
				/>
				<span class="flex min-w-0 flex-1 flex-col">
					<span class="text-[10px] font-semibold uppercase tracking-widest text-white/40">Building · {Math.floor(progress * 100)}%</span>
					<span class="truncate text-sm font-semibold">{researched.name}</span>
				</span>
				<span class="shrink-0 whitespace-nowrap font-mono text-sm tabular-nums text-cosmos-workshop">{formatDuration(research.leftMs)}</span>
				<span
					class="absolute inset-x-0 top-0 h-0.5 origin-left bg-cosmos-workshop transition-transform duration-1000 ease-linear"
					style:transform="scaleX({progress})"
				></span>
			</div>
		{/if}
		<p class={NOTE}>The workshop lights up on the Earth while it works. {researched.description}</p>
		<TableLink
			class={TABLE_LINK}
			instrumentId={researched.id}
		/>
	{:else if instrument}
		{const buildable = $derived(starlight >= instrument.cost)}
		<Action
			cost={{ affordable: buildable, amount: instrument.cost, currency: CurrenciesTypes.STARLIGHT }}
			disabled={!buildable}
			hint="cosmos-instrument"
			icon={Telescope}
			label={instrument.name}
			onclick={event => cosmosManager.purchaseInstrument(instrument.id) && cosmosFx.instrument(event)}
			pulse={actionable && buildable}
		/>
		<p class={NOTE}>{instrument.tool ? '' : 'Your instruments have found everything they can. '}{instrument.description}</p>
		<TableLink
			class={TABLE_LINK}
			instrumentId={instrument.id}
		/>
	{:else}
		<p class="max-w-md text-center text-sm text-white/70 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]">Every object your instruments can see is in your sky.</p>
	{/if}
</div>
