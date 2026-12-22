<script lang="ts">
	import { CURRENCIES } from '#data/currencies.js';
	import { ELEMENTS, FAMILIES } from '#data/elements.js';
	import { FeatureTypes } from '#data/features.js';
	import { STARS_BY_ID } from '#data/stars.js';
	import {
		CHARTS_NAME,
		CHARTS_NEEDED,
		CHARTS_PART,
		flightLabel,
		flightLeft,
		PAID_PARTS,
		type PaidPartId,
		PART_IDS,
		type PartId,
	} from '#data/starship.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { clamp } from '#helpers/math.js';
	import { perfTracker } from '#helpers/perf/perfTracker.js';
	import { formatDuration, formatNumber } from '#lib/utils.js';
	import AutopilotPlan from '#components/cosmos/galaxy/AutopilotPlan.svelte';
	import AutopilotToggles from '#components/cosmos/galaxy/AutopilotToggles.svelte';
	import DriveList from '#components/cosmos/galaxy/DriveList.svelte';
	import { flightBar } from '#components/cosmos/galaxy/flightBar.js';
	import ShieldList from '#components/cosmos/galaxy/ShieldList.svelte';
	import Value from '#components/ui/Value.svelte';
	import { Antenna, Atom, BatteryCharging, BedDouble, Check, Clock, Cpu, Crosshair, Disc, Flame, Hammer, HeartPulse, Lock, Map as MapIcon, Network, Radiation, Shield, ShieldHalf, Telescope, Thermometer, X, Zap } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { prefersReducedMotion } from 'svelte/motion';

	interface Line {
		elements: readonly number[];
		fraction: number;
		id: PartId;
		missing: readonly number[];
		name: string;
		/** The player holds less than what is left to pay. */
		short: boolean;
		/** `locked` waits for elements or the telescope, `open` takes a payment (or the measured stars for the charts), `built` is finished. */
		state: 'built' | 'locked' | 'open';
		status: string;
	}

	interface Props {
		onChart: () => void;
		onClose: () => void;
	}

	/** A press in progress: `paid` is the share of the price it already paid, `previous` the time the next share is counted from. */
	interface Press {
		id: PaidPartId;
		paid: number;
		previous: number;
		row: HTMLElement;
	}

	let { onChart, onClose }: Props = $props();

	/** Share of the price a short press (a click or a tap) builds. */
	const CHUNK = 0.1;
	/** Seconds a short press takes to fill its chunk, paid by the frame loop so the gauge slides without a CSS transition. */
	const CHUNK_SECONDS = 0.2;
	/** Seconds of holding that pay a whole part, the same pace as reading an element in the Periodic Table. */
	const HOLD_SECONDS = 4;
	/** A hold pays nothing for this long, so the start of a scroll on a phone costs nothing: the browser cancels the pointer first. */
	const HOLD_DELAY_MS = 150;
	const NOTICE_MS = 1800;
	const ICONS: Record<PartId, typeof Check> = {
		antenna: Antenna,
		battery: BatteryCharging,
		cabin: BedDouble,
		charts: MapIcon,
		clock: Clock,
		computer: Cpu,
		life: HeartPulse,
		plate: Disc,
		pulse: Zap,
		radiators: Thermometer,
		rods: Atom,
		rtg: Radiation,
		shadow: ShieldHalf,
		shield: Shield,
		telescope: Telescope,
		thrusters: Flame,
		truss: Network,
	};

	/** Shares still to pay of the short presses, per part. */
	const chunks = new Map<PaidPartId, { left: number; row: HTMLElement }>();
	let frame = 0;
	let hold: Press | null = null;
	let last = 0;
	let list: HTMLElement;
	let noticeTimer = 0;

	/** The part a hold or a short press is paying right now, for the pressed row and its glowing gauge edge. */
	let building = $state<PaidPartId | null>(null);
	/** Why a part took no more payment, shown in its row for a moment. */
	let notice = $state.raw<{ id: PaidPartId; text: string } | null>(null);
	/** The part that just reached 100 %: its built row plays the completion pop once. */
	let popped = $state<PartId | null>(null);

	/** Over a star system the scene is not the Solar System's, which is where the stars are measured from. */
	const abroad = $derived(galaxyManager.visiting !== null);
	const lines = $derived(
		PART_IDS.map((id): Line => {
			const fraction = galaxyManager.progress[id];
			const built = fraction === 1;
			if (id === 'charts') {
				const state = built ? 'built' : galaxyManager.progress[CHARTS_PART] < 1 ? 'locked' : 'open';
				const status =
					state === 'locked' ? `needs the ${PAID_PARTS[CHARTS_PART].name}`
					: abroad ? 'Measured from the Solar System'
					: `${galaxyManager.shipCharts} / ${CHARTS_NEEDED} nearby stars measured`;
				return { elements: [], fraction, id, missing: [], name: CHARTS_NAME, short: false, state, status };
			}
			const { elements, name, price } = PAID_PARTS[id];
			const missing = elements.filter(z => !periodicManager.identifiedSet.has(z));
			if (built) return { elements, fraction, id, missing, name, short: false, state: 'built', status: '' };
			if (missing.length) return { elements, fraction, id, missing, name, short: false, state: 'locked', status: 'needs' };
			const short = currenciesManager.getAmount(price.currency) < price.amount - (galaxyManager.parts[id] ?? 0);
			return { elements, fraction, id, missing, name, short, state: 'open', status: '' };
		}),
	);
	const builtCount = $derived(lines.filter(line => line.state === 'built').length);
	const firstOpen = $derived(lines.find(line => line.state === 'open')?.id);
	const overall = $derived(PART_IDS.reduce((sum, id) => sum + galaxyManager.progress[id], 0) / PART_IDS.length);
	/** The hint only shows until the first payment, any part with a paid amount means the player found the gesture. */
	const showHint = $derived(Object.keys(galaxyManager.parts).length === 0);
	const flight = $derived(galaxyManager.flight);
	/** The 1 s game tick, the same clock as the flight screen, so every countdown agrees and no frame loop runs for it. */
	const now = $derived(gameManager.tickTime);
	/** Named while they fit on a line, dozens of stars are in reach later. */
	const destinations = $derived(
		galaxyManager.reachable.length > 2 ? `${galaxyManager.reachable.length} stars in reach` : `Destination: ${galaxyManager.reachable.map(id => STARS_BY_ID[id].name).join(' or ')}`,
	);
	const shortest = $derived(flightLabel(Math.min(...galaxyManager.reachable.map(id => galaxyManager.flightTime(id)))));

	onMount(() => {
		/** The list is the offset parent of its rows, so a row's `offsetTop` is its place in the scrolled content. */
		list.scrollTop = list.querySelector<HTMLElement>('[data-first-open]')?.offsetTop ?? 0;
		return () => {
			hold = null;
			chunks.clear();
			cancelAnimationFrame(frame);
			clearTimeout(noticeTimer);
		};
	});

	/** Rounded, since a click's 10 % lands a hair under after float sums, and held under 100 because only an unfinished part shows a percentage. */
	const percent = (fraction: number) => Math.min(99, Math.round(fraction * 100));

	const pop: Attachment<HTMLElement> = node => {
		if (!prefersReducedMotion.current) node.animate([{ opacity: 0, transform: 'scale(0.3)' }, { offset: 0.6, opacity: 1, transform: 'scale(1.4)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 450, easing: 'ease-out' });
	};

	/** A light flash over the row, which is transparent without it. */
	const flash: Attachment<HTMLElement> = node => {
		if (!prefersReducedMotion.current) node.animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: 650, easing: 'ease-out' });
	};

	/** A part that takes no more payment says why in its row, and the row shakes. */
	function broke(id: PaidPartId, row: HTMLElement) {
		notice = { id, text: `Not enough ${CURRENCIES[PAID_PARTS[id].price.currency].name}` };
		clearTimeout(noticeTimer);
		noticeTimer = window.setTimeout(() => (notice = null), NOTICE_MS);
		if (!prefersReducedMotion.current) row.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 260 });
	}

	/** Whether a payment ends there: the part is complete, or it paid less than asked, which means the currency ran out. */
	function ends(id: PaidPartId, row: HTMLElement, got: number, asked: number) {
		if (galaxyManager.progress[id] === 1) {
			popped = id;
			return true;
		}
		if (got < asked) {
			broke(id, row);
			return true;
		}
		return false;
	}

	/** One frame loop pays the hold (its `previous` starts `HOLD_DELAY_MS` ahead) and the click chunks, and only runs while one is left. */
	function run(now: number) {
		frame = 0;
		const start = performance.now();
		const seconds = clamp((now - last) / 1000, 0, 0.1);
		last = now;
		if (hold) {
			const asked = clamp((now - hold.previous) / 1000, 0, 0.1) / HOLD_SECONDS;
			const got = galaxyManager.pourPart(hold.id, asked);
			hold.paid += got;
			hold.previous = Math.max(now, hold.previous);
			if (ends(hold.id, hold.row, got, asked)) hold = null;
		}
		for (const [id, chunk] of chunks) {
			const asked = Math.min(chunk.left, (seconds / CHUNK_SECONDS) * CHUNK);
			const got = galaxyManager.pourPart(id, asked);
			chunk.left -= got;
			if (ends(id, chunk.row, got, asked) || chunk.left <= 0) chunks.delete(id);
		}
		perfTracker.track('ship:pour', start);
		building = hold && now >= hold.previous ? hold.id : (chunks.keys().next().value ?? null);
		if (hold || chunks.size) frame = requestAnimationFrame(run);
	}

	function ensureLoop() {
		if (frame) return;
		last = performance.now();
		frame = requestAnimationFrame(run);
	}

	/** Only the row of a part that takes payments calls this, so a press here can pay unless the currency is empty. */
	function press(id: PaidPartId, row: HTMLElement) {
		if (!(currenciesManager.getAmount(PAID_PARTS[id].price.currency) > 0)) return broke(id, row);
		hold = { id, paid: 0, previous: performance.now() + HOLD_DELAY_MS, row };
		ensureLoop();
	}

	/** Holding Space or Enter pays like holding the pointer. */
	function keyPress(event: KeyboardEvent & { currentTarget: HTMLElement }, id: PaidPartId) {
		if (event.key !== ' ' && event.key !== 'Enter') return;
		event.preventDefault();
		if (!event.repeat) press(id, event.currentTarget);
	}

	/**
	 * A press that paid less than a chunk tops up to one, so a click always builds.
	 * A row ends only its own press: a new pointerdown blurs the previous row.
	 */
	function release(id: PaidPartId) {
		if (hold?.id !== id) return;
		const { paid, row } = hold;
		hold = null;
		if (paid >= CHUNK || galaxyManager.progress[id] === 1) return;
		chunks.set(id, { left: (chunks.get(id)?.left ?? 0) + CHUNK - paid, row });
		ensureLoop();
	}

	/** A press the browser took over (a scroll) or that lost its target pays nothing more, and no chunk. */
	function cancel(id: PaidPartId) {
		if (hold?.id === id) hold = null;
	}
