<script lang="ts">
	import { bodyStudyCost, STUDY_MS } from '#data/cosmos.js';
	import { CurrenciesTypes } from '#data/currencies.js';
	import { STAT_LABELS } from '#data/elements.js';
	import { GENERATORS } from '#data/generators.js';
	import { ICONS } from '#data/icons.js';
	import { GENERATOR_ICON_NAMES } from '#data/iconNames.js';
	import type { GeneratedBody, GeneratedSystem } from '#data/systems.js';
	import { boostLabel, worldGenerator } from '#data/worldGenerators.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { tintOf } from '#lib/cosmos/system/palettes.js';
	import ActionButton from '#components/cosmos/ActionButton.svelte';
	import StatIcon from '#components/cosmos/StatIcon.svelte';
	import Value from '#components/ui/Value.svelte';
	import { Orbit, X } from '@lucide/svelte';
	import type { Snippet } from 'svelte';
	import { bodyBoostPercent, bodyStarlightRate, kindLabel } from './bodyStats.js';

	interface Props {
		body: GeneratedBody;
		/** Offered next to the study button, the system view puts the trip button here. */
		children?: Snippet;
		onClose: () => void;
		system: GeneratedSystem;
	}

	let { body, children, onClose, system }: Props = $props();

	const level = $derived(galaxyManager.level(body.id));
	const cost = $derived(bodyStudyCost(body, level));
	const affordable = $derived(realmManager.slow(() => currenciesManager.getAmount(CurrenciesTypes.STARLIGHT)) >= cost);
	const studying = $derived(galaxyManager.studying?.id === body.id);
	const otherStudying = $derived(galaxyManager.studying !== null && !studying);
	const feeds = $derived(worldGenerator(body));
	const boost = $derived(bodyBoostPercent(body, level));
	const radiates = $derived(bodyStarlightRate(body, level));
</script>

<!-- On phones it scrolls inside the height its wrapper leaves, children never shrink: a short wrapper would squash the buttons to a sliver. -->
<article class="flex min-h-0 w-full max-w-sm flex-col gap-3 overflow-y-auto *:shrink-0 overscroll-contain rounded-xl bg-cosmos-hud/95 p-4 shadow-2xl ring-1 ring-white/10">
	<!-- Sticky counts from inside the padding, so `top-0` would push the header down by it. -->
	<header class="sticky -top-4 z-10 -mx-4 -mt-4 flex items-start gap-1 bg-cosmos-hud px-4 pt-4 pb-1">
		<div class="min-w-0 flex-1">
			<p class="text-[10px] font-semibold uppercase tracking-widest text-white/40">{kindLabel(body, system)}{body.index === system.colony ? ' · Your colony' : ''}</p>
			<h2
				class="text-xl font-bold"
				style:color="color-mix(in oklab, {tintOf(body)}, white 40%)"
			>
				{body.name}
			</h2>
		</div>
		<button
			class="-mt-1.5 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-white/50 transition-colors hover:bg-white/10 hover:text-white"
			aria-label="Close"
			onclick={onClose}
			type="button"
		>
			<X size={18} />
		</button>
	</header>

	<dl class="grid grid-cols-2 gap-3 text-sm">
		<div>
			<dt class="text-[10px] font-semibold uppercase tracking-widest text-white/40">Radiates</dt>
			<dd class="font-mono tabular-nums text-cosmos-starlight">
				<Value
					currency={CurrenciesTypes.STARLIGHT}
					currencyClass="size-3.5"
					postfix="/s"
					value={radiates}
				/>
			</dd>
		</div>
		<div>
			<dt class="text-[10px] font-semibold uppercase tracking-widest text-white/40">Boost</dt>
			<dd class="flex items-center gap-1 font-semibold text-white">
				+{boost}%
				<StatIcon
					size={14}
					stat={body.boost.stat}
				/>
				{STAT_LABELS[body.boost.stat] ?? body.boost.stat}
			</dd>
		</div>
		{#if feeds}
			{const Icon = $derived(ICONS[GENERATOR_ICON_NAMES[feeds.tier]])}
			<div title={feeds.flavor}>
				<dt class="text-[10px] font-semibold uppercase tracking-widest text-white/40">Generator</dt>
				<dd class="flex items-center gap-1 font-semibold text-white">
					{boostLabel(feeds.amount * (level + 1) * galaxyManager.weightOf(body.id))}
					<Icon
						color="currentColor"
						size={14}
					/>
					{GENERATORS[feeds.tier].name}
				</dd>
			</div>
		{/if}
		<div>
			<dt class="text-[10px] font-semibold uppercase tracking-widest text-white/40">Colonists</dt>
			<dd class="font-mono tabular-nums text-[#ff9e7a]">
				<Value
					currency={CurrenciesTypes.COLONISTS}
					currencyClass="size-3.5"
					value={body.colonists}
				/>
			</dd>
		</div>
	</dl>

	<div class="flex gap-2 *:min-w-0 max-sm:flex-col sm:*:flex-1">
		<ActionButton
			busyMs={studying ? STUDY_MS : 0}
			cost={studying ? undefined : { affordable, amount: cost, currency: CurrenciesTypes.STARLIGHT }}
			disabled={!affordable || otherStudying}
			elapsedMs={studying && galaxyManager.studying ? Math.max(0, gameManager.tickTime - galaxyManager.studying.at) : 0}
			icon={Orbit}
			label={studying ? 'Studying…' : 'Study'}
			onclick={() => galaxyManager.study(body.id, gameManager.tickTime)}
			sub="Lv {level}"
			title={otherStudying ? 'Another world is being studied.' : undefined}
		/>
		{@render children?.()}
	</div>
</article>
