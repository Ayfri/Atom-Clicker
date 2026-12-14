<script lang="ts">
	import { CurrenciesTypes } from '#data/currencies.js';
	import { STAT_LABELS } from '#data/elements.js';
	import { STARS_BY_ID } from '#data/stars.js';
	import { flightLabel, tripMs } from '#data/starship.js';
	import { type BodyKind, generateSystem } from '#data/systems.js';
	import { WORKSHOP } from '#helpers/cosmosFx.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { type BodyRow, bodyRows, hiddenCount } from '#lib/cosmos/system/bodyRows.js';
	import { tintOf } from '#lib/cosmos/system/palettes.js';
	import type { GalaxyScan } from '#lib/types/game.js';
	import { formatNumber } from '#lib/utils.js';
	import FillLine from '#components/cosmos/FillLine.svelte';
	import Currency from '#components/ui/Currency.svelte';
	import { Ellipsis, Flag, Gem, Globe, Moon, Radar, Rocket, Sparkle, X } from '@lucide/svelte';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import { bodyBoostPercent, bodyStarlightRate } from './bodyStats.js';

	interface Props {
		onClose: () => void;
		onPick: (index: number) => void;
		selected: number | null;
		star: string;
	}

	let { onClose, onPick, selected, star }: Props = $props();

	const ICONS: Record<BodyKind, typeof Globe> = { asteroid: Gem, belt: Ellipsis, comet: Sparkle, moon: Moon, planet: Globe };

	const system = $derived(generateSystem(STARS_BY_ID[star]));
	const surveyed = $derived(galaxyManager.surveyed[star] ?? []);
	/** A string so the once-a-second clock only rebuilds the rows when the scanner finds something. */
	const foundKey = $derived(JSON.stringify(galaxyManager.signals(gameManager.tickTime)));
	const found = $derived<Pick<GalaxyScan, 'detected' | 'located'>>(JSON.parse(foundKey));
	const rows = $derived(bodyRows(system, surveyed, found));
	const hidden = $derived(hiddenCount(system, surveyed, found));
	const from = $derived(galaxyManager.body ?? system.colony);
	const trip = $derived(galaxyManager.trip);
	/** Where the ship is parked, or where it is heading on a trip. */
	const ship = $derived(trip?.to ?? from);
</script>

{#snippet shipMark(index: number)}
	{#if index === ship}
		{#if trip}
			<span class="relative h-0.5 w-8 shrink-0 overflow-hidden rounded-full bg-white/15">
				{#key trip.departedAt}
					<FillLine
						color={WORKSHOP}
						duration={trip.arrivesAt - trip.departedAt}
						elapsed={Math.max(0, gameManager.tickTime - trip.departedAt)}
					/>
				{/key}
			</span>
		{/if}
		<Rocket
			class="shrink-0 text-cosmos-workshop"
			aria-label={trip ? 'The ship is heading here' : 'The ship is here'}
			size={13}
		/>
	{/if}
{/snippet}

{#snippet row({ index, state }: BodyRow)}
	{const body = $derived(system.bodies[index])}
	{const Icon = $derived(ICONS[body.kind])}
	<button
		class={['flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left enabled:hover:bg-white/5', selected === index && 'bg-white/8']}
		disabled={state === 'detected'}
		onclick={() => onPick(index)}
		type="button"
	>
		{#if state === 'detected' || state === 'located'}
			<Radar
				class="shrink-0 text-cosmos-signal"
				aria-hidden="true"
				size={16}
			/>
			<span class="min-w-0 flex-1 text-sm font-semibold text-white/45">???</span>
			{@render shipMark(index)}
			<span class="shrink-0 text-xs text-white/45 tabular-nums">{state === 'detected' ? 'Locating' : `Signal · ${flightLabel(tripMs(system, from, index))}`}</span>
		{:else}
			{const level = $derived(galaxyManager.level(body.id))}
			<span
				class="size-2.5 shrink-0 rounded-full"
				style:background-color={tintOf(body)}
			></span>
			<span class="flex min-w-0 flex-1 flex-col gap-0.5">
				<span class="flex min-w-0 items-center gap-1.5">
					<Icon
						class="shrink-0 text-white/50"
						aria-hidden="true"
						size={13}
					/>
					<span class="truncate text-sm font-semibold text-white">{body.name}</span>
					{#if state === 'colony'}
						<Flag
							class="shrink-0 text-cosmos-reticle"
							aria-label="Your colony"
							size={13}
						/>
					{/if}
					{@render shipMark(index)}
					<span class="ml-auto shrink-0 font-mono text-[0.7rem] text-cosmos-starlight/60 tabular-nums">
						{formatNumber(bodyStarlightRate(body, level))}/s
					</span>
				</span>
				<span class="flex min-w-0 items-center gap-1.5 text-xs text-white/60">
					<span class="font-mono text-white/85 tabular-nums">+{bodyBoostPercent(body, level)}%</span>
					<span class="truncate">{STAT_LABELS[body.boost.stat] ?? body.boost.stat}</span>
					<span class="ml-auto flex shrink-0 items-center gap-1 font-mono text-[#ff9e7a] tabular-nums">
						<Currency
							name={CurrenciesTypes.COLONISTS}
							size={12}
						/>
						{formatNumber(body.colonists)}
					</span>
					<span class="w-9 shrink-0 text-right text-[0.65rem] text-white/50">Lv {level}</span>
				</span>
			</span>
		{/if}
	</button>
{/snippet}

<section
	class="flex max-h-full min-h-0 flex-col rounded-xl bg-cosmos-hud/95 shadow-2xl ring-1 ring-white/10"
	aria-label="Bodies of {system.star.name}"
	transition:fly|global={{ duration: 300, easing: cubicOut, x: '-110%' }}
>
	<header class="flex items-center gap-2 p-2 pl-4">
		<h2 class="flex-1 text-sm font-semibold">Bodies <span class="ml-1 text-xs font-normal text-white/40 tabular-nums">{surveyed.length} of {system.bodies.length} surveyed</span></h2>
		<button
			class="grid size-11 shrink-0 place-items-center rounded-lg text-white/50 transition-colors hover:bg-white/10 hover:text-white md:size-9"
			aria-label="Close"
			onclick={onClose}
			type="button"
		>
			<X size={18} />
		</button>
	</header>

	<ul class="custom-scrollbar flex min-h-0 flex-col overflow-y-auto overscroll-contain px-2 pb-2">
		{#each rows as parent (parent.index)}
			<li>
				{@render row(parent)}
				{#if parent.children.length}
					<ul class="ml-3.5 border-l border-white/10 pl-1.5">
						{#each parent.children as child (child.index)}
							<li>{@render row(child)}</li>
						{/each}
					</ul>
				{/if}
			</li>
		{/each}
		{#if hidden > 0}
			<li class="px-2 pt-2 text-xs text-white/45">The scanner finds more with every sweep.</li>
		{/if}
	</ul>
</section>
