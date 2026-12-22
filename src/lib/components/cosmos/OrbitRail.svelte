<script
	lang="ts"
	module
>
	export interface RailStop {
		/** A deep-sky object: it orbits nothing here, so the line stops before it. */
		apart?: boolean;
		/** A shorter name where the stops are narrow. */
		brief?: string;
		disabled?: boolean;
		/** Marks the colony. */
		flag?: boolean;
		hint?: string;
		id: number | string;
		label: string;
		/** A moon or an asteroid: a smaller stop right after the body it belongs to, named only when picked or hovered. */
		minor?: boolean;
		sub: string;
		/** `affordable` puts a plus on the body: its study can be bought. */
		tone?: 'affordable' | 'signal';
	}

	/** Where the ship is, or the trip it is on. */
	export type RailShip = { at: number | string } | { arrivesAt: number; departedAt: number; from: number | string; to: number | string };
</script>

<script lang="ts">
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { formatDuration } from '#lib/utils.js';
	import ShipGlyph from '#components/cosmos/ShipGlyph.svelte';
	import { ArrowLeft, Flag, Plus } from '@lucide/svelte';
	import { type Snippet, untrack } from 'svelte';

	/** The bodies of a system in the order of their orbits, one stop each: the desktop menu of the Cosmos, along the bottom of the scene. */
	interface Props {
		/** Name of the group the `apart` stops fold into. With it, a rail too crowded to name its stops also folds the minor ones under their body. */
		apartLabel?: string;
		/** Draws the body of a stop, centered on the line. */
		glyph: Snippet<[stop: RailStop]>;
		label: string;
		onClear?: () => void;
		onPick: (id: number | string) => void;
		onShip?: () => void;
		/** A band sweeps the rail while the scanner runs. */
		scanning?: boolean;
		selected: number | string | null;
		ship?: RailShip | null;
		/** What starts the line, for a system whose star is not a stop. */
		star?: Snippet;
		stops: readonly RailStop[];
		/** After the last stop. */
		tail?: string;
	}

	let { apartLabel, glyph, label, onClear, onPick, onShip, scanning = false, selected, ship = null, star, stops, tail }: Props = $props();

	/** Shares of the rail's width. */
	const WEIGHT = { apart: 1.5, major: 2, minor: 1.1, open: 3 };
	/** Narrower stops than this only show the names of what is picked, hovered or signalling. */
	const NAMED_PX = 92;
	/** A folded rail names stops down to this, one word per line where the name is wider. */
	const COMPACT_PX = 44;
	/** Fewer `apart` stops than this stay on the line. */
	const GROUP_MIN = 3;

	let apartOpen = $state(false);
	let width = $state(0);

	const spread = $derived(stops.reduce((total, stop, i) => total + (stop.minor ? WEIGHT.minor : WEIGHT.major) + (stop.apart && !stops[i - 1]?.apart ? WEIGHT.apart : 0), 0));
	const folded = $derived(apartLabel !== undefined && (width * WEIGHT.major) / spread < NAMED_PX);
	const apart = $derived(stops.filter(stop => stop.apart));
	const grouped = $derived(folded && apart.length >= GROUP_MIN);
	const showApart = $derived(!grouped || apartOpen || apart.some(({ id }) => id === selected));
	/** The minor stops by the body they follow. */
	const families = $derived.by(() => {
		const byBody = new Map<number | string, RailStop[]>();
		let body: RailStop | undefined;
		for (const stop of stops) {
			if (!stop.minor) byBody.set((body = stop).id, []);
			else if (body) byBody.get(body.id)!.push(stop);
		}
		return byBody;
	});
	/** The body whose minor stops are unfolded: the picked one, or the one the picked moon belongs to. None while the deep sky takes the room. */
	const openBody = $derived(folded && !(grouped && showApart) && selected !== null ? [...families].find(([id, moons]) => moons.length && (id === selected || moons.some(moon => moon.id === selected)))?.[0] : undefined);

	const layout = $derived.by(() => {
		let total = 0;
		let group: { center: number; weight: number } | null = null;
		const unfolded = new Set(openBody === undefined ? [] : families.get(openBody));
		const shown = stops.filter(stop => (stop.apart ? showApart : !folded || !stop.minor || unfolded.has(stop)));
		const place = (weight: number) => ({ center: (total += weight) - weight / 2, weight });
		const placed: { center: number; moons: RailStop[]; stop: RailStop; weight: number }[] = [];
		const addGroup = () => {
			total += WEIGHT.apart;
			if (grouped) group = place(WEIGHT.major);
		};
		for (const [i, stop] of shown.entries()) {
			if (stop.apart && !shown[i - 1]?.apart) addGroup();
			/** The planets make room while the deep sky is open. */
			const weight =
				grouped && showApart ? (stop.apart ? WEIGHT.open : WEIGHT.minor)
				: stop.minor && !unfolded.has(stop) ? WEIGHT.minor
				: WEIGHT.major;
			placed.push({ ...place(weight), moons: folded && stop.id !== openBody ? (families.get(stop.id) ?? []) : [], stop });
		}
		if (grouped && !showApart) addGroup();
		if (tail) total += WEIGHT.major;
		const percent = 100 / Math.max(total, 12);
		return {
			family: openBody === undefined ? null : { end: placed.findLast(({ stop }) => unfolded.has(stop)), start: placed.find(({ stop }) => stop.id === openBody) },
			group: group as { center: number; weight: number } | null,
			end: placed.findLast(({ stop }) => !stop.apart)?.center ?? 0,
			start: star ? 0 : (placed[0]?.center ?? 0),
			named: (width * percent * WEIGHT.major) / 100 >= NAMED_PX,
			percent,
			placed,
			tail: total - WEIGHT.major,
		};
	});
	const at = (id: number | string) => (layout.placed.find(({ stop }) => stop.id === id)?.center ?? 0) * layout.percent;
	const trip = $derived(ship && 'to' in ship ? ship : null);
	const nameOf = ({ label, sub, tone }: RailStop) => [label, sub, tone === 'affordable' && 'study affordable'].filter(Boolean).join(', ');

	function pick({ apart, id }: RailStop) {
		if (!apart) apartOpen = false;
		onPick(id);
	}

	function toggleApart() {
		if (showApart && apart.some(({ id }) => id === selected)) onClear?.();
		apartOpen = !showApart;
	}

	const elapsed = (from: number) => untrack(() => Math.max(0, gameManager.tickTime - from));
