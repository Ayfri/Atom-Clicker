<script lang="ts">
	import { bodyStudyCost, STUDY_MS } from '#data/cosmos.js';
	import { CURRENCIES, CurrenciesTypes } from '#data/currencies.js';
	import { STAT_LABELS } from '#data/elements.js';
	import { GENERATORS } from '#data/generators.js';
	import { flightLabel } from '#data/starship.js';
	import type { GeneratedBody, GeneratedSystem } from '#data/systems.js';
	import { boostLabel, worldGenerator } from '#data/worldGenerators.js';
	import { Confirm } from '#helpers/Confirm.svelte.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import type { ScreenTrack } from '#lib/cosmos/screenTrack.js';
	import { tintOf } from '#lib/cosmos/system/palettes.js';
	import { formatNumber } from '#lib/utils.js';
	import KeyButton from '#components/cosmos/KeyButton.svelte';
	import TargetFact from '#components/cosmos/TargetFact.svelte';
	import TargetFrame from '#components/cosmos/TargetFrame.svelte';
	import { bodyBoostPercent, bodyStarlightRate, kindLabel } from './bodyStats.js';

	/** The picked world of a star system on desktop, or the signal it still is. */
	interface Props {
		body: GeneratedBody;
		onClose: () => void;
		surveyed: boolean;
		system: GeneratedSystem;
		track: ScreenTrack<number | string>;
		/** Flight time from the ship, null where the ship can't be sent. */
		trip: number | null;
	}

	let { body, onClose, surveyed, system, track, trip }: Props = $props();

	const level = $derived(galaxyManager.level(body.id));
	const cost = $derived(bodyStudyCost(body, level));
	const affordable = $derived(realmManager.slow(() => currenciesManager.getAmount(CurrenciesTypes.STARLIGHT)) >= cost);
	const studying = $derived(galaxyManager.studying?.id === body.id);
	const otherStudying = $derived(galaxyManager.studying !== null && !studying);
	const feeds = $derived(worldGenerator(body));

	const confirm = new Confirm();
	$effect(() => {
		void [body, galaxyManager.body, galaxyManager.trip];
		return confirm.disarm;
	});
</script>

<TargetFrame
	color={surveyed ? `color-mix(in oklab, ${tintOf(body)}, white 45%)` : 'var(--color-cosmos-reticle)'}
	id={body.index}
	kicker={surveyed ? kindLabel(body, system) + (body.index === system.colony ? ' · Your colony' : '') : 'Signal'}
	name={surveyed ? body.name : 'Unknown world'}
	{onClose}
	{track}
>
	{#if surveyed}
		<dl class="flex flex-col gap-1.5">
			<TargetFact
				label={STAT_LABELS[body.boost.stat] ?? body.boost.stat}
				stat={body.boost.stat}
				value="+{bodyBoostPercent(body, level)}%"
			/>
			{#if feeds}
				<TargetFact
					label="{GENERATORS[feeds.tier].name} generator"
					title={feeds.flavor}
					value={boostLabel(feeds.amount * (level + 1) * galaxyManager.weightOf(body.id))}
				/>
			{/if}
			<TargetFact
				color="var(--color-cosmos-starlight)"
				currency={CurrenciesTypes.STARLIGHT}
				label="Starlight"
				value="{formatNumber(bodyStarlightRate(body, level))}/s"
			/>
			<TargetFact
				color={CURRENCIES[CurrenciesTypes.COLONISTS].color}
				currency={CurrenciesTypes.COLONISTS}
				label="Colonists"
				value={formatNumber(body.colonists)}
			/>
		</dl>
		<div class="flex">
			<KeyButton
				busyMs={studying ? STUDY_MS : 0}
				cost={studying ? undefined : { affordable, amount: cost, currency: CurrenciesTypes.STARLIGHT }}
				disabled={!affordable || otherStudying}
				elapsedMs={studying && galaxyManager.studying ? Math.max(0, gameManager.tickTime - galaxyManager.studying.at) : 0}
				key="E"
				label={studying ? 'Studying…' : 'Study'}
				onclick={() => galaxyManager.study(body.id, gameManager.tickTime)}
				sub="Lv {level}"
				title={otherStudying ? 'Another world is being studied.' : undefined}
			/>
			{#if trip !== null}
				<KeyButton
					armed={confirm.armed}
					key="F"
					label={confirm.armed ? 'Skip survey?' : 'Send the ship'}
					onclick={() => confirm.press(galaxyManager.toSurvey !== null, () => galaxyManager.sendShip(body.index, gameManager.tickTime))}
					sub={confirm.armed ? 'Press again' : flightLabel(trip)}
				/>
			{/if}
		</div>
	{:else}
		<p class="text-sm text-white/65">{trip === null ? (galaxyManager.trip?.to === body.index ? 'The ship is on its way.' : 'The ship can go there after this trip.') : `The ship can be there in ${flightLabel(trip)}.`}</p>
	{/if}
</TargetFrame>
