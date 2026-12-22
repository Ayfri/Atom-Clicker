<script lang="ts">
	import { CurrenciesTypes } from '#data/currencies.js';
	import { DRIVE_IDS, DRIVES, hasGasGiant } from '#data/starship.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import Value from '#components/ui/Value.svelte';
	import { Check, Rocket } from '@lucide/svelte';

	const fuelled = $derived(hasGasGiant(galaxyManager.surveyed));
</script>

<section
	class="flex shrink-0 flex-col gap-1"
	aria-labelledby="drives-title"
>
	<h3
		id="drives-title"
		class="text-[11px] font-semibold tracking-[0.14em] text-white/50 uppercase"
	>
		Drives
	</h3>

	{#each DRIVE_IDS as id (id)}
		{const drive = $derived(DRIVES[id])}
		{const flying = $derived(galaxyManager.drive === drive)}
		{const owned = $derived(drive.price === null || galaxyManager.drives.includes(id))}
		{const speed = $derived(DRIVES.orion.msPerLy / drive.msPerLy)}
		<div class={['flex items-center gap-3', owned ? 'min-h-9' : 'min-h-14 rounded-lg bg-white/5 px-3 py-1.5']}>
			<Rocket
				class="shrink-0 {flying ? 'text-cosmos-workshop' : 'text-white/40'}"
				aria-hidden="true"
				size={16}
			/>
			<span class="flex min-w-0 flex-1 flex-col">
				<span class="truncate text-sm {owned && !flying ? 'text-white/60' : 'font-semibold text-white'}">{drive.name}</span>
				<span class="text-[11px] text-white/60 tabular-nums">Reach {drive.reach} ly{speed > 1 ? `, ${speed}x faster` : ''}</span>
			</span>
			{#if owned}
				<span class="flex items-center gap-1 text-xs font-semibold {flying ? 'text-cosmos-reticle' : 'text-white/50'}">
					<Check
						aria-hidden="true"
						size={14}
					/>
					{flying ? 'Flying' : 'Owned'}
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
					<Value
						class="font-mono text-xs tabular-nums {affordable ? 'text-white' : 'text-red-300'}"
						currency={CurrenciesTypes.COLONISTS}
						currencyClass="size-3.25"
						value={drive.price}
					/>
				</button>
			{/if}
		</div>
	{/each}
</section>
