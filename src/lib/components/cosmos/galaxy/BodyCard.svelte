<script lang="ts">
	import { bodyStudyCost, STUDY_MS } from '#data/cosmos.js';
	import { CurrenciesTypes } from '#data/currencies.js';
	import { STAT_LABELS } from '#data/elements.js';
	import type { GeneratedBody, GeneratedSystem, WorldArchetype } from '#data/systems.js';
	import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { tintOf } from '#lib/cosmos/system/palettes.js';
	import { formatNumber } from '#lib/utils.js';
	import ActionButton from '#components/cosmos/ActionButton.svelte';
	import Currency from '#components/ui/Currency.svelte';
	import { Orbit, X } from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	interface Props {
		body: GeneratedBody;
		/** What the card offers besides the study, the system view puts the trip button here. */
		children?: Snippet;
		onClose: () => void;
		system: GeneratedSystem;
	}

	let { body, children, onClose, system }: Props = $props();

	const KINDS: Record<WorldArchetype, string> = {
		desert: 'Desert world',
		gas: 'Gas giant',
		ice: 'Ice world',
		lava: 'Lava world',
		ocean: 'Ocean world',
		rocky: 'Rocky world',
	};

	const level = $derived(galaxyManager.level(body.id));
	const cost = $derived(bodyStudyCost(body, level));
	const affordable = $derived(currenciesManager.getAmount(CurrenciesTypes.STARLIGHT) >= cost);
	const studying = $derived(galaxyManager.studying?.id === body.id);
	const otherStudying = $derived(galaxyManager.studying !== null && !studying);
	const kind = $derived.by(() => {
		if (body.kind === 'moon' && body.parent !== null) return `Moon of ${system.bodies[body.parent].name}`;
		if (body.kind === 'asteroid' && body.revealedBy !== null) return `Asteroid in the ${system.bodies[body.revealedBy].name}`;
		if (body.kind === 'belt') return 'Asteroid belt';
		if (body.kind === 'comet') return 'Comet';
		return KINDS[body.archetype];
	});
	/** Small bodies boost by half a percent per level, a rounded percent would show the same value after a study. */
	const boost = $derived(Number((body.boost.amount * (level + 1) * 100).toFixed(1)));
	/** Shown like a sky object's: the Ionize multiplier and the Starlight boost apply to every Starlight credit. */
	const radiates = $derived(body.starlight * (1 + level) * cosmosManager.starlightMultiplier * cosmosManager.starlightBoost);
</script>

<!--
	Same shell as the object panel: on phones it scrolls inside the height its wrapper leaves, so the pinned header keeps the close button in reach.
	Its children never shrink, or a short wrapper squashes the buttons to a sliver instead of scrolling.
-->
<article class="flex min-h-0 w-full max-w-sm flex-col gap-3 overflow-y-auto *:shrink-0 overscroll-contain rounded-xl bg-cosmos-hud/95 p-4 shadow-2xl ring-1 ring-white/10">
	<header class="sticky top-0 z-10 -mx-4 -mt-4 flex items-start gap-1 bg-cosmos-hud px-4 pt-4 pb-1">
		<div class="min-w-0 flex-1">
			<p class="text-[10px] font-semibold uppercase tracking-widest text-white/40">{kind}{body.index === system.colony ? ' · Your colony' : ''}</p>
			<h2
				class="text-xl font-bold"
				style:color={tintOf(body)}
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
			<dd class="flex items-center gap-1 font-mono tabular-nums text-cosmos-starlight">
				<Currency
					name={CurrenciesTypes.STARLIGHT}
					size={14}
				/>
				{formatNumber(radiates)}/s
			</dd>
		</div>
		<div>
			<dt class="text-[10px] font-semibold uppercase tracking-widest text-white/40">Boost</dt>
			<dd class="font-semibold text-white">+{boost}% {STAT_LABELS[body.boost.stat] ?? body.boost.stat}</dd>
		</div>
		<div>
			<dt class="text-[10px] font-semibold uppercase tracking-widest text-white/40">Colonists</dt>
			<dd class="flex items-center gap-1 font-mono tabular-nums text-[#ff9e7a]">
				<Currency
					name={CurrenciesTypes.COLONISTS}
					size={14}
				/>
				{formatNumber(body.colonists)}
			</dd>
		</div>
	</dl>

	<!-- The study and what the system view adds (the trip) share one row from `sm` up, so the card fits a desktop screen without scrolling, and stack on a narrow phone. -->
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