</script>

{#snippet mapLink(label: string)}
	<button
		class="flex min-h-8 items-center gap-1.5 text-left text-xs text-cosmos-reticle hover:underline"
		onclick={() => realmManager.openMap()}
		type="button"
	>
		<MapIcon
			class="shrink-0"
			aria-hidden="true"
			size={12}
		/>
		{label}
	</button>
{/snippet}

{#snippet gauge(fraction: number, glow: boolean, cyan = false)}
	<span
		class={['absolute inset-0 -z-10 origin-left', glow ? 'bg-cosmos-workshop/30 shadow-[0_0_14px_3px_var(--color-cosmos-workshop)]' : cyan ? 'bg-cosmos-reticle/15' : 'bg-cosmos-workshop/20']}
		style:transform="scaleX({fraction})"
		aria-hidden="true"
	></span>
{/snippet}

<!-- An element wears its family's color, as in the Periodic Table, so a symbol reads as an element and not as a word. -->
{#snippet chips(zs: readonly number[])}
	{#each zs as z (z)}
		{const element = $derived(ELEMENTS[z - 1])}
		<span
			class="shrink-0 rounded border border-current/40 px-1 font-mono text-[11px] font-bold"
			style:color={FAMILIES[element.family].color}
			title={element.name}
		>
			{element.symbol}
		</span>
	{/each}
{/snippet}

<!-- Same shell as the object panel. Only the list scrolls, so the header with the close button and the destination stay in reach on a small phone. -->
<article class="flex min-h-0 flex-col gap-2 overflow-hidden rounded-xl bg-cosmos-hud/95 p-4 shadow-2xl ring-1 ring-white/10">
	<header class="flex shrink-0 items-start gap-2">
		<div class="min-w-0 flex-1">
			<h2 class="text-xl font-bold">{galaxyManager.drive.name}</h2>
			<p class="text-xs text-white/50">{galaxyManager.drive.title} · reach {galaxyManager.drive.reach} ly</p>
		</div>
		<button
			class="-mt-1.5 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-white/50 transition-colors hover:bg-white/10 hover:text-white"
			aria-label="Close"
			onclick={onClose}
		>
			<X size={18} />
		</button>
	</header>

	<div class="flex shrink-0 items-center gap-3">
		{#if gameManager.features[FeatureTypes.SYSTEM_AUTOPILOT]}
			<!-- The ship has long been finished by then, its full bar gives way. -->
			<div class="flex-1"><AutopilotToggles /></div>
		{:else}
			<span
				class="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-white/10"
				aria-hidden="true"
			>
				<span
					class={['block h-full origin-left', galaxyManager.shipReady ? 'bg-cosmos-reticle' : 'bg-cosmos-workshop']}
					style:transform="scaleX({overall})"
				></span>
			</span>
		{/if}
		<span class={['shrink-0 text-xs font-semibold tabular-nums', galaxyManager.shipReady ? 'text-cosmos-reticle' : 'text-white/60']}>
			{galaxyManager.shipReady ? 'Ready' : `${builtCount} / ${PART_IDS.length} parts`}
		</span>
	</div>

	<div
		bind:this={list}
		class="custom-scrollbar relative flex min-h-0 flex-col gap-1 overflow-x-hidden overflow-y-auto overscroll-contain pr-1"
	>
		{#if galaxyManager.shipReady}
			<!-- In the scrolled part: above it, a small phone has no room left for the drives. -->
			<AutopilotPlan />
			<DriveList />
			<ShieldList />
		{/if}
		{#each lines as line (line.id)}
			{const Icon = $derived(ICONS[line.id])}
			{#if line.state === 'built'}
				<div class="relative flex min-h-9 shrink-0 items-center gap-2 overflow-hidden rounded-lg px-3">
					{#if popped === line.id}
						<span
							class="pointer-events-none absolute inset-0 bg-cosmos-reticle/25 opacity-0"
							{@attach flash}
							aria-hidden="true"
						></span>
					{/if}
					<Icon
						class="shrink-0 text-white/40"
						aria-hidden="true"
						size={14}
					/>
					<span class="min-w-0 flex-1 truncate text-sm text-white/60">{line.name}</span>
					<span
						class="inline-flex shrink-0 text-cosmos-reticle"
						{@attach popped === line.id ? pop : undefined}
					>
						<Check
							aria-hidden="true"
							size={16}
						/>
					</span>
					<span class="sr-only">ready</span>
				</div>
			{:else if line.state === 'locked'}
				<div class="flex min-h-9 shrink-0 items-center gap-2 px-3">
					<Lock
						class="shrink-0 text-white/30"
						aria-hidden="true"
						size={14}
					/>
					<span class="min-w-0 flex-1 truncate text-sm text-white/40">{line.name}</span>
					<span class="shrink-0 whitespace-nowrap font-mono text-xs text-white/70">{line.status}</span>
					{@render chips(line.missing)}
				</div>
			{:else if line.id === 'charts'}
				<button
					class="relative isolate flex min-h-14 w-full shrink-0 cursor-pointer touch-pan-y items-center gap-3 overflow-hidden rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-left select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white enabled:hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60 motion-safe:enabled:active:scale-[0.98]"
					data-first-open={firstOpen === 'charts' ? '' : undefined}
					data-hint="ship-charts"
					disabled={abroad}
					onclick={onChart}
					title={abroad ? undefined : 'Measure the next nearby star'}
					type="button"
				>
					{@render gauge(line.fraction, false, true)}
					<Icon
						class="shrink-0 text-cosmos-reticle"
						aria-hidden="true"
						size={18}
					/>
					<span class="flex min-w-0 flex-1 flex-col gap-0.5">
						<span class="flex items-center justify-between gap-2">
							<span class="min-w-0 truncate text-sm font-semibold text-white">{line.name}</span>
							<span class="shrink-0 text-xs tabular-nums text-white/70">{percent(line.fraction)}%</span>
						</span>
						<span class="truncate font-mono text-[11px] text-white/60">{line.status}</span>
					</span>
					<span class="flex w-11 shrink-0 flex-col items-center gap-0.5 text-cosmos-reticle">
						<Crosshair
							aria-hidden="true"
							size={18}
						/>
						<span class="text-[10px] font-semibold tracking-wide uppercase">Measure</span>
					</span>
				</button>
			{:else}
				{const id = $derived(line.id)}
				{const price = $derived(PAID_PARTS[id].price)}
				<button
					class="group relative isolate flex min-h-14 w-full shrink-0 cursor-pointer touch-pan-y items-center gap-3 overflow-hidden rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-left select-none hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-safe:active:scale-[0.98] motion-safe:data-building:scale-[0.98]"
					data-building={building === id ? '' : undefined}
					data-first-open={id === firstOpen ? '' : undefined}
					onblur={() => cancel(id)}
					onkeydown={event => keyPress(event, id)}
					onkeyup={event => (event.key === ' ' || event.key === 'Enter') && release(id)}
					onlostpointercapture={() => cancel(id)}
					onpointercancel={() => cancel(id)}
					onpointerdown={event => {
						if (event.button !== 0) return;
						press(id, event.currentTarget);
						event.currentTarget.setPointerCapture(event.pointerId);
					}}
					onpointerup={() => release(id)}
					title="Hold to build"
				>
					{@render gauge(line.fraction, building === id)}
					<Icon
						class="shrink-0 text-cosmos-workshop"
						aria-hidden="true"
						size={18}
					/>
					<span class="flex min-w-0 flex-1 flex-col gap-0.5">
						<span class="flex items-center gap-2">
							{@render chips(line.elements)}
							<span class="min-w-0 flex-1 truncate text-sm font-semibold text-white">{line.name}</span>
							<span class="shrink-0 text-xs tabular-nums text-white/70">{percent(line.fraction)}%</span>
						</span>
						<span class="flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
							{#if notice?.id === id}
								<span class="min-w-0 truncate text-red-300">{notice.text}</span>
							{:else}
								<Value
									class="min-w-0 overflow-hidden whitespace-nowrap text-white/60"
									currency={price.currency}
									currencyClass="size-3"
									prefix="{formatNumber(galaxyManager.parts[id] ?? 0)} / "
									value={price.amount}
								/>
							{/if}
							<Value
								class="shrink-0 {line.short ? 'text-amber-300' : 'text-white/50'}"
								currency={price.currency}
								currencyClass="size-3"
								prefix="have "
							/>
						</span>
					</span>
					<span class="flex w-11 shrink-0 flex-col items-center gap-0.5 text-cosmos-workshop">
						<Hammer
							aria-hidden="true"
							size={18}
						/>
						<span class="text-[10px] font-semibold tracking-wide uppercase">Build</span>
					</span>
				</button>
			{/if}
		{/each}
	</div>

	<!-- The hint sits under the list: it goes away on the first payment, and above the list its absence would move the row being pressed. -->
	<footer class="flex shrink-0 flex-col gap-0.5">
		{#if showHint}
			<p class="text-xs text-white/70">Click or hold a part to build it</p>
		{/if}
		{#if !galaxyManager.shipReady}
			<p class="text-xs text-white/50">First flight: {flightLabel(galaxyManager.flightTimeFrom('sol', 'tau_ceti'))}, up to {galaxyManager.drive.reach} light-years</p>
		{:else if flight}
			<p class="text-xs text-cosmos-workshop">In flight to {STARS_BY_ID[flight.to].name}, {formatDuration(flightLeft(flight, now))} left</p>
			<span
				class="mt-1 block h-0.5 bg-white/10"
				aria-hidden="true"
			>
				<span
					class="block h-full origin-left bg-cosmos-workshop"
					{@attach flightBar(flight)}
				></span>
			</span>
		{:else if galaxyManager.home}
			{@render mapLink(`${destinations} · from ${shortest}`)}
		{:else}
			<p class="text-xs text-white/50">The ship is at {STARS_BY_ID[galaxyManager.location].name}.</p>
			{@render mapLink('Open the star map')}
		{/if}
	</footer>
</article>
