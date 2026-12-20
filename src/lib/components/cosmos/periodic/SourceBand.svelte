<script lang="ts">
	import { MINI_NUCLEONS, nucleonsOf, paintNucleus } from '#components/cosmos/periodic/atoms.js';
	import SourceArt from '#components/cosmos/periodic/SourceArt.svelte';
	import type { TableState } from '#components/cosmos/periodic/tableState.svelte.js';
	import { eta, fullText } from '#components/cosmos/periodic/tableText.js';
	import Currency from '#components/ui/Currency.svelte';
	import { COSMOS_OBJECTS_BY_ID } from '#data/cosmos.js';
	import { CurrenciesTypes } from '#data/currencies.js';
	import { ELEMENTS } from '#data/elements.js';
	import { CHAINS, MAX_UNREAD } from '#data/sites.js';
	import { pixelRatio } from '#helpers/canvas/CanvasLoop.js';
	import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
	import { reveal as revealIn } from '#helpers/reveals.svelte.js';
	import { formatNumber } from '#lib/utils.js';
	import { Lock } from '@lucide/svelte';

	interface Props {
		table: TableState;
	}

	let { table }: Props = $props();

	const shownNucleons = (z: number, progress: number) => Math.floor(progress * Math.min(MINI_NUCLEONS, nucleonsOf(z)));

	/** Takes the nucleon count and not the progress, so the canvas only repaints when the drawing changes. */
	function forgeNucleus(shown: number, color: string) {
		return (canvas: HTMLCanvasElement) => {
			const size = Math.round(canvas.clientWidth * pixelRatio());
			canvas.width = canvas.height = size;
			const ctx = canvas.getContext('2d');
			if (ctx && shown > 0) paintNucleus(ctx, size / 2, size / 2, size * 0.4, shown, color);
		};
	}
</script>

