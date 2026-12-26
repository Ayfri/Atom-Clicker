<script lang="ts">
	import { COSMOS_OBJECTS_BY_ID } from '#data/cosmos.js';
	import { CurrenciesTypes } from '#data/currencies.js';
	import { STAR_KINDS, starColor, STARS_BY_ID } from '#data/stars.js';
	import { CHARTS_NEEDED, SUPPORTED_BY_HULL } from '#data/starship.js';
	import { cosmosFx } from '#helpers/cosmosFx.js';
	import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import type { CosmosScene } from '#lib/cosmos/CosmosScene.svelte.js';
	import ActionButton from '#components/cosmos/ActionButton.svelte';
	import SiteLine from '#components/cosmos/SiteLine.svelte';
	import StatIcon from '#components/cosmos/StatIcon.svelte';
	import Value from '#components/ui/Value.svelte';
	import { ChevronRight, Rocket } from '@lucide/svelte';

	interface Props {
		scene: CosmosScene;
	}

	let { scene }: Props = $props();

	const chartedStar = $derived(scene.revealed ? STARS_BY_ID[scene.revealed] : undefined);
	const revealed = $derived(scene.revealed ? COSMOS_OBJECTS_BY_ID[scene.revealed] : null);
</script>

{#if revealed}
	<div class="absolute inset-x-0 bottom-(--cosmos-dock-height) flex justify-center p-3 sm:p-4">
		<article
			class="discovery-card flex w-full max-w-sm flex-col gap-3 rounded-xl bg-cosmos-hud/95 p-5 shadow-2xl ring-1 ring-white/10"
			onanimationstart={event => cosmosFx.discovery(event.currentTarget, revealed.color)}
		>
			<div>
				<p class="text-[10px] font-semibold uppercase tracking-widest text-cosmos-signal">New discovery</p>
				<h2
					class="text-2xl font-bold"
					style:color={revealed.color}
				>
					{revealed.name}
				</h2>
				<p class="text-xs text-white/50">{revealed.year} · {revealed.discoverer}</p>
			</div>
			<p class="text-sm text-white/75">{revealed.fact}</p>
			<p class="flex items-center justify-between gap-2 text-sm">
				<span class="flex items-center gap-1 font-semibold text-white">
					+{Math.round(revealed.boost.amount * 100)}%
					<StatIcon
						size={14}
						stat={revealed.boost.stat}
					/>
					{revealed.boost.label}
				</span>
				<Value
					class="font-mono tabular-nums text-cosmos-starlight"
					currency={CurrenciesTypes.STARLIGHT}
					currencyClass="size-3.5"
					postfix="/s"
					prefix="+"
					value={cosmosManager.starlightOf(revealed.id)}
				/>
			</p>
			<SiteLine objectId={revealed.id} />
			<ActionButton
				class="w-full"
				icon={ChevronRight}
				label="Continue"
				onclick={() => scene.continue()}
			/>
		</article>
	</div>
{:else if chartedStar}
	{const kind = $derived(STAR_KINDS[chartedStar.kind])}
	{const supported = $derived(SUPPORTED_BY_HULL.includes(chartedStar.kind))}
	<div class="absolute inset-x-0 bottom-(--cosmos-dock-height) flex justify-center p-3 sm:p-4">
		<article
			class="discovery-card flex w-full max-w-sm flex-col gap-3 rounded-xl bg-cosmos-hud/95 p-5 shadow-2xl ring-1 ring-white/10 [--card-delay:0.3s]"
			onanimationstart={event => cosmosFx.discovery(event.currentTarget, starColor(chartedStar))}
		>
			<div>
				<p class="text-[10px] font-semibold uppercase tracking-widest text-cosmos-signal">Star measured · {galaxyManager.shipCharts} / {CHARTS_NEEDED}</p>
				<h2
					class="text-2xl font-bold"
					style:color={starColor(chartedStar)}
				>
					{chartedStar.name}
				</h2>
				<p class="text-xs text-white/50">{chartedStar.spectral} · {kind.label} · {chartedStar.distance.toFixed(1)} light-years</p>
			</div>
			<p class="text-sm text-white/75">{kind.text}</p>
			<p class={['text-sm font-semibold', supported ? 'text-cosmos-reticle' : 'text-white/50']}>
				{supported ? 'Calm enough for the Orion hull.' : 'Too harsh for this hull.'}
			</p>
			<ActionButton
				class="w-full"
				icon={Rocket}
				label="Back to the shipyard"
				onclick={() => scene.continue()}
			/>
		</article>
	</div>
{/if}

<style>
	.discovery-card {
		animation: card-in 0.7s var(--card-delay, 1.8s) cubic-bezier(0.2, 0.9, 0.3, 1.2) both;
	}

	@keyframes card-in {
		from {
			opacity: 0;
			transform: translateY(24px) scale(0.96);
		}
	}
</style>
