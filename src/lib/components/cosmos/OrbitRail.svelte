<script
	lang="ts"
	module
>
	export interface RailStop {
		/** A deep-sky object: it orbits nothing here, so the line stops before it. */
		apart?: boolean;
		/** Stands for `sub` where the stops are too close for it. */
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
		tone?: 'affordable' | 'signal';
	}

	/** Where the ship is, or the trip it is on. */
	export type RailShip = { at: number | string } | { arrivesAt: number; departedAt: number; from: number | string; to: number | string };
</script>

<script lang="ts">
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { formatDuration } from '#lib/utils.js';
	import ShipGlyph from '#components/cosmos/ShipGlyph.svelte';
	import { Flag } from '@lucide/svelte';
	import { type Snippet, untrack } from 'svelte';

	/** The bodies of a system in the order of their orbits, one stop each: the desktop menu of the Cosmos, along the bottom of the scene. */
	interface Props {
		/** Draws the body of a stop, centered on the line. */
		glyph: Snippet<[stop: RailStop]>;
		label: string;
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

	let { glyph, label, onPick, onShip, scanning = false, selected, ship = null, star, stops, tail }: Props = $props();

	/** Shares of the rail's width. */
	const WEIGHT = { apart: 1.5, major: 2, minor: 1.1 };
	/** Narrower stops than this only show the names of what is picked, hovered or signalling. */
	const NAMED_PX = 92;

	let width = $state(0);

	const layout = $derived.by(() => {
		let total = 0;
		const placed = stops.map((stop, i) => {
			if (stop.apart && !stops[i - 1]?.apart) total += WEIGHT.apart;
			const weight = stop.minor ? WEIGHT.minor : WEIGHT.major;
			total += weight;
			return { center: total - weight / 2, stop, weight };
		});
		if (tail) total += WEIGHT.major;
		const percent = 100 / Math.max(total, 12);
		return {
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
	const elapsed = (from: number) => untrack(() => Math.max(0, gameManager.tickTime - from));
</script>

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
			{#each layout.placed as { center, stop, weight } (stop.id)}
				{const picked = $derived(selected === stop.id)}
				{const named = $derived(picked || (layout.named && !stop.minor))}
				<li
					style:left="{(center - weight / 2) * layout.percent}%"
					style:width="{weight * layout.percent}%"
					class={['absolute inset-y-0 hover:z-20', picked && 'z-10']}
				>
					<button
						class="group pointer-events-auto relative block h-full w-full outline-none enabled:cursor-pointer"
						aria-label="{stop.label}, {stop.sub}"
						aria-pressed={picked}
						data-hint={stop.hint}
						disabled={stop.disabled}
						onclick={() => onPick(stop.id)}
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
						<span
							class={[
								'absolute top-22 left-1/2 flex -translate-x-1/2 flex-col items-center rounded-md px-1.5 text-xs whitespace-nowrap group-hover:bg-cosmos-hud',
								picked && !layout.named && 'bg-cosmos-hud',
							]}
							aria-hidden="true"
						>
							<span class={['font-semibold', stop.tone === 'signal' || picked ? 'text-cosmos-reticle' : 'text-white', !named && 'hidden group-hover:block']}>{stop.label}</span>
							<span
								class={[
									'font-mono text-[11px] tabular-nums',
									stop.minor && !picked && 'hidden group-hover:block',
									stop.tone === 'affordable' ? 'text-cosmos-starlight'
									: stop.tone === 'signal' && !named ? 'text-cosmos-reticle'
									: 'text-white/45',
								]}
							>
								{named || !stop.brief ? stop.sub : stop.brief}
							</span>
						</span>
					</button>
				</li>
			{/each}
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