{#snippet progressRing(color: string, progress: number, smoothKey: number)}
	<svg
		class="absolute inset-0 -rotate-90"
		viewBox="0 0 64 64"
	>
		<circle
			cx="32"
			cy="32"
			fill="none"
			r="30"
			stroke="rgb(255 255 255 / 0.08)"
			stroke-width="3"
		/>
		{#key smoothKey}
			<circle
				class="smooth"
				cx="32"
				cy="32"
				fill="none"
				r="30"
				stroke={color}
				stroke-dasharray={2 * Math.PI * 30}
				stroke-dashoffset={2 * Math.PI * 30 * (1 - progress)}
				stroke-linecap="round"
				stroke-width="3"
			/>
		{/key}
	</svg>
{/snippet}

{#snippet caption(tone: string, text: string, title?: string)}
	<span
		class={['block truncate text-[11px] leading-4 lg:text-xs', tone]}
		{title}
	>
		{text}
	</span>
{/snippet}

<div class="shrink-0 px-3 pt-2 pb-1 sm:px-4 lg:col-span-2 lg:row-start-1 lg:px-0 lg:pt-0">
	<div class="mb-1 flex h-8.5 flex-col items-center justify-center gap-1 text-[10px] leading-none lg:mb-0 lg:h-5 lg:flex-row lg:gap-x-4">
		<p class="flex items-baseline gap-2">
			<span class="font-bold tracking-[0.3em] text-white/55 uppercase">Sources</span>
			<span class="text-white/40">where elements are forged</span>
		</p>
		<div
			class="flex items-center gap-1.5"
			title="A source only advances while it holds a forge"
		>
			<span class="font-bold tracking-[0.2em] text-white/55 uppercase">Forges</span>
			<span class="flex gap-1">
				{#each { length: periodicManager.forges } as _, i (i)}
					<span class={['size-2 rounded-full', i < periodicManager.active.length ? 'bg-amber-300' : 'bg-white/20']}></span>
				{/each}
			</span>
			<span class="tabular-nums text-white/55">{periodicManager.active.length}/{periodicManager.forges}</span>
			{#if periodicManager.nextForgeUnlocked}
				<button
					class="flex h-5 items-center gap-1 rounded-full bg-accent-600/80 px-2 font-bold transition-colors enabled:hover:bg-accent-500 disabled:opacity-35"
					data-hint="table-new-forge"
					disabled={table.starlight < periodicManager.forgeCost}
					onclick={() => periodicManager.buyForge()}
					in:revealIn
				>
					New forge
					<Currency
						name={CurrenciesTypes.STARLIGHT}
						size={12}
					/>
					{formatNumber(periodicManager.forgeCost)}
				</button>
			{/if}
		</div>
	</div>
	<!-- The top padding is room for a source's bounce (scale 1.25 of a 64 or 80px disc, plus its outline), the scroller clips both axes. -->
	<div class="overflow-x-auto pt-3 [scrollbar-width:none]">
		<div class="mx-auto flex w-max gap-1 px-2 lg:gap-3">
			{#each table.sites.filter(({ status }) => status.kind !== 'locked') as { id, site, status } (id)}
				{const level = $derived(periodicManager.forge(id).level)}
				<div
					class="flex w-24 shrink-0 flex-col items-center gap-0.5 text-center lg:w-26"
					in:revealIn
				>
					<button
						class={[
							'relative grid size-16 shrink-0 cursor-pointer place-items-center rounded-full lg:size-20',
							table.selection.kind === 'site' && table.selection.id === id && 'outline-2 outline-offset-1 outline-white/80',
						]}
						aria-label={site.name}
						data-forge={id}
						data-hint={status.kind === 'waiting' ? 'table-waiting' : status.kind === 'full' ? 'table-full' : undefined}
						onclick={() => table.showSite(id)}
						title={status.kind === 'locked' ? site.gate : site.name}
					>
						<span
							class={[
								'absolute inset-1.5 rounded-full',
								status.kind === 'forging' && 'breathe',
								status.kind === 'locked' && 'opacity-25 grayscale',
								status.kind === 'idle' && 'opacity-50 grayscale-50',
								status.kind === 'done' && 'opacity-60',
							]}
						>
							<SourceArt
								class="block size-full"
								{id}
							/>
						</span>
						{#if status.kind === 'forging'}
							{const fraction = $derived(status.progress / ELEMENTS[status.z - 1].need)}
							{@render progressRing(site.color, fraction, status.z)}
							{const shown = $derived(shownNucleons(status.z, fraction))}
							<!-- `site` is rebuilt every forge tick, deriving the color alone keeps the attachment from repainting with each one. -->
							{const nucleusColor = $derived(site.color)}
							{#if shown > 0}
								<span class="absolute -right-1 -bottom-1 size-7 rounded-full bg-[#05070f] ring-1 ring-white/15">
									<canvas
										class="inset-0.5 size-6"
										{@attach forgeNucleus(shown, nucleusColor)}
									></canvas>
								</span>
							{/if}
						{:else if status.kind === 'full' || status.kind === 'waiting'}
							<svg
								class="absolute inset-0"
								viewBox="0 0 64 64"
							>
								<circle
									cx="32"
									cy="32"
									fill="none"
									r="30"
									stroke="rgb(252 211 77 / 0.6)"
									stroke-dasharray="4 6"
									stroke-width="2"
								/>
							</svg>
						{:else if status.kind === 'locked'}
							<Lock
								class="relative text-white/60"
								size={16}
							/>
						{/if}
						{#if level > 0}
							<span
								class="absolute top-0 right-0 rounded-full bg-[#05070f] px-1.5 text-[10px] leading-4 font-bold tabular-nums ring-1 ring-white/15"
								style:color={site.color}
							>
								Lv {level}
							</span>
						{/if}
					</button>
					<span
						class="h-4 text-xs leading-4 font-bold whitespace-nowrap lg:text-[13px]"
						style:color={status.kind === 'locked' ? 'rgb(255 255 255 / 0.4)' : site.color}
						style:opacity={status.kind === 'idle' ? 0.6 : undefined}
					>
						{site.short}
					</span>
					<!-- One line at a fixed height so the band is as tall in every state, long texts are cut and complete in the title. -->
					<div class="h-4 w-full">
						{#if status.kind === 'forging'}
							{@render caption('text-white/55 tabular-nums', `${ELEMENTS[status.z - 1].symbol} · ${eta(periodicManager.etaOf(id))}`)}
						{:else if status.kind === 'waiting'}
							{const need = $derived(status.missing.length ? `Needs ${status.missing.map(z => ELEMENTS[z - 1].symbol).join(', ')}` : `Needs ${COSMOS_OBJECTS_BY_ID[status.object ?? '']?.name ?? 'a discovery'}`)}
							{@render caption('text-amber-200/80', need, CHAINS[id].seeds[status.z]?.why ?? need)}
						{:else if status.kind === 'full'}
							{@render caption('text-amber-200/80', `Full · ${status.unread.slice(0, 3).map(z => ELEMENTS[z - 1].symbol).join(' ')}`, fullText(status.unread))}
						{:else if status.kind === 'idle'}
							{const unread = $derived(periodicManager.unreadOf(id))}
							{#if unread.length >= MAX_UNREAD}
								{@render caption('text-amber-200/80', 'Full', fullText(unread))}
							{:else}
								{@render caption('text-white/45', 'Idle')}
							{/if}
						{:else if status.kind === 'done'}
							{@render caption('text-white/40', 'Complete')}
						{:else}
							{@render caption('text-white/40', site.gate, site.gate)}
						{/if}
					</div>
				</div>
			{/each}
		</div>
	</div>
</div>

<style>
	/** Progress lands on the 1 s tick, a 1 s linear glide makes it read as continuous. */
	.smooth {
		transition: stroke-dashoffset 1s linear;
	}

	/** Only the sources forging right now breathe (a handful, transform only). */
	@media (prefers-reduced-motion: no-preference) {
		.breathe {
			animation: breathe 3.2s ease-in-out infinite;
		}
	}

	@keyframes breathe {
		50% {
			transform: scale(1.07);
		}
	}
</style>
