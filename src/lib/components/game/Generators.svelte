<script lang="ts">
	import { CurrenciesTypes } from '#data/currencies.js';
	import { ELEMENT_GENERATOR_PERCENT, ELEMENTS, FAMILIES, GENERATOR_ELEMENTS } from '#data/elements.js';
	import { FeatureTypes } from '#data/features.js';
	import {
		GENERATOR_LEVEL_MULTIPLIER,
		GENERATOR_LEVEL_UP_COST,
		GENERATOR_TYPES,
		GENERATORS,
		getGeneratorColor,
		type GeneratorType,
	} from '#data/generators.js';
	import { GENERATOR_ICON_NAMES } from '#data/iconNames.js';
	import { ICONS } from '#data/icons.js';
	import { RealmTypes } from '#data/realms.js';
	import { boostLabel } from '#data/worldGenerators.js';
	import { GENERATOR_COST_MULTIPLIER, OVERDRIVE_COST, OVERDRIVE_PERIOD_MS } from '#lib/constants.js';
	import { formatNumber } from '#lib/utils.js';
	import { AmbientField, ELECTRON_FLIGHT } from '#helpers/canvas/AmbientField.js';
	import { AtomRenderer } from '#helpers/canvas/AtomRenderer.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { reveal, reveals } from '#helpers/reveals.svelte.js';
	import { autoBuyManager } from '#stores/autoBuy.svelte.js';
	import OverdriveButton from '#components/game/OverdriveButton.svelte';
	import AutoButton from '#components/ui/AutoButton.svelte';
	import HelpIcon from '#components/ui/HelpIcon.svelte';
	import Tabs from '#components/ui/Tabs.svelte';
	import Value from '#components/ui/Value.svelte';
	import { Orbit } from '@lucide/svelte';
	import { fade, fly, scale } from 'svelte/transition';

	/** A bulk purchase sends one comet per new electron, up to this many spread over the new slots. */
	const MAX_COMETS = 12;

	const PurchaseModes = {
		x1: 1,
		x5: 5,
		x25: 25,
		max: Infinity,
	} as const;
	type PurchaseMode = keyof typeof PurchaseModes;

	const purchaseModes = (Object.keys(PurchaseModes) as PurchaseMode[]).map(id => ({ id, label: id === 'max' ? 'Max' : `×${PurchaseModes[id]}` }));

	let selectedPurchaseMode: PurchaseMode = $state('x1');

	/** Folded once, `targets()` builds its list on each call. */
	const automatedByUpgrade = $derived(new Set(gameManager.effects.targets('auto_buy')));

	const hiddenGenerators = $derived(
		realmManager.live(RealmTypes.ATOMS, () =>
			GENERATOR_TYPES.filter(type => !gameManager.generators[type]?.unlocked && !gameManager.canAfford(GENERATORS[type].cost)),
		),
	);

	const obfuscatedGenerators = $derived(new Set(hiddenGenerators));
	/** The first hidden generator is teased rather than fully hidden, so the player always sees the next thing to unlock. */
	const fullyHiddenGenerators = $derived(new Set(hiddenGenerators.slice(1)));

	function amountFor(type: GeneratorType) {
		return selectedPurchaseMode === 'max' ? gameManager.getMaxAffordableGenerator(type) : PurchaseModes[selectedPurchaseMode];
	}

	/** What a click on the row would buy. A Max purchase moves the count and the balance at once, so everything here is read together. */
	function offerFor(type: GeneratorType) {
		const amount = amountFor(type);
		const cost = gameManager.getGeneratorCost(type, amount || 1);
		const affordable = amount > 0 && gameManager.canAfford({ amount: cost, currency: GENERATORS[type].cost.currency });
		const progress = (gameManager.generators[type]?.count ?? 0) % GENERATOR_LEVEL_UP_COST;
		const previewProgress = affordable ? Math.min(GENERATOR_LEVEL_UP_COST, progress + amount) : progress;
		return { affordable, amount, cost, previewProgress };
	}

	const offers = $derived(
		realmManager.live(
			RealmTypes.ATOMS,
			() => Object.fromEntries(GENERATOR_TYPES.map(type => [type, offerFor(type)])) as Record<GeneratorType, ReturnType<typeof offerFor>>,
		),
	);

	const totalProduction = $derived(GENERATOR_TYPES.reduce((sum, type) => sum + gameManager.generatorProductions[type], 0));

	const overdriven = $derived(new Set(gameManager.overdriveActive));
	/** Higgs Bosons per hour the running Overdrives cost. */
	const overdriveDrain = $derived(overdriven.size * OVERDRIVE_COST * (3_600_000 / OVERDRIVE_PERIOD_MS));
	const higgsBosons = $derived(currenciesManager.getAmount(CurrenciesTypes.HIGGS_BOSON));
	const overdriveHoursLeft = $derived(higgsBosons / overdriveDrain);

	/** `count` and `level` are the generator's values from before the purchase. */
	function playPurchase(type: GeneratorType, amount: number, count: number, level: number, origin: MouseEvent | { x: number; y: number }) {
		const newLevel = gameManager.generators[type]?.level ?? 0;

		/** The new electrons wait for a group of comets, each landing on the slot where one of them grows in. A level up empties the orbit instead, its comets then rain evenly over it. */
		const renderer = AtomRenderer.current;
		const line = GENERATOR_TYPES.filter(other => gameManager.generators[other]).indexOf(type);
		const before = count % GENERATOR_LEVEL_UP_COST;
		const after = (count + amount) % GENERATOR_LEVEL_UP_COST;
		const added = after - before;
		const comets = Math.min(MAX_COMETS, added > 0 ? added : amount);
		const target =
			renderer ?
				Array.from({ length: comets }, (_, i) =>
					added > 0 ?
						renderer.target(line, ELECTRON_FLIGHT, before + Math.floor((i * added) / comets), after)
					:	renderer.target(line, ELECTRON_FLIGHT, i, comets),
				)
			:	undefined;
		const burst = { flight: ELECTRON_FLIGHT, target };
		const extra = Math.min(8, Math.round(Math.log2(amount)));
		/** A level up changes the generator color, so it blooms in the new one. */
		const arrivals =
			newLevel > level ?
				AmbientField.emit(RealmTypes.ATOMS, 'bloom', origin, { ...burst, color: getGeneratorColor(newLevel), surge: 12 })
			:	AmbientField.emit(RealmTypes.ATOMS, 'embers', origin, { ...burst, color: getGeneratorColor(level), count: 4 + extra, surge: 2 + extra });
		if (arrivals.length > 0) renderer?.hold(line, Math.max(...arrivals), after);
	}

	function handlePurchase(type: GeneratorType, event: MouseEvent) {
		/** `offers` lags the balance, `purchaseGenerator` refuses what it can't pay. */
		const amount = amountFor(type);
		const { count = 0, level = 0 } = gameManager.generators[type] ?? {};
		if (gameManager.purchaseGenerator(type, amount)) playPurchase(type, amount, count, level, event);
	}

	function autoBuyDescription(name: string) {
		const { autoBuyAmount } = gameManager;
		if (autoBuyAmount === Infinity) return `Automatically buys as many ${name} as you can afford.`;
		return `Automatically buys ${autoBuyAmount > 1 ? 'up to ' : ''}${autoBuyAmount} ${name} whenever you can afford it.`;
	}

	function formatShare(production: number) {
		const share = (production / totalProduction) * 100;
		return share < 1 ? '<1%' : `${Math.round(share)}%`;
	}

	$effect(() => {
		autoBuyManager.onPurchase = (type, amount, count, level) => {
			if (realmManager.selectedRealmId !== RealmTypes.ATOMS) return;
			const row = document.querySelector(`[data-generator=${type}]`)?.getBoundingClientRect();
			if (row?.width) playPurchase(type, amount, count, level, { x: row.x + row.width / 2, y: row.y + row.height / 2 });
		};
		return () => (autoBuyManager.onPurchase = null);
	});

	$effect(() => {
		for (const type of GENERATOR_TYPES) {
			if (!gameManager.generators[type]?.unlocked && gameManager.canAfford(GENERATORS[type].cost)) gameManager.unlockGenerator(type);
		}
	});
