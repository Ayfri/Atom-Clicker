<script lang="ts">
	import ElementCard from '#components/cosmos/periodic/ElementCard.svelte';
	import FamilyBonuses from '#components/cosmos/periodic/FamilyBonuses.svelte';
	import ReadingReveal from '#components/cosmos/periodic/ReadingReveal.svelte';
	import SourceBand from '#components/cosmos/periodic/SourceBand.svelte';
	import SourceCard from '#components/cosmos/periodic/SourceCard.svelte';
	import { TableAtoms } from '#components/cosmos/periodic/TableAtoms.js';
	import TableHeader from '#components/cosmos/periodic/TableHeader.svelte';
	import GoalLine from '#components/layout/GoalLine.svelte';
	import { TableParticles } from '#components/cosmos/periodic/TableParticles.js';
	import { centerOf, TableState } from '#components/cosmos/periodic/tableState.svelte.js';
	import { ELEMENT_COUNT, ELEMENTS } from '#data/elements.js';
	import { CHAINS, FORGED_BY, SITES } from '#data/sites.js';
	import { particlesEnabled } from '#helpers/canvas/CanvasLoop.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { PanZoom } from '#helpers/PanZoom.svelte.js';
	import { mobile, ui } from '#stores/ui.svelte.js';
	import { tick, untrack } from 'svelte';
	import { fade, fly } from 'svelte/transition';

	interface Props {
		onClose: () => void;
	}

	let { onClose }: Props = $props();

	/**
	 * With square cells the table is W / 2 + 18px tall (18 columns and 17 gaps wide, 9 cell rows, the 12px spacer and 10 gaps high), so the height
	 * allows a width of 2 × (100cqh - 72px - 16px - 18px). 72px stay reserved for the bonus lines under the table even before the first bonus, so
	 * the grid never shrinks when they appear, and 16px leave room for a selected cell's outline.
	 */
	const TABLE_WIDTH = 'min(100cqw - 16px, 200cqh - 212px)';
	const CELL = 44;
	const GAP = 4;
	const GRID = new Map(ELEMENTS.map(({ column, row, z }) => [`${row},${column}`, z]));
	const RAINBOW = 'linear-gradient(90deg, transparent, #ff4d5e, #ffd76b, #2ee6a0, #4d8dff, #b98aff, transparent)';
	const GOAL_STEPS = ['Start a forge on a source', 'Read one with Light', 'Each one boosts the game'];

	/** Built during the component's init, so its opening selection is read untracked inside this component's context. */
	const tableState = new TableState(() => onClose());
	let atoms = $state.raw<TableAtoms | null>(null);
	let scienceOpen = $state(false);

	/** Cells forging and cells shown but idle (ready, reading, queued at a source), the middle segments of the header bar. */
	const tally = $derived.by(() => {
		let forging = 0;
		let shown = 0;
		for (const { kind } of tableState.looks.values())
			if (kind === 'forging') forging++;
			else if (kind !== 'identified') shown++;
		return { forging, shown };
	});

	/** One character per element, `g` for a cell on or next to a known one and `h` for hidden. A string, so the grid only updates when a ghost appears. */
	const fog = $derived.by(() => {
		const marks = Array.from({ length: ELEMENT_COUNT }, () => 'h');
		for (const z of tableState.looks.keys()) {
			const { column, row } = ELEMENTS[z - 1];
			for (let dRow = -1; dRow <= 1; dRow++)
				for (let dColumn = -1; dColumn <= 1; dColumn++) {
					const near = GRID.get(`${row + dRow},${column + dColumn}`);
					if (near) marks[near - 1] = 'g';
				}
		}
		return marks.join('');
	});

	/** Cells of the selected source's chain, outlined on the grid. */
	const chain = $derived(tableState.selection.kind === 'site' ? new Set(CHAINS[tableState.selection.id].steps) : null);
	const chainColor = $derived(tableState.selection.kind === 'site' ? SITES[tableState.selection.id].color : undefined);
	/** 1 while nothing is ready to read, 2 once something is. */
	const goalStep = $derived(periodicManager.ready.length ? 2 : 1);

	$effect(() => atoms?.set(tableState.looks));

	/** The Table covers the screen itself, so `ui.covered` can't tell a modal opened over it: the grid's loop stops while one is open. */
	$effect(() => atoms?.setActive(ui.activeModal === null && !realmManager.introPlaying));

	$effect(() => () => tableState.dispose());

	/** A focus asked while the Table is already open lands here too, one that opened it was already read by `selection`. */
	$effect(() => {
		const focus = realmManager.tableFocus;
		if (focus === null) return;
		tableState.pick(focus);
		realmManager.tableFocus = null;
	});

	$effect(() => {
		if (!particlesEnabled) return;
		const canvas = document.createElement('canvas');
		canvas.style.cssText = 'height: 100%; inset: 0; pointer-events: none; position: fixed; width: 100%; z-index: 60;';
		document.body.appendChild(canvas);
		tableState.particles = new TableParticles(canvas);
		return () => {
			tableState.particles?.destroy();
			tableState.particles = null;
			canvas.remove();
		};
	});

	function mountAtoms(canvas: HTMLCanvasElement) {
		const instance = new TableAtoms(canvas, mobile.current ? 1.25 : 1);
		atoms = instance;
		return () => {
			instance.destroy();
			atoms = null;
		};
	}

	let known = new Set(untrack(() => periodicManager.forged));
	$effect(() => {
		const forged = periodicManager.forged;
		const fresh = [...forged].filter(z => !known.has(z));
		known = new Set(forged);
		for (const z of fresh) {
			const id = FORGED_BY[z];
			const color = SITES[id].color;
			const from = centerOf(`[data-forge="${id}"]`);
			const to = centerOf(`[data-cell="${z}"]`);
			if (from) tableState.particles?.burst(from, [color, '#ffffff'], 12, { speed: 120 });
			if (from && to) tableState.particles?.comet(from, to, color);
			tableState.bounce(id);
			tableState.schedule(() => to && tableState.particles?.burst(to, [color, '#ffffff'], 18), 900);
			tableState.toast(`${SITES[id].glyph} ${ELEMENTS[z - 1].name} is ready to identify`, color);
		}
	});

	let opened = new Set(untrack(() => periodicManager.open));
	$effect(() => {
		const open = periodicManager.open;
		const fresh = [...open].filter(id => !opened.has(id));
		opened = new Set(open);
		for (const id of fresh) {
			tableState.toast(`${SITES[id].glyph} ${SITES[id].name} opened`, SITES[id].color);
			tick().then(() => {
				const source = centerOf(`[data-forge="${id}"]`);
				if (source) tableState.particles?.burst(source, [SITES[id].color, '#ffffff'], 30, { speed: 160 });
			});
		}
	});

	let cardShift = $state(0);

	/** Centers the card on the page height, held under the sources band when it is too tall to sit there. */
	function centerOnPage(wrapper: HTMLElement) {
		const card = wrapper.firstElementChild as HTMLElement;
		const place = () => {
			const room = wrapper.clientHeight - card.offsetHeight;
			cardShift = Math.max(0, Math.min(room, innerHeight / 2 - wrapper.getBoundingClientRect().top - card.offsetHeight / 2));
		};
		const observer = new ResizeObserver(place);
		observer.observe(wrapper);
		observer.observe(card);
		/** The Table slides in from below, a position read mid-slide is off by the slide. */
		const settled = setTimeout(place, 450);
		return () => {
			clearTimeout(settled);
			observer.disconnect();
		};
	}

	/** Pans the table to the selected element, or to where the selected source works. */
	const anchor = $derived.by(() => {
		const { selection } = tableState;
		if (selection.kind === 'element') return selection.z;
		const status = periodicManager.statuses[selection.id];
		return 'z' in status ? status.z : status.kind === 'done' ? (CHAINS[selection.id].steps.at(-1) ?? 1) : 1;
	});
	const spotOf = (z: number) => ({ x: (ELEMENTS[z - 1].column - 0.5) * (CELL + GAP), y: (ELEMENTS[z - 1].row - 0.5) * (CELL + GAP) });
	/** One instance for the whole visit: a new one would snap the view back to the home zoom, even in the middle of a pinch. */
	const panZoom = new PanZoom({
		bounds: { maxX: 18 * (CELL + GAP), maxY: 10 * (CELL + GAP) + 12, minX: 0, minY: 0 },
		home: { ...untrack(() => spotOf(tableState.ready[0] ?? anchor)), zoom: 1.1 },
		maxZoom: 2.5,
		minZoom: 0.4,
	});

	/** Only a new selection moves the view, to its anchor and at the zoom the player chose. */
	let panned = untrack(() => tableState.selection);
	$effect(() => {
		const current = tableState.selection;
		if (current === panned) return;
		panned = current;
		const { x, y } = spotOf(untrack(() => anchor));
		panZoom.panTo(x, y, 150);
	});
