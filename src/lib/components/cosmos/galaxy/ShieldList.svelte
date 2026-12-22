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
	import Value from '#components/ui/Value.svelte';
	import { Check, Lock } from '@lucide/svelte';
	import { untrack } from 'svelte';

	/** The reactor's output moves at 50 Hz, a read on the game's 1 s tick keeps the sheet from rerendering at that pace. */
	const cpm = $derived.by(() => {
		void gameManager.tickTime;
		return untrack(() => radiationManager.currentCpm);
	});
</script>

<!-- What the shield does: the star, what it throws at the ship, and the material that stops it. -->
{#snippet vignette(kind: StarKind, size: string)}
	<img
		class="aspect-3/2 shrink-0 rounded-md {size}"
		alt=""
		src="/cosmos/shields/{kind}.webp"
	/>
{/snippet}

{#snippet row(kind: StarKind, name: string, survived: boolean)}
	{const Icon = $derived(survived ? Check : Lock)}
	<div class="flex min-h-9 items-center gap-3 text-sm {survived ? 'text-white/80' : 'text-white/45'}">
		{@render vignette(kind, survived ? 'h-8' : 'h-8 opacity-50')}
		<span class="min-w-0 flex-1 truncate">{STAR_KINDS[kind].label}</span>
		<span class="shrink-0 text-xs text-white/50">{name}</span>
		<Icon
			class="shrink-0 {survived ? 'text-cosmos-reticle' : 'text-white/30'}"
			aria-hidden="true"
			size={14}
		/>
		<span class="sr-only">{survived ? 'survived' : 'locked'}</span>
	</div>
{/snippet}

<section
	class="flex shrink-0 flex-col gap-1"
	aria-labelledby="shields-title"
>
	<div class="flex items-baseline justify-between gap-2">
		<h3
			id="shields-title"
			class="text-[11px] font-semibold tracking-[0.14em] text-white/50 uppercase"
		>
			Shields
		</h3>
		<p class="truncate text-[11px] text-white/50">Each opens a kind of star</p>
	</div>

	{#each SUPPORTED_BY_HULL as id (id)}
		{@render row(id, `${DRIVES.orion.name} hull`, true)}
	{/each}

	{#each SHIELD_IDS as id (id)}
		{const shield = $derived(SHIELDS[id])}
		{const fitted = $derived(galaxyManager.shields.includes(id))}
		<!-- Only the next shield and those the toasts announce as buyable explain themselves: all of them ask for the same reactor test. -->
		{#if fitted || (id !== galaxyManager.nextShield && !galaxyManager.canBuyShield(id))}
			{@render row(shield.kind, shield.name, fitted)}
		{:else}
			{const element = $derived(ELEMENTS[shield.element - 1])}
			{const tested = $derived(galaxyManager.tested.includes(id))}
			{const affordable = $derived(currenciesManager.getAmount(CurrenciesTypes.COLONISTS) >= shield.colonists)}
			<div class="my-1 flex flex-col gap-2 rounded-lg bg-white/5 px-3 py-2.5">
				<div class="flex items-center gap-3">
					{@render vignette(shield.kind, 'h-18')}
					<div class="min-w-0 flex-1">
						<p class="truncate text-sm font-semibold text-white">{STAR_KINDS[shield.kind].label}</p>
						<p class="text-xs text-cosmos-workshop">{shield.name}</p>
						<p class="mt-1 text-[11px] leading-snug text-white/60">{STAR_KINDS[shield.kind].text}</p>
					</div>
				</div>
					{#if !periodicManager.identifiedSet.has(shield.element)}
						<span class="flex items-center gap-1.5 text-xs text-white/70">
							Identify {element.name}
							<span
								class="rounded border border-current/40 px-1 font-mono text-[11px] font-bold"
								style:color={FAMILIES[element.family].color}
								aria-hidden="true"
							>
								{element.symbol}
							</span>
						</span>
					{:else if tested}
						<button
							class="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg bg-accent-500 px-3 text-sm font-semibold text-white ring-1 ring-accent-400/45 enabled:hover:bg-accent-400 disabled:cursor-not-allowed disabled:bg-white/8 disabled:text-white/50 disabled:ring-white/10 motion-safe:enabled:active:scale-[0.98]"
							data-hint="ship-shield"
							disabled={!affordable}
							onclick={() => galaxyManager.buyShield(id)}
							type="button"
						>
							Fit
							<Value
								class="font-mono text-xs tabular-nums {affordable ? 'text-white' : 'text-red-300'}"
								currency={CurrenciesTypes.COLONISTS}
								currencyClass="size-3.25"
								value={shield.colonists}
							/>
						</button>
					{/if}

				<!-- Only the stable line is a live region: the CPM and the seconds held tick and would be announced every second. -->
				{#if galaxyManager.testing === id && !tested}
					<div class="flex flex-col gap-1.5">
						<p
							class="text-xs text-white/80"
							role="status"
						>
							Keep the reactor at {formatNumber(shield.cpm)} CPM for {SHIELD_HOLD_MS / 60_000} min
						</p>
						<span
							class="block h-1 overflow-hidden rounded-full bg-white/10"
							aria-hidden="true"
						>
							<span
								class="block h-full origin-left bg-cosmos-reticle"
								style:transform="scaleX({Math.min(1, galaxyManager.heldMs / SHIELD_HOLD_MS)})"
							></span>
						</span>
						<p class="flex justify-between gap-2 text-[11px] tabular-nums">
							<span class={cpm >= shield.cpm ? 'text-cosmos-reticle' : 'text-white/60'}>{formatNumber(cpm)} CPM now</span>
							<span class="text-white/50">{Math.floor(galaxyManager.heldMs / 1000)} / {SHIELD_HOLD_MS / 1000}s</span>
						</p>
						{#if reactorCeiling(radiationManager.rods) < shield.cpm}
							<p class="text-[11px] text-amber-300">Your rods stop below that, fit {ROD_MATERIALS.find((_, tier) => reactorCeiling(tier) >= shield.cpm)?.name} ones first</p>
						{/if}
					</div>
				{/if}
			</div>
		{/if}
	{/each}
</section>