</script>

<div class="bg-black/10 backdrop-blur-xs rounded-lg p-3 flex flex-col gap-2 lg:h-[calc(100dvh-204px)]">
	<div class="flex items-center justify-between gap-2">
		<div class="flex items-center gap-1.5">
			<h2 class="text-lg">Generators</h2>
			<HelpIcon position="bottom">
				{#snippet content()}
					<div class="flex flex-col gap-1.5 text-xs text-white/80">
						<p>Generators produce atoms every second, each one costs {Math.round((GENERATOR_COST_MULTIPLIER - 1) * 100)}% more than the last.</p>
						<p>
							Every {GENERATOR_LEVEL_UP_COST} of the same generator is a level: ×{GENERATOR_LEVEL_MULTIPLIER} production for that generator and a
							boost point to spend in Boosts.
						</p>
					</div>
				{/snippet}
			</HelpIcon>
		</div>
		{#if reveals.purchaseModes}
			<div in:reveal={{ y: 0 }}>
				<Tabs
					buttonClass="px-1.5 py-0.5 text-xs"
					label="Purchase amount"
					onselect={mode => (selectedPurchaseMode = mode)}
					role="radiogroup"
					selected={selectedPurchaseMode}
					tabs={purchaseModes}
				/>
			</div>
		{/if}
	</div>

	{#if gameManager.features[FeatureTypes.OVERDRIVE]}
		<p class="flex flex-wrap items-center gap-x-1 text-xs text-white/50">
			<Value class="font-medium text-white/70" currency={CurrenciesTypes.HIGGS_BOSON} value={higgsBosons} />
			{#if overdriven.size > 0}
				<span>
					· {overdriven.size} overdriven · -{formatNumber(overdriveDrain, 0)}/h · ~{formatNumber(overdriveHoursLeft, overdriveHoursLeft < 10 ? 1 : 0)}h left
				</span>
			{:else}
				<span>· No generator overdriven</span>
			{/if}
		</p>
	{/if}

	<div id="generators-list" class="flex flex-col gap-1.5 lg:overflow-y-auto custom-scrollbar px-1 flex-1">
		{#each GENERATOR_TYPES as type (type)}
			{const generator = $derived(GENERATORS[type])}
			{const saveData = $derived(gameManager.generators[type])}
			{const count = $derived(saveData?.count ?? 0)}
			{const offer = $derived(offers[type])}
			{const obfuscated = $derived(obfuscatedGenerators.has(type))}
			{const affinities = $derived(periodicManager.unlocked && !obfuscated ? GENERATOR_ELEMENTS[type] : undefined)}
			{const worlds = $derived(galaxyManager.generatorBoosts.get(type))}
			{const level = $derived(saveData?.level ?? 0)}
			{const color = $derived(getGeneratorColor(level))}
			{const nextColor = $derived(getGeneratorColor(level + 1))}
			{const levelProgress = $derived(count % GENERATOR_LEVEL_UP_COST)}
			{const production = $derived(gameManager.generatorProductions[type])}
			{const isAutomated = $derived(gameManager.settings.automation.generators.includes(type))}
			{const autoPurchasedCount = $derived(autoBuyManager.recentlyAutoPurchasedGenerators.get(type) ?? 0)}
			{const Icon = $derived(ICONS[GENERATOR_ICON_NAMES[type]])}

			<button
				class="relative text-start rounded-lg border p-2 transition-all duration-200 {offer.affordable ?
					'bg-white/5 border-white/10 hover:bg-white/10 cursor-pointer'
				:	'bg-white/5 border-transparent opacity-50 cursor-not-allowed'}"
				data-generator={type}
				hidden={fullyHiddenGenerators.has(type)}
				onclick={event => handlePurchase(type, event)}
				style="--color: {color};"
				transition:fade
			>
				{#if autoPurchasedCount > 0}
					<div
						class="absolute top-1 right-1 bg-blue-500/20 text-blue-300 font-medium text-[0.65rem] px-1 py-0.5 rounded border border-blue-500/30 z-10 pointer-events-none"
						in:scale={{ duration: 150, start: 0.5 }}
						out:fly={{ y: -20, duration: 300, opacity: 0, delay: 200 }}
					>
						+{formatNumber(autoPurchasedCount, 0)}
					</div>
				{/if}
				<div class="flex items-center gap-2.5">
					<div class="grid size-9 shrink-0 place-items-center rounded-md bg-black/20 {overdriven.has(type) ? 'ring-1 ring-amber-400/60' : ''}">
						{#if obfuscated}
							<span class="text-sm text-white/40">?</span>
						{:else}
							<Icon {color} size={26} />
						{/if}
					</div>
					<div class="min-w-0 flex-1">
						<div class="flex items-center gap-1.5">
							<h3 class="truncate text-sm font-semibold text-(--color)">{obfuscated ? '???' : generator.name}</h3>
							{#if level > 0}
								<span class="shrink-0 rounded-sm bg-(--color)/20 px-1 text-[10px] font-bold text-(--color)">Lv {level}</span>
							{/if}
							{#if count > 0}
								<span class="ml-auto text-base font-bold tabular-nums text-white/90">{formatNumber(count, 0)}</span>
							{/if}
						</div>
						{#if affinities}
							{const lit = $derived(affinities.filter(z => periodicManager.identifiedSet.has(z)).length)}
							<p
								class="flex items-center gap-1 whitespace-nowrap text-[10px] font-semibold leading-snug"
								data-hint="generator-elements"
								title="Each identified element adds +{ELEMENT_GENERATOR_PERCENT}% to this generator"
							>
								{#each affinities as z (z)}
									{const element = ELEMENTS[z - 1]}
									{const identified = $derived(periodicManager.identifiedSet.has(z))}
									<span class={identified ? '' : 'text-white/20'} style:color={identified ? FAMILIES[element.family].color : undefined}>{element.symbol}</span>
								{/each}
								{#if lit > 0}
									<span class="text-white/50">+{lit * ELEMENT_GENERATOR_PERCENT}%</span>
								{/if}
							</p>
						{/if}
						{#if worlds}
							<p
								class="flex items-center gap-1 whitespace-nowrap text-[10px] font-semibold leading-snug"
								data-hint="generator-worlds"
								title="The worlds you surveyed boost this generator"
							>
								<Orbit color="#ff9e7a" size={10} />
								<span class="text-white/50">{boostLabel(worlds)}</span>
							</p>
						{/if}
						<p class="flex items-center gap-1 whitespace-nowrap text-xs text-white/50">
							{#if production > 0}
								<Value class="font-medium text-accent-300" postfix="/s" value={production} />
								<span>· {formatShare(production)}</span>
							{:else if !obfuscated}
								<Value class="text-accent-300" postfix="/s each" prefix="+" value={gameManager.generatorUnitProductions[type]} />
							{/if}
							{#if count > 0}
								<span class="ml-auto shrink-0 whitespace-nowrap text-[10px] text-(--next-color)" style="--next-color: {nextColor};">
									{GENERATOR_LEVEL_UP_COST - levelProgress} to Lv {level + 1}
								</span>
							{/if}
						</p>
					</div>
				</div>
				<div class="mt-1.5 flex items-center justify-between gap-2 text-xs">
					<span class="flex min-w-0 items-center gap-1 whitespace-nowrap {offer.affordable ? 'text-white' : 'text-white/70'}">
						<Value currency={generator.cost.currency} value={offer.cost} />
						{#if selectedPurchaseMode !== 'x1' && offer.amount > 0}
							<span class="text-[10px] text-white/50">×{offer.amount}</span>
						{/if}
					</span>
					<span class="flex shrink-0 items-center gap-2">
						{#if gameManager.features[FeatureTypes.OVERDRIVE] && count > 0}
							<OverdriveButton
								active={overdriven.has(type)}
								onClick={e => {
									e.stopPropagation();
									gameManager.toggleOverdrive(type);
								}}
								paidUntil={gameManager.overdrive[type]?.paidUntil}
							/>
						{/if}
						{#if automatedByUpgrade.has(type)}
							<AutoButton
								description={autoBuyDescription(generator.name)}
								interval={gameManager.autoBuyIntervals[type]}
								nextFire={autoBuyManager.nextFireTimes.get(type)}
								onClick={e => {
									e.stopPropagation();
									gameManager.toggleAutomation(type);
								}}
								toggled={isAutomated}
							/>
						{/if}
					</span>
				</div>
				{#if count > 0}
					<div class="absolute bottom-0 inset-x-2 h-0.5 overflow-hidden rounded-full bg-white/5 pointer-events-none">
						<div
							class="absolute inset-0 origin-left opacity-30 transition-transform duration-300"
							style="background: {nextColor}; transform: scaleX({offer.previewProgress / GENERATOR_LEVEL_UP_COST});"
						></div>
						<div
							class="absolute inset-0 origin-left bg-(--color) opacity-70 transition-transform duration-300"
							style="transform: scaleX({levelProgress / GENERATOR_LEVEL_UP_COST});"
						></div>
					</div>
				{/if}
			</button>
		{/each}
	</div>
</div>
