<script lang="ts">
	import { CHROMATIC, CHROMATIC_COLORS } from '#data/chromatic.js';
	import { CLICKABLE_OBJECTS, COSMOS_OBJECTS_BY_ID, SKY_CLICK_TIERS, STUDY_MS, studyCost } from '#data/cosmos.js';
	import { CURRENCIES, CurrenciesTypes } from '#data/currencies.js';
	import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import type { ScreenTrack } from '#lib/cosmos/screenTrack.js';
	import { formatNumber, formatNumberFull } from '#lib/utils.js';
	import KeyButton from '#components/cosmos/KeyButton.svelte';
	import SiteLine from '#components/cosmos/SiteLine.svelte';
	import TargetFact from '#components/cosmos/TargetFact.svelte';
	import TargetFrame from '#components/cosmos/TargetFrame.svelte';
	import { ChevronDown } from '@lucide/svelte';
	import { slide } from 'svelte/transition';

	/** The picked object of the Solar System's sky on desktop. */
	interface Props {
		id: string;
		onClose: () => void;
		track: ScreenTrack<number | string>;
	}

	let { id, onClose, track }: Props = $props();

	/** Stays open from one object to the next. */
	let detailsOpen = $state(false);

	const object = $derived(COSMOS_OBJECTS_BY_ID[id]);
	const level = $derived(cosmosManager.level(id));
	const cost = $derived(studyCost(object, level));
	const skyLight = $derived(cosmosManager.skyLightOf(id));
	const affordable = $derived(realmManager.slow(() => currenciesManager.getAmount(CurrenciesTypes.STARLIGHT)) >= cost);
	const studying = $derived(cosmosManager.studying?.id === id);
	const otherStudying = $derived(cosmosManager.studying !== null && !studying);
	const taps = $derived(cosmosManager.tapsOf(id));
	const nextTier = $derived(SKY_CLICK_TIERS.find(tier => taps < tier));
</script>

<TargetFrame
	color="color-mix(in oklab, {object.color}, white 30%)"
	{id}
	kicker="{object.year} · {object.discoverer}"
	name={object.name}
	{onClose}
	{track}
>
	<dl class="flex flex-col gap-1.5">
		<TargetFact
			label={object.boost.label}
			stat={object.boost.stat}
			value="+{Math.round(object.boost.amount * (level + 1) * 100)}%"
		/>
		<TargetFact
			color="var(--color-cosmos-starlight)"
			currency={CurrenciesTypes.STARLIGHT}
			label="Starlight"
			value="{formatNumber(cosmosManager.starlightOf(id))}/s"
		/>
		{#each CHROMATIC_COLORS as color (color)}
			{const rate = $derived(skyLight[color] ?? 0)}
			{#if rate > 0}
				<TargetFact
					color={CURRENCIES[CHROMATIC[color].currency].color}
					currency={CHROMATIC[color].currency}
					label={CURRENCIES[CHROMATIC[color].currency].name}
					value="{formatNumber(rate)}/s"
				/>
			{/if}
		{/each}
		{#if CLICKABLE_OBJECTS.includes(object)}
			<TargetFact
				label="Taps{nextTier ? `, next at ${formatNumberFull(nextTier)}` : ''}"
				value={formatNumber(taps)}
			/>
		{/if}
	</dl>
	<div class="flex">
		<KeyButton
			busyMs={studying ? STUDY_MS : 0}
			cost={studying ? undefined : { affordable, amount: cost, currency: CurrenciesTypes.STARLIGHT }}
			disabled={!affordable || !cosmosManager.unlocked || otherStudying}
			elapsedMs={STUDY_MS - (cosmosManager.studying?.leftMs ?? STUDY_MS)}
			hint="cosmos-study"
			key="E"
			label={studying ? 'Studying…' : 'Study'}
			onclick={() => gameManager.studyCosmosObject(id)}
			sub="Lv {level}"
			title={otherStudying ? 'Another object is being studied.' : undefined}
		/>
	</div>
	<SiteLine
		compact
		objectId={id}
	/>
	<div>
		<p class="text-[13px] leading-snug text-white/65">{object.fact}</p>
		<button
			class="flex min-h-8 cursor-pointer items-center gap-1 text-xs text-accent-300 hover:text-accent-200"
			aria-expanded={detailsOpen}
			onclick={() => (detailsOpen = !detailsOpen)}
			type="button"
		>
			{detailsOpen ? 'Less' : 'More'}
			<ChevronDown
				class="transition-transform {detailsOpen ? 'rotate-180' : ''}"
				size={14}
			/>
		</button>
		{#if detailsOpen}
			<p
				class="text-[13px] leading-relaxed text-white/65"
				transition:slide={{ duration: 180 }}
			>
				{object.details}
			</p>
		{/if}
	</div>
</TargetFrame>
