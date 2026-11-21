<script lang="ts">
	import { CURRENCIES } from '#data/currencies.js';
	import { ELEMENTS } from '#data/elements.js';
	import { CHARTS_NAME, CHARTS_NEEDED, PAID_PARTS, type PaidPartId, type PartId } from '#data/starship.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
	import { perfTracker } from '#helpers/perf/perfTracker.js';
	import { formatNumber } from '#lib/utils.js';
	import { X } from '@lucide/svelte';
	import { onMount } from 'svelte';

	interface Hold {
		id: PaidPartId;
		row: HTMLElement;
	}

	interface Line {
		/** Its elements are not all identified yet. */
		dim: boolean;
		elements: readonly number[];
		fraction: number;
		id: PartId;
		name: string;
		ready: boolean;
		status: string;
	}

	interface Props {
		onClose: () => void;
	}

	let { onClose }: Props = $props();

	/** Seconds of holding that pay a whole part from nothing, the same pace as reading an element in the Periodic Table. */
	const HOLD_SECONDS = 4;
	/** A hold pays nothing for this long, so a tap or the start of a scroll on a phone costs nothing. */
	const HOLD_DELAY_MS = 150;
	const LINES = ['pulse', 'rtg', 'hull', 'charts'] as const;

	let frame = 0;
	let hold: Hold | null = null;

	const lines = $derived(
		LINES.map((id): Line => {
			const fraction = galaxyManager.progress[id];
			const ready = fraction === 1;
			if (id === 'charts') {
				return { dim: false, elements: [], fraction, id, name: CHARTS_NAME, ready, status: ready ? 'ready' : `${galaxyManager.charts.length} / ${CHARTS_NEEDED} nearby stars measured` };
			}
			const { elements, name, price } = PAID_PARTS[id];
			const missing = elements.filter(z => !periodicManager.identifiedSet.has(z));
			const paid = formatNumber(galaxyManager.parts[id] ?? 0);
			const status = ready ? 'ready' : missing.length ? `needs ${missing.map(z => ELEMENTS[z - 1].symbol).join(' ')}` : `${paid} / ${formatNumber(price.amount)} ${CURRENCIES[price.currency].name}`;
			return { dim: !ready && missing.length > 0, elements, fraction, id, name, ready, status };
		}),
	);
	const left = $derived(LINES.filter(id => galaxyManager.progress[id] < 1).length);

	onMount(() => release);

	function refuse(row: HTMLElement) {
		row.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 260 });
	}

	/**
	 * Pays a share of the price each frame, counted from `previous`, which starts in the future by `HOLD_DELAY_MS`. The hold ends with the
	 * part, and on a frame that can't pay its whole share, which means the currency ran out.
	 */
	function step(current: Hold, previous: number) {
		frame = requestAnimationFrame(now => {
			frame = 0;
			if (hold !== current) return;
			const start = performance.now();
			const asked = Math.max(0, Math.min(0.1, (now - previous) / 1000)) / HOLD_SECONDS;
			const got = galaxyManager.pourPart(current.id, asked);
			perfTracker.track('ship:pour', start);
			if (galaxyManager.progress[current.id] === 1) release();
			else if (got < asked) {
				release();
				refuse(current.row);
			} else step(current, Math.max(now, previous));
		});
	}

	/** Only a complete or locked line is disabled, so a press here is one that can pay unless the currency is empty. */
	function press(id: PaidPartId, row: HTMLElement) {
		if (!(currenciesManager.getAmount(PAID_PARTS[id].price.currency) > 0)) return refuse(row);
		cancelAnimationFrame(frame);
		hold = { id, row };
		step(hold, performance.now() + HOLD_DELAY_MS);
	}

	/** Holding Space or Enter pays like holding the pointer. */
	function keyPress(event: KeyboardEvent & { currentTarget: HTMLElement }, id: PaidPartId) {
		if (event.key !== ' ' && event.key !== 'Enter') return;
		event.preventDefault();
		if (!event.repeat) press(id, event.currentTarget);
	}

	function release() {
		hold = null;
		cancelAnimationFrame(frame);
		frame = 0;
	}
</script>

{#snippet content(line: Line)}
	<span class="flex items-center gap-2">
		{#each line.elements as z (z)}
			<span class="rounded border border-white/25 px-1 font-mono text-[10px] font-semibold text-white/70">{ELEMENTS[z - 1].symbol}</span>
		{/each}
		<span class="min-w-0 flex-1 truncate text-sm font-semibold text-white">{line.name}</span>
		<span class={['shrink-0 whitespace-nowrap font-mono text-xs tabular-nums', line.ready ? 'text-cosmos-reticle' : 'text-white/60']}>{line.status}</span>
	</span>
	<span
		class="h-0.5 bg-white/10"
		aria-hidden="true"
	>
		<span
			class={['block h-full origin-left', line.ready ? 'bg-cosmos-reticle' : 'bg-cosmos-workshop']}
			style:transform="scaleX({line.fraction})"
		></span>
	</span>
{/snippet}

<!-- Same shell as the object panel, the header stays pinned so the close button stays in reach when the lines scroll on a small phone. -->
<article class="flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain rounded-xl bg-cosmos-hud/95 p-4 shadow-2xl ring-1 ring-white/10">
	<header class="sticky top-0 z-10 -mx-4 -mt-4 flex items-start gap-1 bg-cosmos-hud px-4 pt-4 pb-1">
		<div class="min-w-0 flex-1">
			<h2 class="text-xl font-bold">Orion</h2>
			<p class="text-xs text-white/50">Nuclear pulse drive · reach 12 ly</p>
		</div>
		<button
			class="-mt-1.5 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-white/50 transition-colors hover:bg-white/10 hover:text-white"
			aria-label="Close"
			onclick={onClose}
		>
			<X size={18} />
		</button>
	</header>

	<div class="flex flex-col">
		{#each lines as line (line.id)}
			{@const rowClass = ['relative flex min-h-14 w-full flex-col justify-center gap-2 rounded-lg px-2 py-2 text-left', line.dim && 'opacity-40']}
			{#if line.id === 'charts'}
				<div class={rowClass}>{@render content(line)}</div>
			{:else}
				{@const id = line.id}
				<button
					class={[rowClass, 'touch-pan-y transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white', line.dim || line.ready ? 'cursor-default' : 'enabled:hover:bg-white/5 enabled:active:bg-white/8']}
					disabled={line.dim || line.ready}
					onblur={release}
					onkeydown={event => keyPress(event, id)}
					onkeyup={release}
					onlostpointercapture={release}
					onpointercancel={release}
					onpointerdown={event => {
						if (event.button !== 0) return;
						press(id, event.currentTarget);
						event.currentTarget.setPointerCapture(event.pointerId);
					}}
					onpointerup={release}
					title={line.dim || line.ready ? undefined : 'Hold to build'}
				>
					{@render content(line)}
				</button>
			{/if}
		{/each}
	</div>

	<footer class="flex items-center justify-between gap-3">
		<p class="min-w-0 text-xs text-white/50">Destination: Tau Ceti · 6 h flight</p>
		<span class={['shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ring-1', galaxyManager.shipReady ? 'text-cosmos-reticle ring-cosmos-reticle/40' : 'text-white/60 ring-white/15']}>
			{galaxyManager.shipReady ? 'Ready' : `${left} part${left === 1 ? '' : 's'} left`}
		</span>
	</footer>
</article>