</script>

{#snippet table()}
	<div
		class="relative mx-auto grid"
		style:gap="{GAP}px"
		style:grid-template-columns={mobile.current ? `repeat(18, ${CELL}px)` : 'repeat(18, minmax(0, 1fr))'}
		style:width={mobile.current ? undefined : TABLE_WIDTH}
		style:grid-template-rows="repeat(8, auto) 12px auto auto"
	>
		<canvas
			class="-top-4 -left-4 z-0 size-[calc(100%+2rem)]"
			{@attach mountAtoms}
		></canvas>
		{#each ELEMENTS as cell (cell.z)}
			{const look = $derived(tableState.looks.get(cell.z))}
			<!-- Every slot is the same button so the atoms canvas measures it once. -->
			<button
				class={[
					'relative flex aspect-square items-end justify-center rounded-md border pb-[4%] text-[10px] leading-none font-black transition-opacity duration-500 lg:text-[11px]',
					look ? 'cursor-pointer border-transparent hover:bg-white/5'
					: fog[cell.z - 1] === 'g' ? 'border-white/6'
					: 'border-white/4 opacity-0',
					tableState.selected === cell.z ? 'z-1 outline-2 outline-offset-1 outline-white/80'
					: look && chain?.has(cell.z) && 'outline-1 outline-offset-1',
				]}
				style:grid-column={cell.column}
				style:grid-row={cell.row}
				style:outline-color={tableState.selected !== cell.z && look && chain?.has(cell.z) ? chainColor : undefined}
				aria-label={look ? cell.name : undefined}
				data-cell={cell.z}
				disabled={!look}
				onclick={() => tableState.select(cell.z)}
			>
				{#if look}
					<span class="pointer-events-none absolute inset-0 overflow-hidden rounded-[5px]">
						<span
							class="absolute inset-0 opacity-0"
							data-sweep
							style:background-image={RAINBOW}
						></span>
						<span
							class="absolute inset-0 bg-white opacity-0"
							data-wave
						></span>
					</span>
					<span
						class={[
							'relative [text-shadow:0_0_3px_#05070f,0_0_6px_#05070f]',
							look.kind === 'identified' || look.kind === 'ready' ? 'text-white'
							: look.kind === 'reading' ? 'text-white/70'
							: 'text-white/35',
						]}
						in:fade={{ duration: 500 }}
					>
						{cell.symbol}
					</span>
					{#if tableState.pops.has(cell.z)}
						<span class="reward-pop pointer-events-none absolute bottom-full left-1/2 z-10 rounded-md bg-[#05070f]/90 px-1.5 py-0.5 text-[10px] whitespace-nowrap text-amber-200">
							{tableState.pops.get(cell.z)}
						</span>
					{/if}
				{/if}
			</button>
		{/each}

		{#each [[6, '57-71', 57], [7, '89-103', 89]] as const as [row, range, first] (row)}
			<span
				class={[
					'flex items-center justify-center text-[8px] text-white/20',
					{ invisible: !ELEMENTS.slice(first - 1, first + 14).some(other => tableState.looks.has(other.z)) },
				]}
				style:grid-column={3}
				style:grid-row={row}
			>
				{range}
			</span>
		{/each}
	</div>
{/snippet}

{#snippet goal()}
	<ol class="mb-3 grid grid-cols-3 gap-2 text-[10px] leading-tight">
		{#each GOAL_STEPS as label, i (label)}
			{const step = $derived(i + 1)}
			<li class={['flex items-start gap-1', step === goalStep ? 'font-bold text-white' : step < goalStep ? 'text-white/55' : 'text-white/30']}>
				<span class={['grid size-3.5 shrink-0 place-items-center rounded-full text-[9px] font-black', step === goalStep ? 'bg-amber-300 text-[#05070f]' : 'bg-white/10']}>{step}</span>
				{label}
			</li>
		{/each}
	</ol>
{/snippet}

{#snippet card()}
	{#if !tableState.found}
		{@render goal()}
	{/if}
	{#if tableState.selection.kind === 'site'}
		<SourceCard
			id={tableState.selection.id}
			table={tableState}
		/>
	{:else}
		<ElementCard
			bind:scienceOpen
			table={tableState}
		/>
	{/if}
{/snippet}

<div class="table-page absolute inset-0 z-30 flex flex-col overflow-hidden text-white">
	<TableHeader
		{onClose}
		table={tableState}
		{tally}
	/>

	{#if gameManager.settings.gameplay.goalLine}
		<GoalLine placement="table" />
	{/if}

	<!-- Fixed heights so nothing that grows over a run adds a scrollbar. On desktop the sources are a short band over both columns, the table and the card share the area below. -->
	<main class="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-x-5 lg:px-4 lg:pt-2 lg:pb-4">
		<SourceBand table={tableState} />

		<section class="relative min-h-0 flex-1 overflow-hidden lg:col-start-1 lg:row-start-2">
			{#if mobile.current}
				<div
					class="absolute inset-0 touch-none overflow-hidden"
					{@attach panZoom.attach}
				>
					<div
						class={['absolute top-0 left-0 origin-top-left', panZoom.moving && 'will-change-transform']}
						style:transform="translate({panZoom.x}px, {panZoom.y}px) scale({panZoom.zoom})"
					>
						{@render table()}
					</div>
				</div>
			{:else}
				<!-- Size containment scales the table to whichever of width or height runs out first. -->
				<div
					class="h-full pt-2"
					style:container-type="size"
				>
					{@render table()}
					<FamilyBonuses width={TABLE_WIDTH} />
				</div>
			{/if}
		</section>

		<!-- Bottom sheet on phones so it never covers the selected cell. -->
		<!-- On desktop the wrapper is the size container the atom scales with, and the card is centered on the page within it. -->
		<div
			class="shrink-0 lg:col-start-2 lg:row-start-2 lg:flex lg:min-h-0 lg:flex-col lg:[container-type:size]"
			{@attach centerOnPage}
		>
			<aside
				class="max-h-[44dvh] shrink-0 overflow-y-auto rounded-t-2xl border-t border-white/10 bg-linear-to-b from-[#0d1226]/95 to-[#070a16]/95 p-4 shadow-2xl lg:max-h-full lg:rounded-2xl lg:border"
				style:margin-top={mobile.current ? undefined : `${cardShift}px`}
			>
				{@render card()}
			</aside>
		</div>
	</main>

	<ReadingReveal reveal={tableState.reveal} />

	<div class="pointer-events-none fixed bottom-4 left-1/2 z-55 flex -translate-x-1/2 flex-col items-center gap-1.5 max-lg:bottom-[calc(44dvh+var(--mobile-dock-height,0px)+1rem)]">
		{#each tableState.toasts as item (item.id)}
			<p
				class="rounded-full border border-white/10 bg-accent-950/95 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shadow-xl"
				style:color={item.color}
				in:fly={{ duration: 250, y: -12 }}
				out:fly={{ duration: 200, y: -12 }}
			>
				{item.text}
			</p>
		{/each}
	</div>
</div>

<style>
	.table-page {
		background:
			radial-gradient(1px 1px at 12% 18%, #fff9, transparent),
			radial-gradient(1px 1px at 33% 72%, #fff7, transparent),
			radial-gradient(1.5px 1.5px at 58% 26%, #fffa, transparent),
			radial-gradient(1px 1px at 77% 64%, #fff8, transparent),
			radial-gradient(1px 1px at 88% 12%, #fff6, transparent),
			radial-gradient(1.5px 1.5px at 22% 88%, #fff8, transparent),
			radial-gradient(60% 50% at 75% 0%, #2a1d5a55, transparent),
			radial-gradient(50% 40% at 10% 100%, #10305a55, transparent),
			#05070f;
	}

	.reward-pop {
		animation: rise 1.4s ease-out forwards;
	}

	@keyframes rise {
		0% {
			opacity: 0;
			transform: translate(-50%, 8px) scale(0.8);
		}
		15% {
			opacity: 1;
			transform: translate(-50%, 0) scale(1.1);
		}
		80% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			transform: translate(-50%, -18px) scale(1);
		}
	}
</style>
