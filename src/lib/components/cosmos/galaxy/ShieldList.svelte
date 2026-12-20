<script lang="ts">
	import { CurrenciesTypes } from '#data/currencies.js';
	import { ELEMENTS, FAMILIES } from '#data/elements.js';
	import { reactorCeiling, ROD_MATERIALS } from '#data/rods.js';
	import { STAR_KINDS, type StarKind } from '#data/stars.js';
	import { DRIVES, SHIELD_HOLD_MS, SHIELD_IDS, SHIELDS, SUPPORTED_BY_HULL } from '#data/starship.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
	import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
	import { formatNumber } from '#lib/utils.js';
	import Currency from '#components/ui/Currency.svelte';
	import { Check, Flame } from '@lucide/svelte';
	import { untrack } from 'svelte';

	/** The reactor's output moves at 50 Hz, a read on the game's 1 s tick keeps the sheet from rerendering at that pace. */
	const cpm = $derived.by(() => {
		void gameManager.tickTime;
		return untrack(() => radiationManager.currentCpm);
	});

	/**
	 * The fitted shields, the next one and any the toasts announce as buyable: all six at once read the same reactor test five times, right as the
	 * ship is finished.
	 */
	const shown = $derived(SHIELD_IDS.filter(id => galaxyManager.shields.includes(id) || id === galaxyManager.nextShield || galaxyManager.canBuyShield(id)));
</script>

{#snippet kind(id: StarKind)}
	<span class="flex min-w-0 flex-1 flex-col">
		<span class="truncate text-sm text-white/80">{STAR_KINDS[id].label}</span>
		<span class="text-[11px] text-white/50">{STAR_KINDS[id].text}</span>
	</span>
{/snippet}

<section
	class="flex shrink-0 flex-col gap-1 pb-2"
	aria-labelledby="shields-title"
>
	<div class="flex items-baseline justify-between gap-2 px-3">
		<h3
			id="shields-title"
			class="text-sm font-semibold text-white"
		>
			Shields
		</h3>
		<p class="truncate text-[11px] text-white/50">What your ship can survive</p>
	</div>

	{#each SUPPORTED_BY_HULL as id (id)}
		<div class="flex min-h-11 items-center gap-3 px-3">
			{@render kind(id)}
			<span class="shrink-0 text-xs text-white/60">{DRIVES.orion.name} hull</span>
			<Check
				class="shrink-0 text-cosmos-reticle"
				aria-hidden="true"
				size={16}
			/>
			<span class="sr-only">survived</span>
		</div>
	{/each}

	{#each shown as id (id)}
		{const shield = $derived(SHIELDS[id])}
		{const element = $derived(ELEMENTS[shield.element - 1])}
		{const fitted = $derived(galaxyManager.shields.includes(id))}
		{const identified = $derived(periodicManager.identifiedSet.has(shield.element))}
		{const tested = $derived(galaxyManager.tested.includes(id))}
		{const affordable = $derived(currenciesManager.getAmount(CurrenciesTypes.COLONISTS) >= shield.colonists)}
		<div class="flex min-h-11 items-center gap-3 px-3">
			{@render kind(shield.kind)}
			<span class="flex shrink-0 flex-col items-end gap-0.5">
				<span class="flex items-center gap-1.5 text-xs text-white/60">
					<Flame
						class="text-cosmos-workshop"
						aria-hidden="true"
						size={13}
					/>
					{shield.name}
				</span>
				{#if fitted}
					<span class="flex items-center gap-1 text-xs font-semibold text-cosmos-reticle">
						<Check
							aria-hidden="true"
							size={14}
						/>
						Fitted
					</span>
				{:else if !identified}
					<span class="flex items-center gap-1.5 text-xs text-white/70">
						<span
							class="rounded border border-current/40 px-1 font-mono text-[11px] font-bold"
							style:color={FAMILIES[element.family].color}
							title={element.name}
						>
							{element.symbol}
						</span>
						Identify {element.name}
					</span>
				{:else if tested}
					<button
						class="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-accent-500 px-3 text-sm font-semibold text-white ring-1 ring-accent-400/45 enabled:hover:bg-accent-400 disabled:cursor-not-allowed disabled:bg-white/8 disabled:text-white/50 disabled:ring-white/10 motion-safe:enabled:active:scale-[0.98]"
						data-hint="ship-shield"
						disabled={!affordable}
						onclick={() => galaxyManager.buyShield(id)}
						type="button"
					>
						Fit
						<span class={['flex items-center gap-1 font-mono text-xs tabular-nums', affordable ? 'text-white' : 'text-red-300']}>
							<Currency
								name={CurrenciesTypes.COLONISTS}
								size={13}
							/>
							{formatNumber(shield.colonists)}
						</span>
					</button>
				{/if}
			</span>
		</div>

		<!-- Only the stable line is a live region: the CPM and the seconds held tick and would be announced every second. -->
		{#if galaxyManager.testing === id && !tested}
			<div class="flex flex-col gap-1 px-3">
				<p class="flex items-center justify-between gap-2 text-[11px] tabular-nums">
					<span
						class="text-white/70"
						role="status"
					>
						Hold {formatNumber(shield.cpm)} CPM for {SHIELD_HOLD_MS / 60_000} min
					</span>
					<span class={cpm >= shield.cpm ? 'text-cosmos-reticle' : 'text-white/50'}>{formatNumber(cpm)} CPM now</span>
				</p>
				<span
					class="block h-0.5 overflow-hidden bg-white/10"
					aria-hidden="true"
				>
					<span
						class="block h-full origin-left bg-cosmos-reticle"
						style:transform="scaleX({Math.min(1, galaxyManager.heldMs / SHIELD_HOLD_MS)})"
					></span>
				</span>
				<p class="text-[11px] text-white/50 tabular-nums">{Math.floor(galaxyManager.heldMs / 1000)}s held</p>
				{#if reactorCeiling(radiationManager.rods) < shield.cpm}
					<p class="text-[11px] text-white/70">Fit {ROD_MATERIALS.find((_, tier) => reactorCeiling(tier) >= shield.cpm)?.name} rods in the reactor to reach {formatNumber(shield.cpm)} CPM</p>
				{/if}
			</div>
		{/if}
	{/each}
	{#if shown.length < SHIELD_IDS.length}
		<p class="px-3 text-[11px] text-white/50">
			{SHIELD_IDS.length - shown.length} more {SHIELD_IDS.length - shown.length === 1 ? 'shield' : 'shields'} after this one
		</p>
	{/if}
</section>
