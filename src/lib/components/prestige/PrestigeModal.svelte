<script lang="ts">
	import PrestigeEntry from '#components/prestige/PrestigeEntry.svelte';
	import PrestigeHoldButton from '#components/prestige/PrestigeHoldButton.svelte';
	import ResetKeepGrid from '#components/prestige/ResetKeepGrid.svelte';
	import AutoButton from '#components/ui/AutoButton.svelte';
	import Currency from '#components/ui/Currency.svelte';
	import Modal from '#components/ui/Modal.svelte';
	import Tooltip from '#components/ui/Tooltip.svelte';
	import Value from '#components/ui/Value.svelte';
	import { CURRENCIES, CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
	import { FeatureTypes } from '#data/features.js';
	import { RealmTypes } from '#data/realms.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { effectBreakdown } from '#helpers/effects.js';
	import { GAIN_RATIO, MIN_AUTO_RUN_MS, PLATEAU_RUN_MS } from '#helpers/managers/autoPrestige.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
	import { clamp } from '#helpers/math.js';
	import { LAYERS } from '#helpers/stats.js';
	import type { EffectStat, PrestigeListItem } from '#lib/types/game.js';
	import { formatNumber } from '#lib/utils.js';
	import { clock } from '#stores/clock.svelte.js';
	import { prestigeStore } from '#stores/prestige.svelte.js';
	import { Info, Sparkles } from '@lucide/svelte';
	import { untrack } from 'svelte';

	interface Props {
		animation: 'electronize' | 'protonise';
		/** Gain before upgrades and boosts. */
		base: number;
		count: number;
		currency: CurrencyName;
		/** How the base gain grows, shown in the gain details. */
		formula: string;
		gain: number;
		layer: typeof LAYERS.ELECTRONIZE | typeof LAYERS.PROTONIZER;
		/** The next step of the base gain once the prestige is available, `progress` runs from 0 to 1 toward it. */
		next: { at: number; gain: number; progress: number } | undefined;
		onClose: () => void;
		onPrestige: () => void;
		perks: PrestigeListItem[];
		required: number;
		source: CurrencyName;
		stat: EffectStat;
		tagline: string;
	}

	let { animation, base, count, currency, formula, gain, layer, next, onClose, onPrestige, perks, required, source, stat, tagline }: Props = $props();

	const title = $derived(animation === 'protonise' ? 'Protonize' : 'Electronize');
	const auto = $derived(animation === 'protonise' ? ({ feature: FeatureTypes.AUTO_PROTONIZE, key: 'protonize' } as const) : ({ feature: FeatureTypes.AUTO_ELECTRONIZE, key: 'electronize' } as const));
	/** Read once a second: the gain moves at 50 Hz. */
	const forecast = $derived.by(() => {
		void clock.now;
		return untrack(() => gameManager.autoPrestige.forecast(gameManager, auto.key));
	});
	const color = $derived(CURRENCIES[currency].color);
	const shade = (percent: number) => `color-mix(in oklab, ${color} ${percent}%, black)`;
	const buttonGradient = $derived(`linear-gradient(100deg, ${shade(38)}, ${shade(68)}, ${shade(38)})`);
	const buttonStyle = $derived(
		`--hold-color: ${color}; --hold-color-2: color-mix(in oklab, ${color}, white 45%); --hold-glow: color-mix(in srgb, ${color} 65%, transparent);`,
	);

	const ready = $derived(gain > 0);
	const bank = $derived(currenciesManager.getAmount(currency));
	const earnedAllTime = $derived(currenciesManager.getEarnedAllTime(currency));
	const sourceAmount = $derived(currenciesManager.getAmount(source));
	/** Whole percents, so the ring transition only restarts when a step changes rather than on every 50 Hz atom commit. */
	const ringProgress = $derived(Math.floor(clamp(ready ? (next?.progress ?? 1) : sourceAmount / required, 0, 1) * 100) / 100);

	const breakdown = $derived({
		boost: gameManager.getCurrencyBoostMultiplier(currency),
		effects: effectBreakdown(gameManager.allEffectSources, stat, gameManager),
	});

	const keepBoosts = $derived(gameManager.quarkEntitlements.includes('convenience_keep_currency_boosts'));
	const keepGenerators = $derived(gameManager.keepsGenerators(layer));
	const resets: PrestigeListItem[] = $derived([
		{ currencies: [CurrenciesTypes.ATOMS], label: keepGenerators ? 'Atoms and Atom upgrades' : 'Atoms, generators and Atom upgrades' },
		...(layer >= LAYERS.ELECTRONIZE ? [{ currencies: [CurrenciesTypes.PROTONS], label: 'Protons' }] : []),
		...(gameManager.features[FeatureTypes.LEVELS] ? [{ label: 'Levels and XP' }] : []),
		...(gameManager.boostPointsUsed > 0 && !keepBoosts ? [{ label: 'Currency boosts' }] : []),
		...(layer >= LAYERS.ELECTRONIZE && gameManager.totalProtonisesRun > 0
			? [{ label: `Protonize count (${formatNumber(gameManager.totalProtonisesRun, 0)}), which powers per-Protonize upgrades` }]
			: []),
		...(gameManager.features[FeatureTypes.STABILITY_FIELD] ? [{ label: `Stability Field, now x${formatNumber(gameManager.stabilityMultiplier)}` }] : []),
		...(gameManager.activePowerUps.length > 0 ? [{ label: 'Active power-ups' }] : []),
	]);
	const keeps: PrestigeListItem[] = $derived([
		{ currencies: [currency], label: CURRENCIES[currency].name },
		...(layer < LAYERS.ELECTRONIZE && currenciesManager.getEarnedAllTime(CurrenciesTypes.ELECTRONS) > 0
			? [{ currencies: [CurrenciesTypes.ELECTRONS], label: 'Electrons' }]
			: []),
		...(keepGenerators ? [{ label: 'Generators' }] : []),
		{ label: gameManager.totalElectronizesAllTime > 0 ? 'Proton and Electron upgrades' : 'Proton upgrades' },
		...(gameManager.realms[RealmTypes.PHOTONS]?.unlocked
			? [{ currencies: [CurrenciesTypes.PHOTONS, CurrenciesTypes.EXCITED_PHOTONS], label: 'Photons and Photon upgrades' }]
			: []),
		...(radiationManager.unlocked ? [{ label: 'The reactor and its upgrades' }] : []),
		...(gameManager.totalIonizesAllTime > 0
			? [{ currencies: [CurrenciesTypes.RED_LIGHT, CurrenciesTypes.GREEN_LIGHT, CurrenciesTypes.BLUE_LIGHT], label: 'Light and Prism upgrades' }]
			: []),
		...(keepBoosts && gameManager.boostPointsUsed > 0 ? [{ label: 'Currency boosts' }] : []),
		{ label: 'Skills and achievements' },
	]);

	function handlePrestige() {
		prestigeStore.animation = animation;
		/** The reset waits for the flash to cover the screen. */
		setTimeout(onPrestige, 2000);
		onClose();
	}
</script>

{#snippet row(label: string, value: string, strong = false)}
	<div class="flex items-center justify-between gap-3">
		<span class="text-white/70">{label}</span>
		<span
			class="font-mono {strong ? 'font-semibold' : ''}"
			style:color={strong ? color : undefined}>{value}</span
		>
	</div>
{/snippet}

{#snippet total(label: string, value: number, classes: string)}
	<div class="flex flex-col gap-0.5 {classes}">
		<span class="text-xs font-semibold uppercase tracking-wider text-white/40">{label}</span>
		<span class="flex items-center gap-1.5 font-mono font-semibold tabular-nums text-white/90">
			<Currency
				name={currency}
				size={15}
			/>
			{formatNumber(value)}
		</span>
	</div>
{/snippet}

<Modal
	{onClose}
	width="sm"
>
	{#snippet header()}
		<h2 class="flex flex-1 items-baseline gap-3 text-2xl font-bold text-white">
			{title}
			{#if count > 0}
				<span class="text-sm font-normal text-white/50">{formatNumber(count, 0)} so far</span>
			{/if}
		</h2>
	{/snippet}

	<div class="flex flex-col gap-7">
		<p class="text-center text-gray-300">{tagline}</p>

		<div class="flex items-center gap-5">
			<div class="relative grid size-22 shrink-0 place-items-center">
				{#if ready}
					<div
						class="absolute inset-3 rounded-full opacity-30 blur-xl"
						style:background={color}
					></div>
				{/if}
				<svg
					class="absolute inset-0 -rotate-90"
					viewBox="0 0 88 88"
				>
					<circle
						class="stroke-white/10"
						cx="44"
						cy="44"
						fill="none"
						r="40"
						stroke-width="4"
					/>
					<circle
						class="transition-[stroke-dashoffset] duration-500"
						cx="44"
						cy="44"
						fill="none"
						pathLength="1"
						r="40"
						stroke={color}
						stroke-dasharray="1"
						stroke-dashoffset={1 - ringProgress}
						stroke-width="4"
					/>
				</svg>
				<Currency
					class="relative transition-opacity {ready ? '' : 'opacity-40'}"
					name={currency}
					size={38}
				/>
			</div>

			<div class="flex min-w-0 flex-col gap-0.5">
				<span class="flex items-center gap-1.5 text-sm text-white/70">
					You gain
					<Tooltip
						position="bottom"
						size="md"
					>
						<Info
							class="cursor-help text-white/50 transition-colors hover:text-white"
							size={14}
						/>
						{#snippet content()}
							<div class="flex flex-col gap-2 text-xs">
								<span
									class="text-[11px] font-bold uppercase tracking-wider"
									style:color>{CURRENCIES[currency].name} gain</span
								>
								<p class="text-[11px] text-white/70">{formula}</p>
								<div class="grid gap-1">
									{@render row('Base', formatNumber(base))}
									{@render row('Upgrades and boosts', base > 0 ? `x${formatNumber(gain / base)}` : '-')}
									{@render row('Total', formatNumber(gain), true)}
								</div>
								{#if breakdown.effects.length > 0 || breakdown.boost > 1}
									<div class="h-px bg-white/10"></div>
									{#each breakdown.effects as effect, i (effect.name + i)}
										{@render row(effect.name, effect.value)}
									{/each}
									{#if breakdown.boost > 1}
										{@render row(`${CURRENCIES[currency].name} boost`, `x${formatNumber(breakdown.boost)}`)}
									{/if}
								{/if}
							</div>
						{/snippet}
					</Tooltip>
				</span>
				<span
					class="flex items-center gap-1.5 font-mono text-3xl font-bold tabular-nums {ready ? '' : 'opacity-40'}"
					style:color
				>
					+{formatNumber(gain)}
				</span>
				<p class="text-xs text-white/50">
					{#if !ready}
						Reach <Value class="text-white/80" currency={source} currencyClass="size-3" precision={0} value={required} /> to {title}, {formatNumber(
							Math.min(sourceAmount / required, 1) * 100,
							0,
						)}% there.
					{:else if bank > 0}
						<span class="font-mono tabular-nums">{formatNumber(bank)}</span>
						<span class="text-white/30">→</span>
						<span class="font-mono font-semibold tabular-nums text-white">{formatNumber(bank + gain)}</span>
						{CURRENCIES[currency].name}
					{:else}
						Your first {CURRENCIES[currency].name}.
					{/if}
				</p>
				{#if ready && next}
					<p class="text-xs text-white/50">
						<span class="font-semibold text-white/85">+{formatNumber(next.gain)}</span> at
						<Value currency={source} currencyClass="size-3" value={next.at} />
					</p>
				{/if}
			</div>
		</div>

		{#if earnedAllTime > 0}
			<div class="grid grid-cols-2 text-sm">
				{@render total('Current', bank, 'pr-4')}
				{@render total('Earned all time', earnedAllTime, 'border-l border-white/10 pl-4')}
			</div>
		{/if}

		{#if perks.length > 0}
			<section class="flex flex-col gap-2">
				<h3 class="text-xs font-semibold uppercase tracking-wider text-white/40">Next run</h3>
				<ul class="flex flex-col gap-1.5 text-sm text-white/85">
					{#each perks as perk (perk.label)}
						<li class="flex gap-2">
							<Sparkles
								class="mt-0.5 shrink-0"
								size={14}
								{color}
							/>
							<PrestigeEntry {...perk} />
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		<ResetKeepGrid
			{color}
			{keeps}
			{resets}
		/>

		{#if gameManager.features[auto.feature]}
			<div class="flex items-center gap-2 text-xs text-white/50" data-hint="auto-toggle">
				<AutoButton
					description="{title} on its own once the gain reaches {GAIN_RATIO}x the last one, or beats it at all after {PLATEAU_RUN_MS / 60_000} minutes. A run always lasts {MIN_AUTO_RUN_MS / 60_000} minutes at least"
					onClick={() => (gameManager.settings.automation[auto.key] = !gameManager.settings.automation[auto.key])}
					status={forecast}
					toggled={gameManager.settings.automation[auto.key]}
				/>
				at {GAIN_RATIO}x the last gain, after {MIN_AUTO_RUN_MS / 60_000} min
			</div>
		{/if}

		<PrestigeHoldButton
			disabled={!ready}
			drift={5}
			gradient={buttonGradient}
			label="Hold to {title}"
			onHoldComplete={handlePrestige}
			style={buttonStyle}
		/>
	</div>
</Modal>