</script>

{#snippet plus()}
	<span
		class="absolute -right-1.5 -bottom-1 text-cosmos-starlight [filter:drop-shadow(0_0_1.5px_#000)_drop-shadow(0_0_1.5px_#000)]"
		aria-hidden="true"
	>
		<Plus
			size={12}
			strokeWidth={4}
		/>
	</span>
{/snippet}

{#snippet shipButton()}
	<button
		class="pointer-events-auto absolute top-0 left-0 grid size-8 -translate-x-1/2 place-items-center rounded-full text-cosmos-workshop hover:bg-cosmos-workshop/15"
		aria-label="Look at the ship"
		onclick={onShip}
		title="Look at the ship"
		type="button"
	>
		<ShipGlyph class="size-6 rotate-90" />
	</button>
{/snippet}

<nav
	class="pointer-events-none relative flex h-32 items-stretch"
	aria-label={label}
	data-hud-obstacle
>
	{#if star}
		{@render star()}
	{/if}
	<div
		bind:clientWidth={width}
		class="relative min-w-0 flex-1"
	>
		<span
			style:left="calc({layout.start * layout.percent}% - {star ? '2.5rem' : '0rem'})"
			style:width="calc({(layout.end - layout.start) * layout.percent}% + {star ? '2.5rem' : '0rem'})"
			class="absolute top-14 h-px bg-linear-to-r from-[#ffdf9e]/80 via-accent-300/50 to-accent-300/25"
			aria-hidden="true"
		></span>
		{#if layout.family?.start && layout.family.end}
			{const { end, start } = $derived({ end: layout.family.end, start: layout.family.start })}
			<!-- Holds the picked planet and its unfolded moons together. -->
			<span
				style:left="{(start.center - start.weight / 2) * layout.percent}%"
				style:width="{(end.center + end.weight / 2 - start.center + start.weight / 2) * layout.percent}%"
				class="absolute top-14 h-11 -translate-y-1/2 rounded-full bg-accent-300/8 ring-1 ring-accent-300/15"
				aria-hidden="true"
			></span>
		{/if}
		{#if scanning}
			<!-- Clipped to the rail, the band slides on the compositor. -->
			<span
				class="absolute inset-x-0 top-5 h-18 overflow-hidden motion-reduce:hidden"
				aria-hidden="true"
			>
				<span class="sweep absolute inset-0">
					<span class="absolute inset-y-0 left-0 w-24 border-r border-cosmos-signal/70 bg-linear-to-r from-transparent to-cosmos-signal/25"></span>
				</span>
			</span>
		{/if}

		{#if trip}
			{const [from, to] = $derived([at(trip.from), at(trip.to)])}
			<span
				style:left="{Math.min(from, to)}%"
				style:width="{Math.abs(to - from)}%"
				class="absolute top-6.5 border-t border-dashed border-cosmos-workshop/45"
				aria-hidden="true"
			></span>
			{#key trip.departedAt}
				<!-- As wide as the rail, so a translation in percent moves the ship from stop to stop without a layout. -->
				<div
					style:--from="{from}%"
					style:--to="{to}%"
					style:animation-delay="{-elapsed(trip.departedAt)}ms"
					style:animation-duration="{trip.arrivesAt - trip.departedAt}ms"
					class="trip absolute inset-x-0 top-2.5 h-8"
				>
					<div class={['absolute inset-y-0 left-0', to < from && '-scale-x-100']}>{@render shipButton()}</div>
				</div>
			{/key}
		{:else if ship && 'at' in ship}
			<div
				style:left="{at(ship.at)}%"
				class="absolute top-2.5 h-8"
			>
				{@render shipButton()}
			</div>
		{/if}

		<ul
			class="contents"
			data-rail
		>
			{#each layout.placed as { center, moons, stop, weight } (stop.id)}
				{const picked = $derived(selected === stop.id)}
				{const compact = $derived(folded && (width * weight * layout.percent) / 100 >= COMPACT_PX)}
				{const named = $derived(picked || compact || (layout.named && !stop.minor))}
				<li
					style:left="{(center - weight / 2) * layout.percent}%"
					style:width="{weight * layout.percent}%"
					class={['absolute inset-y-0 hover:z-20', picked && 'z-10', folded && 'transition-[left,width] duration-250 motion-reduce:transition-none']}
				>
					<button
						class="group pointer-events-auto relative block h-full w-full outline-none enabled:cursor-pointer"
						aria-label={nameOf(stop)}
						aria-pressed={picked}
						data-hint={stop.hint}
						disabled={stop.disabled}
						onclick={() => pick(stop)}
						type="button"
					>
						<span class="absolute top-14 left-1/2 grid -translate-1/2 place-items-center transition-[scale] duration-150 motion-safe:group-enabled:group-hover:scale-115">
							{@render glyph(stop)}
							{#if stop.flag}
								<Flag
									class="absolute -top-2 -right-3 fill-cosmos-reticle/35 text-cosmos-reticle"
									aria-label="Your colony"
									size={13}
								/>
							{/if}
							{#if !picked && (!folded || compact) && (stop.tone === 'affordable' || moons.some(({ tone }) => tone === 'affordable'))}
								{@render plus()}
							{/if}
							<span
								class={[
									'absolute -inset-1.5 *:absolute *:size-2 *:border-cosmos-reticle',
									picked ? 'opacity-100' : 'opacity-0 group-focus-visible:opacity-70',
								]}
								aria-hidden="true"
							>
								<span class="top-0 left-0 border-t-2 border-l-2"></span>
								<span class="top-0 right-0 border-t-2 border-r-2"></span>
								<span class="bottom-0 left-0 border-b-2 border-l-2"></span>
								<span class="right-0 bottom-0 border-r-2 border-b-2"></span>
							</span>
						</span>
						{#if compact && moons.length}
							<span
								class="absolute top-20 left-1/2 flex -translate-x-1/2 gap-1"
								aria-hidden="true"
							>
								{#each moons as { id } (id)}
									<span class="size-0.75 rounded-full bg-white/50"></span>
								{/each}
							</span>
						{/if}
						<span
							style:--slot="{(width * weight * layout.percent) / 100}px"
							class={[
								'absolute top-22 left-1/2 flex -translate-x-1/2 flex-col items-center rounded-md group-hover:bg-cosmos-hud',
								compact ? 'text-[11px] leading-3.25' : 'text-xs',
								compact && !picked ? 'max-w-(--slot) text-center group-hover:max-w-none group-hover:px-1.5 group-hover:whitespace-nowrap' : 'px-1.5 whitespace-nowrap',
								picked && !layout.named && 'bg-cosmos-hud',
							]}
							aria-hidden="true"
						>
							<span class={['font-semibold', stop.tone === 'signal' || picked ? 'text-cosmos-reticle' : 'text-white', !named && 'hidden group-hover:block']}>{compact && !picked ? (stop.brief ?? stop.label) : stop.label}</span>
							<span
								class={[
									'font-mono text-[11px] tabular-nums',
									!named && stop.tone !== 'signal' && 'hidden group-hover:block',
									stop.tone === 'signal' && !named ? 'text-cosmos-reticle'
									: 'text-white/45',
								]}
							>
								{stop.sub}
							</span>
						</span>
					</button>
				</li>
			{/each}
			{#if layout.group}
				<li
					style:left="{(layout.group.center - layout.group.weight / 2) * layout.percent}%"
					style:width="{layout.group.weight * layout.percent}%"
					class="absolute inset-y-0 transition-[left,width] duration-250 motion-reduce:transition-none"
				>
					<button
						class="group pointer-events-auto relative block h-full w-full cursor-pointer outline-none"
						aria-expanded={showApart}
						aria-label="{apartLabel}, {apart.length} objects"
						onclick={toggleApart}
						type="button"
					>
						<span class="absolute top-14 left-1/2 flex -translate-1/2 items-center rounded-full transition-[scale] duration-150 group-focus-visible:ring-2 group-focus-visible:ring-cosmos-reticle/70 motion-safe:group-hover:scale-115">
							{#if showApart}
								<span class="grid size-9 place-items-center rounded-full bg-accent-900/80 text-accent-300 ring-1 ring-accent-500/40 group-hover:bg-accent-800 group-hover:text-white">
									<ArrowLeft size={20} />
								</span>
							{:else}
								{#each apart.slice(-GROUP_MIN) as stop (stop.id)}
									<span class="not-first:-ml-4">{@render glyph(stop)}</span>
								{/each}
								{#if apart.some(({ tone }) => tone === 'affordable')}
									{@render plus()}
								{/if}
							{/if}
						</span>
						<span
							class="absolute top-22 left-1/2 flex -translate-x-1/2 flex-col items-center text-[11px] whitespace-nowrap"
							aria-hidden="true"
						>
							<span class={['font-semibold', showApart ? 'text-accent-300' : 'text-white']}>{showApart ? 'Close' : apartLabel}</span>
							{#if !showApart}
								<span class="font-mono text-white/45 tabular-nums">{apart.length}</span>
							{/if}
						</span>
					</button>
				</li>
			{/if}
		</ul>
		{#if trip}
			<span
				style:left="{(at(trip.from) + at(trip.to)) / 2}%"
				class="absolute -top-1.5 -translate-x-1/2 font-mono text-xs font-semibold text-cosmos-workshop tabular-nums"
			>
				{formatDuration(Math.max(0, trip.arrivesAt - gameManager.tickTime))}
			</span>
		{/if}
		{#if tail}
			<span
				style:left="{layout.tail * layout.percent}%"
				class="absolute top-14 -translate-y-1/2 pl-3 text-xs whitespace-nowrap text-white/40"
			>
				{tail}
			</span>
		{/if}
	</div>
</nav>

<style>
	.sweep {
		animation: sweep 7s linear infinite;
	}

	.trip {
		animation: trip linear both;
	}

	@keyframes sweep {
		from {
			transform: translateX(-10%);
		}
		to {
			transform: translateX(100%);
		}
	}

	@keyframes trip {
		from {
			transform: translateX(var(--from));
		}
		to {
			transform: translateX(var(--to));
		}
	}
</style>
