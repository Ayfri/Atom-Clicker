<script lang="ts">
	import { CurrenciesTypes } from '#data/currencies.js';
	import { DRIVE_IDS, DRIVES, hasGasGiant } from '#data/starship.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { formatNumber } from '#lib/utils.js';
	import Currency from '#components/ui/Currency.svelte';
	import { Check, Rocket } from '@lucide/svelte';

	const fuelled = $derived(hasGasGiant(galaxyManager.surveyed));
</script>

<section
	class="flex shrink-0 flex-col gap-1 pb-2"
	aria-labelledby="drives-title"
>
	<div class="flex items-baseline justify-between gap-2 px-3">
		<h3
			id="drives-title"
			class="text-sm font-semibold text-white"
		>
			Drives
		</h3>
		<p class="truncate text-[11px] text-white/50">How far and how fast the ship flies</p>
	</div>

	{#each DRIVE_IDS as id (id)}
		{const drive = $derived(DRIVES[id])}
		{const owned = $derived(drive.price === null || galaxyManager.drives.includes(id))}
		<div class="flex min-h-11 items-center gap-3 px-3">
			<span class="flex min-w-0 flex-1 flex-col">
				<span class="flex items-center gap-1.5 truncate text-sm text-white/80">
					<Rocket
						class="shrink-0 text-cosmos-workshop"
						aria-hidden="true"
						size={13}
					/>
					{drive.name}
				</span>
				<span class="text-[11px] text-white/50">{drive.title} · reach {drive.reach} ly</span>
			</span>
			{#if owned}
				<span class="flex items-center gap-1 text-xs font-semibold text-cosmos-reticle">
					<Check
						aria-hidden="true"
						size={14}
					/>
					{galaxyManager.drive === drive ? 'Flying' : 'Owned'}
				</span>
			{:else if !fuelled}
				<span class="text-right text-xs text-white/70">Survey a gas giant<br /><span class="text-[11px] text-white/50">for its helium 3</span></span>
			{:else if drive.price !== null}
				{const affordable = $derived(currenciesManager.getAmount(CurrenciesTypes.COLONISTS) >= drive.price)}
				<button
					class="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-accent-500 px-3 text-sm font-semibold text-white ring-1 ring-accent-400/45 enabled:hover:bg-accent-400 disabled:cursor-not-allowed disabled:bg-white/8 disabled:text-white/50 disabled:ring-white/10 motion-safe:enabled:active:scale-[0.98]"
					data-hint="ship-drive"
					disabled={!affordable}
					onclick={() => galaxyManager.buyDrive(id)}
					type="button"
				>
					Fit
					<span class={['flex items-center gap-1 font-mono text-xs tabular-nums', affordable ? 'text-white' : 'text-red-300']}>
						<Currency
							name={CurrenciesTypes.COLONISTS}
							size={13}
						/>
						{formatNumber(drive.price)}
					</span>
				</button>
			{/if}
		</div>
	{/each}
</section>
