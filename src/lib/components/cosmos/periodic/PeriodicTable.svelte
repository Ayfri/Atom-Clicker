<script lang="ts">
	import AtomStage from '#components/cosmos/periodic/AtomStage.svelte';
	import { MINI_NUCLEONS, nucleonsOf, paintNucleus } from '#components/cosmos/periodic/atoms.js';
	import SourceArt from '#components/cosmos/periodic/SourceArt.svelte';
	import ReadingReveal from '#components/cosmos/periodic/ReadingReveal.svelte';
	import { TableAtoms } from '#components/cosmos/periodic/TableAtoms.js';
	import TableHeader from '#components/cosmos/periodic/TableHeader.svelte';
	import { TableParticles } from '#components/cosmos/periodic/TableParticles.js';
	import { centerOf, LIGHT_HEX, LIGHTS, TableState } from '#components/cosmos/periodic/tableState.svelte.js';
	import { bonusText, eta, fullText, rateText, speedUp, studyGains } from '#components/cosmos/periodic/tableText.js';
	import TuningStrip from '#components/cosmos/periodic/TuningStrip.svelte';
	import Currency from '#components/ui/Currency.svelte';
	import { COSMOS_OBJECTS_BY_ID } from '#data/cosmos.js';
	import { CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
	import {
		decayCost,
		ELEMENT_COUNT,
		ELEMENT_GENERATOR_PERCENT,
		ELEMENTS,
		elementGenerators,
		elementStat,
		FAMILIES,
		FAMILY_IDS,
		LAMP_PAYBACK_SECONDS,
		lightCost,
		LORE,
		lineX,
		SET_BONUS,
		spectrumGradient,
		STAT_LABELS,
	} from '#data/elements.js';
	import { GENERATORS } from '#data/generators.js';
	import { GENERATOR_ICON_NAMES } from '#data/iconNames.js';
	import { ICONS } from '#data/icons.js';
	import { CHAINS, DECAY_SITES, FORGED_BY, MAX_UNREAD, reactionOf, siteStudyCost, SITES, type SiteId } from '#data/sites.js';
	import { particlesEnabled, pixelRatio } from '#helpers/canvas/CanvasLoop.js';
	import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { periodicManager, type SiteStatus } from '#helpers/managers/PeriodicManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { PanZoom } from '#helpers/PanZoom.svelte.js';
	import { reveal as revealIn } from '#helpers/reveals.svelte.js';
	import type { EffectStat } from '#lib/types/game.js';
	import { formatNumber } from '#lib/utils.js';
	import { mobile, ui } from '#stores/ui.svelte.js';
	import { ChevronDown, ChevronRight, ChevronsUp, Cog, Factory, Lock, MousePointerClick, Shield, Star, Zap } from '@lucide/svelte';
	import { tick, untrack, type Component } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { fade, fly, scale } from 'svelte/transition';

	interface Props {
		onClose: () => void;
	}

	let { onClose }: Props = $props();

	type StatIcon = Component<{ size?: number }> | CurrencyName;
	type ChipKind = 'forged' | 'forging' | 'later' | 'waiting';

	const STAT_ICONS: Partial<Record<EffectStat, StatIcon>> = {
		blue_light_gain: CurrenciesTypes.BLUE_LIGHT,
		click: MousePointerClick,
		electron_gain: CurrenciesTypes.ELECTRONS,
		excited_photon_chance: CurrenciesTypes.EXCITED_PHOTONS,
		generator: Cog,
		global: Factory,
		green_light_gain: CurrenciesTypes.GREEN_LIGHT,
		power_up_multiplier: Zap,
		proton_gain: CurrenciesTypes.PROTONS,
		red_light_gain: CurrenciesTypes.RED_LIGHT,
		stability_capacity: Shield,
		xp_gain: ChevronsUp,
	};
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

	/** Only families with an identified element, so the bonus lines show up one by one, starting with the first bonus. */
	const familyBonuses = $derived(
		FAMILY_IDS.map(family => {
			const members = ELEMENTS.filter(other => other.family === family);
			return { count: members.filter(other => periodicManager.identifiedSet.has(other.z)).length, family, size: members.length };
		}).filter(({ count }) => count > 0),
	);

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

	const element = $derived(ELEMENTS[(tableState.selected ?? 1) - 1]);
	const stageKind = $derived(tableState.selected === null ? null : (tableState.looks.get(tableState.selected)?.kind ?? null));
	const forgingOf = (z: number) => tableState.sites.find(({ status }) => status.kind === 'forging' && status.z === z);
	/** Cells of the selected source's chain, outlined on the grid. */
	const chain = $derived(tableState.selection.kind === 'site' ? new Set(CHAINS[tableState.selection.id].steps) : null);
	const chainColor = $derived(tableState.selection.kind === 'site' ? SITES[tableState.selection.id].color : undefined);
	/** 1 while nothing is ready to read, 2 once something is. */
	const goalStep = $derived(periodicManager.ready.length ? 2 : 1);
	/** Tall desktop screens stack the atom above its name, shorter ones keep it beside it so the card never needs a scrollbar. */
	const tall = new MediaQuery('(min-height: 860px)');
	const stacked = $derived(!mobile.current && tall.current);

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

	/** Whether a forge can go to this source now: a free one, or the only one there is. */
	const canAssign = () => periodicManager.freeForges > 0 || periodicManager.forges === 1;

	/** The Starlight button only exists once something is forged, and for a source that forges or pays Decay events. */
	const canStudy = (id: SiteId, kind: SiteStatus['kind']) => tableState.hasForged && (kind === 'forging' || kind === 'full' || (kind !== 'locked' && DECAY_SITES.includes(id)));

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

	function chipKind(z: number, status: SiteStatus): ChipKind {
		if (periodicManager.forged.has(z)) return 'forged';
		if (!('z' in status) || status.z !== z) return 'later';
		return status.kind === 'forging' ? 'forging' : 'waiting';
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

{#snippet lightPill(name: CurrencyName, amount: number, need: number, small = false)}
	{@const shown = Math.ceil(need - 1e-6)}
	<span
		class={[
			'flex items-center rounded-full font-semibold tabular-nums',
			small ? 'gap-1 px-2 py-0.5 text-xs' : 'gap-1.5 px-2.5 py-1 text-sm',
			amount >= shown ? 'bg-white/10 text-white' : 'bg-red-500/15 text-red-300',
		]}
	>
		<Currency
			{name}
			size={small ? 13 : 16}
		/>
		{formatNumber(shown)}
	</span>
{/snippet}

{#snippet costPills(small: boolean)}
	{@const cost = periodicManager.costOf(element.z).light}
	{@const decayNeed = decayCost(element)}
	{@const left = 1 - (periodicManager.paid[element.z] ?? 0)}
	{#each LIGHTS as [color, name] (color)}
		{#if cost[color] > 0}
			{@render lightPill(name, tableState.lights[color], cost[color] * left, small)}
		{/if}
	{/each}
	{#if decayNeed > 0}
		{@render lightPill(CurrenciesTypes.DECAY_EVENTS, tableState.decayEvents, decayNeed * left, small)}
	{/if}
{/snippet}

{#snippet studyButton(id: SiteId)}
	{@const cost = siteStudyCost(periodicManager.forge(id).level)}
	<button
		class="inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-full bg-accent-600/80 text-center text-xs font-bold whitespace-nowrap transition-colors enabled:hover:bg-accent-500 disabled:opacity-35"
		disabled={tableState.starlight < cost}
		onclick={() => tableState.study(id)}
		title="Study it: {studyGains(id, periodicManager.statuses[id].kind)}"
		in:revealIn
	>
		<Currency
			name={CurrenciesTypes.STARLIGHT}
			size={14}
		/>
		{formatNumber(cost)}
	</button>
{/snippet}

{#snippet studyBlock(id: SiteId, effect: string)}
	<div class="flex w-full flex-col gap-1 text-xs">
		<p class="flex items-baseline justify-between gap-3">
			<span class="font-bold whitespace-nowrap text-white/70">Study · Lv {periodicManager.forge(id).level}</span>
			<span class="text-right text-white/55">{effect}</span>
		</p>
		{@render studyButton(id)}
	</div>
{/snippet}

{#snippet assignControl(id: SiteId)}
	{#if canAssign()}
		<button
			class="inline-flex min-h-8 max-w-full items-center justify-center rounded-full bg-amber-300 px-4 text-center text-xs font-black whitespace-nowrap text-[#05070f] transition-colors hover:bg-amber-200"
			data-hint="table-start"
			onclick={() => tableState.assign(id)}
		>
			{periodicManager.freeForges === 0 ? 'Move the forge here' : 'Start forging'}
		</button>
	{:else}
		<button
			class="inline-flex min-h-8 max-w-full items-center justify-center rounded-full bg-white/8 px-4 text-center text-xs font-bold whitespace-nowrap text-white/40"
			disabled
		>
			All forges are busy
		</button>
		<span class="flex flex-wrap items-center gap-1 text-xs text-white/45">
			Stop one:
			{#each periodicManager.active as busy (busy)}
				<button
					class="rounded-full bg-white/6 px-2 py-0.5 font-semibold transition-colors hover:bg-white/12"
					onclick={() => tableState.showSite(busy)}
					style:color={SITES[busy].color}
				>
					{SITES[busy].short}
				</button>
			{/each}
		</span>
	{/if}
{/snippet}

{#snippet needs(status: Pick<Extract<SiteStatus, { kind: 'waiting' }>, 'missing' | 'object'>)}
	<div class="flex flex-col items-start gap-1.5 text-xs">
		{#each status.missing as z (z)}
			{@const from = SITES[FORGED_BY[z]]}
			<button
				class="inline-flex min-h-8 max-w-full items-center justify-center gap-1.5 rounded-full bg-white/6 px-3 text-center whitespace-nowrap text-amber-200/90 transition-colors hover:bg-white/12"
				onclick={() => tableState.pick(z)}
			>
				<span class="truncate">
					Needs {ELEMENTS[z - 1].name} from
					<span style:color={from.color}>{from.short}</span>
				</span>
				<ChevronRight
					class="shrink-0"
					size={12}
				/>
			</button>
		{/each}
		{#if status.object}
			{@render cosmosButton(`Discover ${COSMOS_OBJECTS_BY_ID[status.object]?.name ?? 'it'}`)}
		{/if}
	</div>
{/snippet}

{#snippet pill(label: string, onclick: () => void, tone: string)}
	<button
		class={['inline-flex min-h-8 max-w-full items-center justify-center gap-1.5 rounded-full bg-white/6 px-3 text-center text-xs whitespace-nowrap transition-colors hover:bg-white/12', tone]}
		{onclick}
	>
		<span class="truncate">{label}</span>
		<ChevronRight
			class="shrink-0"
			size={12}
		/>
	</button>
{/snippet}

{#snippet unreadButtons(unread: number[])}
	<div class="flex flex-col items-start gap-1.5 text-xs">
		{#each unread.slice(0, 3) as z (z)}
			{@render pill(`Read ${ELEMENTS[z - 1].name}`, () => tableState.select(z), 'text-amber-200/90')}
		{/each}
	</div>
{/snippet}

{#snippet cosmosButton(label: string, objectId?: string)}
	{@render pill(label, () => tableState.openCosmos(objectId), 'text-[#cfe8ff]')}
{/snippet}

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

{#snippet statIcon(stat: EffectStat, size: number)}
	{@const Icon = STAT_ICONS[stat]}
	{#if typeof Icon === 'string'}
		<Currency
			name={Icon}
			{size}
		/>
	{:else if Icon}
		<Icon {size} />
	{/if}
{/snippet}

{#snippet caption(tone: string, text: string, title?: string)}
	<span
		class={['block truncate text-[11px] leading-4 lg:text-xs', tone]}
		{title}
	>
		{text}
	</span>
{/snippet}

{#snippet sky()}
	<div
		class="mx-auto flex w-max gap-1 px-2 lg:gap-3"
	>
		{#each tableState.sites.filter(({ status }) => status.kind !== 'locked') as { id, site, status } (id)}
			{@const level = periodicManager.forge(id).level}
			<div
				class="flex w-24 shrink-0 flex-col items-center gap-0.5 text-center lg:w-26"
				in:revealIn
			>
				<button
					class={[
						'relative grid size-16 shrink-0 cursor-pointer place-items-center rounded-full lg:size-20',
						tableState.selection.kind === 'site' && tableState.selection.id === id && 'outline-2 outline-offset-1 outline-white/80',
					]}
					aria-label={site.name}
					data-forge={id}
					data-hint={status.kind === 'waiting' ? 'table-waiting' : status.kind === 'full' ? 'table-full' : undefined}
					onclick={() => tableState.showSite(id)}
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
						{@const fraction = status.progress / ELEMENTS[status.z - 1].need}
						{@render progressRing(site.color, fraction, status.z)}
						{@const shown = shownNucleons(status.z, fraction)}
						<!-- `site` is rebuilt every forge tick, a plain const keeps the attachment from repainting with each one. -->
						{@const nucleusColor = site.color}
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
						{@const need = status.missing.length ? `Needs ${status.missing.map(z => ELEMENTS[z - 1].symbol).join(', ')}` : `Needs ${COSMOS_OBJECTS_BY_ID[status.object ?? '']?.name ?? 'a discovery'}`}
						{@render caption('text-amber-200/80', need, CHAINS[id].seeds[status.z]?.why ?? need)}
					{:else if status.kind === 'full'}
						{@render caption('text-amber-200/80', `Full · ${status.unread.slice(0, 3).map(z => ELEMENTS[z - 1].symbol).join(' ')}`, fullText(status.unread))}
					{:else if status.kind === 'idle'}
						{@const unread = periodicManager.unreadOf(id)}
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
{/snippet}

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
			{@const look = tableState.looks.get(cell.z)}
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
				class:invisible={!ELEMENTS.slice(first - 1, first + 14).some(other => tableState.looks.has(other.z))}
				class="flex items-center justify-center text-[8px] text-white/20"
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
			{@const step = i + 1}
			<li class={['flex items-start gap-1', step === goalStep ? 'font-bold text-white' : step < goalStep ? 'text-white/55' : 'text-white/30']}>
				<span class={['grid size-3.5 shrink-0 place-items-center rounded-full text-[9px] font-black', step === goalStep ? 'bg-amber-300 text-[#05070f]' : 'bg-white/10']}>{step}</span>
				{label}
			</li>
		{/each}
	</ol>
{/snippet}

{#snippet sourceCard(id: SiteId)}
	{@const site = SITES[id]}
	{@const status = periodicManager.statuses[id]}
	{@const level = periodicManager.forge(id).level}
	{@const steps = CHAINS[id].steps}
	<div class="flex items-center gap-3">
		<SourceArt
			class={status.kind === 'locked' ? 'size-20 shrink-0 opacity-40 grayscale' : 'size-20 shrink-0'}
			{id}
		/>
		<div class="min-w-0">
			<h2
				class="text-xl leading-tight font-black"
				style:color={status.kind === 'locked' ? undefined : site.color}
			>
				{site.name}
			</h2>
			<p class="text-xs text-white/45">{steps.filter(z => periodicManager.forged.has(z)).length}/{steps.length} elements forged</p>
		</div>
	</div>
	<p class="mt-3 text-sm leading-snug text-white/70">{site.blurb}</p>
	<div class="mt-3 flex flex-col items-start gap-1.5">
		{#if status.kind === 'forging'}
			<p
				class="text-sm font-bold"
				style:color={site.color}
			>
				{site.glyph} Forging {ELEMENTS[status.z - 1].name} · {Math.floor((status.progress / ELEMENTS[status.z - 1].need) * 100)}% · {eta(periodicManager.etaOf(id))}
			</p>
		{:else if status.kind === 'full'}
			<p class="text-sm text-amber-200/90">{fullText(status.unread)}</p>
			{@render unreadButtons(status.unread)}
		{:else if status.kind === 'waiting'}
			{@render needs(status)}
		{:else if status.kind === 'idle'}
			{@const unread = periodicManager.unreadOf(id)}
			<p class="text-sm text-white/60">Idle, next is {ELEMENTS[status.z - 1].name}</p>
			{#if unread.length >= MAX_UNREAD}
				<p class="text-sm text-amber-200/90">Full: {fullText(unread)}</p>
				{@render unreadButtons(unread)}
			{/if}
			{#if status.missing.length || status.object}
				{@render needs(status)}
			{/if}
		{:else if status.kind === 'done'}
			<p class="text-sm text-white/45">Complete</p>
		{:else}
			<p class="text-sm text-white/60">{site.gate}</p>
			{#if site.object}
				{@render cosmosButton('Open the Cosmos')}
			{/if}
		{/if}
		{#if site.object && cosmosManager.unlocked && cosmosManager.discovered.includes(site.object)}
			{@render cosmosButton('Show in the Cosmos', site.object)}
		{/if}
	</div>
	{#if status.kind === 'idle'}
		<div class="mt-3 flex flex-col items-start gap-1.5">
			{@render assignControl(id)}
		</div>
	{:else if status.kind === 'forging' || status.kind === 'full' || status.kind === 'waiting'}
		<button
			class="mt-3 inline-flex min-h-8 max-w-full items-center justify-center rounded-full bg-white/10 px-4 text-center text-xs font-bold whitespace-nowrap transition-colors hover:bg-white/15 self-start"
			onclick={() => periodicManager.release(id)}
		>
			Stop
		</button>
	{/if}
	<div class="mt-3 flex flex-wrap gap-0.5">
		{#each steps as z (z)}
			{@const kind = chipKind(z, status)}
			{@const member = ELEMENTS[z - 1]}
			<button
				class={[
					'flex h-6 min-w-6 items-center justify-center gap-0.5 rounded px-1 text-[11px] font-black transition-colors',
					kind === 'later' ? 'text-white/20' : 'cursor-pointer hover:bg-white/10',
					kind === 'waiting' && 'text-white/40',
				]}
				style:color={kind === 'forged' ? FAMILIES[member.family].color : kind === 'forging' ? site.color : undefined}
				disabled={kind === 'later'}
				onclick={() => tableState.select(z)}
				title={member.name}
			>
				{member.symbol}
				{#if kind === 'forging' && status.kind === 'forging'}
					<span class="text-[9px] font-semibold tabular-nums opacity-70">{Math.floor((status.progress / member.need) * 100)}%</span>
				{/if}
			</button>
		{/each}
	</div>
	{#if status.kind !== 'locked'}
		<div class="mt-3">
			{#if canStudy(id, status.kind)}
				{@render studyBlock(id, studyGains(id, status.kind))}
			{:else}
				<p class="text-xs text-white/45">Study · Lv {level}</p>
			{/if}
		</div>
	{/if}
{/snippet}

{#snippet card()}
	{#if !tableState.found}
		{@render goal()}
	{/if}
	{#if tableState.selection.kind === 'site'}
		{@render sourceCard(tableState.selection.id)}
	{:else}
		{@render elementCard()}
	{/if}
{/snippet}

{#snippet elementCard()}
	{@const info = FAMILIES[element.family]}
	{@const family = ELEMENTS.filter(other => other.family === element.family)}
	{@const lamp = lightCost(element)}
	{@const decayNeed = decayCost(element)}
	{@const siteId = FORGED_BY[element.z]}
	{@const site = SITES[siteId]}
	{@const lore = LORE[element.symbol]}
	{@const fill = forgingOf(element.z)}
	{@const paid = periodicManager.paid[element.z] ?? 0}
	{@const payable = periodicManager.canPour(element.z)}
	{@const stat = elementStat(element)}
	{#if stageKind}
		<div class={['flex items-center gap-4', stacked && 'flex-col gap-2 text-center']}>
			<div
				class="shrink-0"
				data-hint="table-stage"
			>
				<AtomStage
					class={stacked ? 'size-[clamp(6rem,calc(100cqh-400px),13rem)]' : 'size-28 lg:size-[clamp(6rem,calc(100cqh-320px),8rem)]'}
					color={info.color}
					kind={stageKind}
					onfeed={center => tableState.feed(element, center)}
					onpour={fraction => tableState.pour(element, fraction)}
					onrefuse={() => tableState.toast(decayNeed > 0 ? 'Not enough Decay events yet' : 'Not enough Light to read it yet', '#ff8a8a')}
					{paid}
					{payable}
					progress={fill && fill.status.kind === 'forging' ? fill.status.progress / element.need : 0}
					siteColor={site.color}
					z={element.z}
				/>
			</div>
			<div class="min-w-0">
				<p
					class="text-xs font-semibold"
					style:color={info.color}
				>
					{element.z} · {info.name}
				</p>
				<h2 class="text-2xl leading-tight font-black">
					{element.name}
					<span class="text-white/30">{element.symbol}</span>
				</h2>
				<p
					class={[
						'mt-1 text-sm font-bold',
						stageKind === 'ready' && (payable ? 'text-white' : 'text-red-300'),
						stageKind === 'reading' && 'text-white/70',
						stageKind === 'waiting' && 'text-amber-200/80',
					]}
					style:color={stageKind === 'identified' ? info.color : stageKind === 'forging' ? site.color : undefined}
				>
					{#if stageKind === 'identified'}
						<span class="inline-flex items-center gap-1.5">{@render statIcon(stat, 16)} {bonusText(element)}</span>
					{:else if stageKind === 'reading'}
						Reading its light…
					{:else if stageKind === 'ready'}
						{payable ? 'Hold the atom to read its light' : decayNeed > 0 ? 'Not enough Decay events yet' : 'Not enough Light yet'}
						{#if paid > 0}
							<span class="font-normal text-white/50">· {Math.floor(paid * 100)}% read</span>
						{/if}
					{:else if stageKind === 'forging'}
						{site.glyph} Forged by {site.short} · {Math.floor((fill && fill.status.kind === 'forging' ? fill.status.progress / element.need : 0) * 100)}% ·
						{eta(periodicManager.etaOf(siteId))}
					{:else}
						{@const sourceKind = periodicManager.statuses[siteId].kind}
						{sourceKind === 'idle' ? 'Its source is idle' : sourceKind === 'full' ? 'Its source is full' : "Can't start yet"}
					{/if}
				</p>
			</div>
		</div>

		{#if stageKind === 'ready'}
			<div class={['mt-3 flex flex-wrap gap-1.5 text-xs', stacked && 'justify-center']}>
				{@render costPills(false)}
			</div>
			{#if periodicManager.tuned && element.lines.length}
				<div class={['mt-3 flex', stacked && 'justify-center']}>
					<TuningStrip {element} />
				</div>
			{/if}
		{:else if stageKind === 'forging'}
			<div class={['mt-3 flex flex-col gap-2', stacked ? 'items-center' : 'items-start']}>
				{#if tableState.hasForged}
					{@render studyBlock(siteId, `Speed up ${speedUp(siteId)}`)}
				{/if}
				<div class="flex flex-wrap items-center gap-1.5 text-xs text-white/45">
					Reading costs
					{@render costPills(true)}
				</div>
			</div>
		{:else if stageKind === 'waiting'}
			{@const status = periodicManager.statuses[siteId]}
			{#if status.kind === 'full'}
				<div class={['mt-3 flex flex-col gap-1.5', stacked ? 'items-center' : 'items-start']}>
					<p class="text-xs text-amber-200/90">{fullText(status.unread)}</p>
					{@render unreadButtons(status.unread)}
				</div>
			{:else if status.kind === 'waiting' || status.kind === 'idle'}
				<div class={['mt-3 flex flex-col gap-1.5', stacked ? 'items-center' : 'items-start']}>
					{#if status.kind === 'idle'}
						{@render assignControl(siteId)}
					{/if}
					{#if status.missing.length || status.object}
						{@render needs(status)}
					{/if}
				</div>
			{/if}
		{/if}

		<div class={['mt-3 flex flex-col gap-1 text-xs', stacked ? 'items-center' : 'items-start']}>
			{#if stageKind !== 'identified'}
				<span
					class="flex items-center gap-1"
					style:color={info.color}
				>
					{@render statIcon(stat, 13)}
					{bonusText(element)}
				</span>
			{:else if element.lines.length}
				<span class="flex items-center gap-2 text-white/60">
					Glows
					{#each LIGHTS as [color] (color)}
						{#if lamp[color] > 0}
							<span class="flex items-center gap-1">
								<span
									class="size-1.5 rounded-full"
									style:background={LIGHT_HEX[color]}
								></span>
								+{rateText((lamp[color] / LAMP_PAYBACK_SECONDS) * gameManager.lightGain[color])}/s
							</span>
						{/if}
					{/each}
				</span>
			{/if}
			{#each elementGenerators(element.z) as type (type)}
				{@const Icon = ICONS[GENERATOR_ICON_NAMES[type]]}
				<span class={['flex items-center gap-1', stageKind === 'identified' ? 'text-white/80' : 'text-white/40']}>
					<Icon
						color="currentColor"
						size={13}
					/>
					+{ELEMENT_GENERATOR_PERCENT}% {GENERATORS[type].name} output
				</span>
			{/each}
			<span
				class={['flex max-w-60 flex-wrap gap-1', stacked && 'justify-center']}
				data-hint="table-family"
				title="{info.name}, a full family ×{SET_BONUS}"
			>
				{#each family as member (member.z)}
					<span
						class="size-1.5 rounded-full"
						style:background={periodicManager.identifiedSet.has(member.z) ? info.color : 'rgb(255 255 255 / 0.12)'}
						title={member.name}
					></span>
				{/each}
			</span>
		</div>

		<p class={['mt-3 text-sm leading-snug text-white/70', stacked && 'text-center']}>{lore.fact}</p>
		<div class="mt-3 flex items-center justify-between gap-2">
			<button
				class="rounded-full bg-white/6 px-2 py-0.5 text-xs transition-colors hover:bg-white/12"
				onclick={() => {
					tableState.showSite(siteId);
					tableState.locate(siteId);
				}}
				style:color={site.color}
				title="Open its source"
			>
				{site.glyph} from {site.name}
			</button>
			{#if tableState.found}
				<button
					class="flex items-center gap-1 text-[11px] font-semibold tracking-wider text-white/40 uppercase hover:text-white/70"
					onclick={() => (scienceOpen = !scienceOpen)}
					in:revealIn
				>
					<ChevronDown
						class={['transition-transform', scienceOpen && 'rotate-180']}
						size={12}
					/>
					Science
				</button>
			{/if}
		</div>
		{#if tableState.found && scienceOpen}
			<div class="mt-2 space-y-3 text-left text-xs">
				{#if !element.lines.length}
					<p class="rounded bg-[#0b0f1c] px-2 py-1.5 text-white/50">No lab has ever seen its light: it was identified by how it decays, so it costs Decay events.</p>
				{:else}
					<div>
						<div class="relative h-6 overflow-hidden rounded bg-[#0b0f1c]">
							<span
								class={['absolute inset-0', stageKind !== 'identified' && 'opacity-30']}
								style:background-image={spectrumGradient(element.lines)}
							></span>
						</div>
						<div class="relative h-3.5 text-[9px] text-white/35">
							{#each [400, 500, 600, 700] as nm (nm)}
								<span
									class="absolute -translate-x-1/2"
									style:left="{lineX(nm)}%"
								>
									{nm} nm
								</span>
							{/each}
						</div>
					</div>
				{/if}
				<p class="flex flex-wrap gap-x-3 text-[10px]">
					{#each element.origin as [id, share] (id)}
						<span style:color={SITES[id].color}>{SITES[id].glyph} {share < 0.01 ? '<1' : Math.round(share * 100)}% {SITES[id].name}</span>
					{/each}
				</p>
				<p class="font-mono text-white/70">{reactionOf(element)}</p>
				<p class="text-white/45">{lore.discovery}</p>
			</div>
		{/if}
	{/if}
{/snippet}

<div class="table-page absolute inset-0 z-30 flex flex-col overflow-hidden text-white">
	<TableHeader
		{onClose}
		table={tableState}
		{tally}
	/>

	<!-- Fixed heights so nothing that grows over a run adds a scrollbar. On desktop the sources are a short band over both columns, the table and the card share the area below. -->
	<main class="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-x-5 lg:px-4 lg:pt-2 lg:pb-4">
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
							disabled={tableState.starlight < periodicManager.forgeCost}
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
				{@render sky()}
			</div>
		</div>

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
					<div
						class="mx-auto mt-4 flex flex-wrap justify-center gap-x-6 gap-y-2"
						style:width={TABLE_WIDTH}
					>
						{#each familyBonuses as { count, family, size } (family)}
							{@const info = FAMILIES[family]}
							<div
								class="flex flex-col gap-1 text-xs"
								title="{info.name}: {count}/{size} identified, a full family ×{SET_BONUS}"
								in:scale={{ start: 0.85 }}
							>
								<span class="flex items-center gap-1.5">
									<span style:color={info.color}>{@render statIcon(info.stat, 14)}</span>
									<span class="font-bold tabular-nums">+{count * info.step}%</span>
									<span class="text-white/45">{family === 'lanthanide' ? 'Light gain' : STAT_LABELS[info.stat]}</span>
									{#if count === size}
										<Star
											class="fill-amber-300 text-amber-300"
											size={12}
										/>
									{/if}
								</span>
								<span class="h-0.5 overflow-hidden rounded-full bg-white/8">
									<span
										class="block h-full origin-left transition-transform duration-500"
										style:background={info.color}
										style:transform="scaleX({count / size})"
									></span>
								</span>
							</div>
						{/each}
					</div>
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
