<script lang="ts">
	import { CurrenciesTypes } from '#data/currencies.js';
	import { SOL, starColor, starDistance, STARS_BY_ID } from '#data/stars.js';
	import { COLONY_PIECES, flightLabel, SURVEY_HOLD_MS, tripMs } from '#data/starship.js';
	import { generateSystem } from '#data/systems.js';
	import { cosmosFx, WORKSHOP } from '#helpers/cosmosFx.js';
	import { Hold } from '#helpers/Hold.svelte.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import type { SystemScene } from '#lib/cosmos/system/SystemScene.svelte.js';
	import type { GalaxyScan } from '#lib/types/game.js';
	import { formatDuration, formatNumber } from '#lib/utils.js';
	import ActionButton from '#components/cosmos/ActionButton.svelte';
	import FillLine from '#components/cosmos/FillLine.svelte';
	import AutopilotPlan, { autopilots } from '#components/cosmos/galaxy/AutopilotPlan.svelte';
	import AutopilotToggles from '#components/cosmos/galaxy/AutopilotToggles.svelte';
	import BodyCard from '#components/cosmos/galaxy/BodyCard.svelte';
	import BodyList from '#components/cosmos/galaxy/BodyList.svelte';
	import Scanner from '#components/cosmos/Scanner.svelte';
	import Currency from '#components/ui/Currency.svelte';
	import Value from '#components/ui/Value.svelte';
	import { Crosshair, Flag, Hammer, Map as MapIcon, Orbit, Radar, Rocket, Telescope, X } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { prefersReducedMotion } from 'svelte/motion';
	import { MediaQuery } from 'svelte/reactivity';

	interface Props {
		/** The body list is open: on phones it takes the bottom, where this HUD's stack gives way to it. */
		listOpen: boolean;
		onListClose: () => void;
		scene: SystemScene;
	}

	let { listOpen, onListClose, scene }: Props = $props();

	const CARD = 'flex w-full max-w-sm shrink-0 flex-col gap-3 rounded-xl bg-cosmos-hud/95 p-4 shadow-2xl ring-1 ring-white/10';
	const VIEW_BUTTON =
		'flex min-h-11 items-center gap-2 rounded-lg bg-cosmos-hud/80 px-3 text-xs font-semibold text-cosmos-reticle ring-1 ring-cosmos-reticle/40';
	const LEADER = 'invisible stroke-cosmos-reticle/45';
	const CLUSTER =
		'pointer-events-none invisible absolute top-0 left-0 flex min-h-8 min-w-8 items-center justify-center rounded-lg bg-cosmos-hud/80 px-2 text-[11px] font-semibold whitespace-nowrap text-cosmos-reticle tabular-nums ring-1 ring-cosmos-reticle/40 will-change-transform';
	const ROW = 'relative flex h-14 w-full max-w-sm shrink-0 items-center gap-3 overflow-hidden rounded-xl bg-cosmos-hud/90 px-4 ring-1 ring-cosmos-workshop/40';

	const star = $derived(STARS_BY_ID[scene.star]);
	const system = $derived(generateSystem(star));
	const world = $derived(system.bodies[system.colony]);
	const entry = $derived(galaxyManager.colonies.find(({ star: id }) => id === scene.star));
	const colony = $derived(entry !== undefined);
	const surveyed = $derived(galaxyManager.surveyed[scene.star] ?? []);
	const now = $derived(gameManager.tickTime);
	/** Strings (here and for the pieces) so the once-a-second clock only reruns the effects when the scanner finds something or a piece builds. */
	const scanKey = $derived(JSON.stringify(galaxyManager.scan(now)));
	const scan = $derived<GalaxyScan>(JSON.parse(scanKey));
	const paid = $derived(entry?.pieces.length ?? 0);
	const pieceKey = $derived(colony ? galaxyManager.pieceFractions(scene.star, now).join(' ') : '');
	const pieces = $derived(colony ? pieceKey.split(' ').map(Number) : null);
	const last = $derived(entry?.pieces.at(-1));
	const building = $derived(last !== undefined && last.at + last.ms > now ? last : null);
	const nextPiece = $derived(building === null && paid < COLONY_PIECES.length ? { name: COLONY_PIECES[paid].name, price: galaxyManager.nextPiecePrice(scene.star)! } : null);
	const stationReady = $derived(galaxyManager.colonyBuilt(scene.star, now) > 0);
	const trip = $derived(galaxyManager.trip);
	const here = $derived(galaxyManager.body);
	const from = $derived(here ?? system.colony);
	const selected = $derived(scene.selected === null ? undefined : system.bodies[scene.selected]);
	const views = $derived(scene.mode === 'overview' && !scene.flying);
	/** Below `md` the ship sheet and the body list take the bottom, where this HUD's stack gives way to them. */
	const stackHidden = $derived(realmManager.cosmosPanel === 'ship' || listOpen);
	/** On a trip the ship is at no body, so the one it left keeps its label. */
	const labelled = $derived([...scan.detected, ...scan.located].filter(index => trip !== null || index !== here).sort((a, b) => a - b));

	const wide = new MediaQuery('(min-width: 768px)');

	const hold = new Hold(SURVEY_HOLD_MS, () => {
		const index = here;
		if (index === null || !galaxyManager.survey(index)) return;
		scene.selected = index;
		cosmosFx.survey(tile!);
	});
	let tile = $state<HTMLElement>();

	$effect(() => scene.setBodies(scan, surveyed));
	$effect(() => {
		const { trips } = scene.signalLabels;
		for (const index of scan.detected) trips[index] = null;
		for (const index of scan.located) trips[index] = tripMs(system, from, index);
	});
	$effect(() => {
		scene.signalLabels.always = [scene.selected, trip?.to].filter(index => index !== null && index !== undefined);
	});
	$effect(() => scene.setPieces(pieces));
	$effect(() => scene.setShip(from, trip));
	$effect(() => {
		if (here === null || trip !== null || surveyed.includes(here)) hold.stop();
	});
	$effect(() => hold.stop);

	function found() {
		if (galaxyManager.foundColony(gameManager.clock())) scene.focusShip();
	}

	/** Flies to what the piece builds: the colony world for the station, the base for the others. */
	function build() {
		const index = paid;
		if (galaxyManager.buildPiece(now)) scene.focusColony(index > 0);
	}

	function label(node: HTMLElement, index: number) {
		scene.signalLabels.labels.set(index, node);
		return () => {
			/** A detected label is replaced by a located one with the same index, which may register before this one leaves. */
			if (scene.signalLabels.labels.get(index) === node) scene.signalLabels.labels.delete(index);
		};
	}

	function leader(lines: (SVGLineElement | undefined)[], key: number, node: SVGLineElement) {
		lines[key] = node;
		return () => {
			if (lines[key] === node) lines[key] = undefined;
		};
	}

	/** Reads the fixed panels over the scene (`data-hud-obstacle`, each the box around its children) into the label obstacles, again whenever one resizes. */
	const obstacles: Attachment<HTMLElement> = layer => {
		/** The realm switcher unmounts while the Table is open and comes back as another element, the body list with its button. */
		void [listOpen, realmManager.tableOpen];
		const panels = [...document.querySelectorAll<HTMLElement>('[data-hud-obstacle]')];
		const boxes = scene.signalLabels.obstacles;
		const read = () => {
			const origin = layer.getBoundingClientRect();
			boxes.length = 0;
			for (const panel of panels) {
				const box = { bottom: -Infinity, left: Infinity, right: -Infinity, top: Infinity };
				for (const child of panel.children) {
					const { bottom, height, left, right, top, width } = child.getBoundingClientRect();
					if (!width || !height) continue;
					box.bottom = Math.max(box.bottom, bottom - origin.top);
					box.left = Math.min(box.left, left - origin.left);
					box.right = Math.max(box.right, right - origin.left);
					box.top = Math.min(box.top, top - origin.top);
				}
				if (box.top < box.bottom) boxes.push(box);
			}
		};
		const observer = new ResizeObserver(read);
		for (const element of [layer, ...panels]) observer.observe(element);
		return () => observer.disconnect();
	};

	function cluster(node: HTMLElement, group: number) {
		scene.signalLabels.clusters[group] = node;
		return () => {
			if (scene.signalLabels.clusters[group] === node) scene.signalLabels.clusters[group] = undefined;
		};
	}

	/** Fills a locating label's ring in step with the sweep that locates the body, from where it stands when the label appears. */
	function ring(index: number): Attachment<SVGCircleElement> {
		return node =>
			untrack(() => {
				const [detected, located] = [galaxyManager.detectedAt(scene.star, index)!, galaxyManager.locatedAt(scene.star, index)!];
				const left = Math.max(0, located - gameManager.clock());
				const empty = Math.min(1, left / (located - detected));
				node.style.strokeDashoffset = String(empty);
				if (prefersReducedMotion.current) return;
				const fill = node.animate({ strokeDashoffset: [empty, 0] }, { duration: left, easing: 'linear', fill: 'forwards' });
				return () => fill.cancel();
			});
	}

	function pick(index: number) {
		/** On a phone the list covers the card of what was picked. */
		if (listOpen && !wide.current) onListClose();
		scene.selected = index;
		scene.focus(index);
	}
</script>

{#snippet send(index: number)}
	<ActionButton
		disabled={trip !== null}
		icon={Rocket}
		label="Send the ship"
		onclick={() => galaxyManager.sendShip(index, now)}
		sub={trip !== null ? 'Already on a trip' : `${flightLabel(tripMs(system, from, index))} away`}
	/>
{/snippet}

{#snippet viewButtons()}
	<button
		class={VIEW_BUTTON}
		aria-label="Fly the camera back to the ship"
		onclick={() => scene.focusShip()}
		type="button"
	>
		<Crosshair
			aria-hidden="true"
			size={16}
		/>
		Ship
	</button>
	{#if colony && !galaxyManager.sunFound.includes(scene.star)}
		<button
			class={VIEW_BUTTON}
			aria-label="Look for the Sun from {world.name}"
			data-hint="system-sky"
			onclick={() => scene.observeSun()}
			type="button"
		>
			<Telescope
				aria-hidden="true"
				size={16}
			/>
			Find the Sun
		</button>
	{/if}
{/snippet}

<!-- One column from `md` up, so the list starts under the title block however tall the autopilots make it. On a phone each part has its own place. -->
<div class="pointer-events-none max-md:contents md:absolute md:top-8 md:bottom-40 md:left-4 md:z-10 md:flex md:w-104 md:flex-col md:items-start md:gap-3">
	<!-- On a phone it takes the corner left free by the header's buttons and Starlight, the middle belongs to the planet. -->
	<div
		class="pointer-events-none flex flex-col gap-1 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)] max-md:absolute max-md:left-3 max-md:z-10 max-sm:top-[max(0.75rem,env(safe-area-inset-top))] max-sm:w-[calc(50%-6rem)] sm:max-md:top-8 md:shrink-0"
		data-hud-obstacle
	>
		<h2
			class="font-bold max-sm:text-sm max-sm:leading-tight sm:text-xl"
			style:color={starColor(star)}
		>
			{star.name}
		</h2>
		{#if colony}
			<div class="sm:w-52">
				<p class="text-xs text-white/60 tabular-nums">
					{surveyed.length} of {system.bodies.length} <span class="max-sm:hidden">bodies surveyed</span>
				</p>
				<div class="mt-1 h-0.5 rounded-full bg-white/15">
					<div
						class="h-full origin-left rounded-full bg-[#ff9e7a]"
						style:width="{(100 * surveyed.length) / system.bodies.length}%"
					></div>
				</div>
			</div>
		{/if}
		<p class="flex flex-wrap items-center gap-x-3 font-mono text-xs tabular-nums">
			<Value
				class="gap-1.5 text-[#ff9e7a]"
				currency={CurrenciesTypes.COLONISTS}
				currencyClass="size-[13px]"
			/>
			<span
				class="pointer-events-auto flex items-center gap-1.5 text-cosmos-reticle"
				title="Settled systems, in the whole galaxy"
			>
				<Orbit
					aria-hidden="true"
					size={13}
				/>
				{galaxyManager.systems}
				<span class="max-sm:sr-only">{galaxyManager.systems === 1 ? 'System' : 'Systems'}</span>
			</span>
		</p>
		<!-- A phone has no room left above the bottom stack: they are in the Starship sheet there. -->
		<div class="max-sm:hidden">
			<AutopilotToggles />
			<!-- The Starship sheet opens over it and has its own. -->
			{#if realmManager.cosmosPanel !== 'ship'}
				<AutopilotPlan />
			{/if}
		</div>
		{#if views}
			<!-- On a phone the bottom stack has them. -->
			<div class="pointer-events-auto mt-1 flex gap-2 max-sm:hidden">
				{@render viewButtons()}
			</div>
		{/if}
	</div>
	{#if listOpen}
		<!-- The inner box stays put while the list slides in, or the signal labels would avoid the place it slides from. -->
		<div
			class="pointer-events-auto z-20 flex min-h-0 w-full flex-col max-md:absolute max-md:inset-x-3 max-md:bottom-[calc(var(--cosmos-dock-height)+0.75rem)] max-md:max-h-[55dvh] max-md:w-auto"
			data-hud-obstacle
		>
			<div class="flex min-h-0 flex-col">
				<BodyList
					onClose={onListClose}
					onPick={pick}
					selected={scene.selected}
					star={scene.star}
				/>
			</div>
		</div>
	{/if}
</div>

<!-- Signal labels sit on this layer only through the transform the scene writes, so they never cause a layout. -->
<div
	class={['pointer-events-none absolute inset-0 z-5 overflow-hidden', scene.observing && 'hidden']}
	{@attach obstacles}
>
	<svg class="pointer-events-none absolute inset-0 size-full overflow-visible">
		{#each labelled as index (index)}
			<line
				class={LEADER}
				{@attach (node: SVGLineElement) => leader(scene.signalLabels.lines, index, node)}
				stroke-dasharray="2 3"
				stroke-width="1"
				vector-effect="non-scaling-stroke"
			/>
		{/each}
		{#each labelled as _, group (group)}
			<line
				class={LEADER}
				{@attach (node: SVGLineElement) => leader(scene.signalLabels.clusterLines, group, node)}
				stroke-dasharray="2 3"
				stroke-width="1"
				vector-effect="non-scaling-stroke"
			/>
		{/each}
	</svg>
	{#each labelled as index (index)}
		{#if scan.located.includes(index)}
			<button
				class={CLUSTER}
				{@attach node => label(node, index)}
				onclick={() => pick(index)}
				type="button"
			>
				<span
					class="mr-1.5 inline-block"
					aria-hidden="true"
					hidden>▶</span
				>
				Signal · {flightLabel(tripMs(system, from, index))}
			</button>
		{:else}
			<p
				class="pointer-events-none invisible absolute top-0 left-0 flex min-h-8 min-w-8 items-center justify-center gap-1.5 rounded-lg bg-cosmos-hud/60 px-2 text-[11px] font-semibold whitespace-nowrap text-white/60 ring-1 ring-cosmos-signal/40 will-change-transform"
				{@attach node => label(node, index)}
			>
				<span
					class="mr-1.5 inline-block"
					aria-hidden="true"
					hidden>▶</span
				>
				<svg
					class="size-3.5 shrink-0 -rotate-90"
					aria-hidden="true"
					viewBox="0 0 16 16"
				>
					<circle
						class="stroke-cosmos-signal/25"
						cx="8"
						cy="8"
						fill="none"
						r="6"
						stroke-width="2"
					/>
					<circle
						class="stroke-cosmos-signal"
						{@attach ring(index)}
						cx="8"
						cy="8"
						fill="none"
						pathLength="1"
						r="6"
						stroke-dasharray="1"
						stroke-linecap="round"
						stroke-width="2"
					/>
				</svg>
				Locating
			</p>
		{/if}
	{/each}
	{#each labelled as _, group (group)}
		<button
			class={CLUSTER}
			{@attach (node: HTMLElement) => cluster(node, group)}
			aria-label="Several signals, fly closer"
			onclick={() => {
				const target = scene.signalLabels.targets[group];
				if (target >= 0) pick(target);
			}}
			type="button"
		>
			<span
				class="mr-1.5 inline-block"
				aria-hidden="true"
				hidden>▶</span
			><span></span>
		</button>
	{/each}
</div>

{#if scene.mode === 'sun'}
	<div class="pointer-events-none absolute inset-x-3 bottom-(--cosmos-dock-height) z-10 flex justify-center pt-6 pb-3 *:pointer-events-auto md:inset-x-6 lg:pb-6">
		<article class={CARD}>
			<div>
				<p class="text-[10px] font-semibold tracking-widest text-cosmos-signal uppercase">Sun found</p>
				<h2
					class="text-2xl font-bold"
					style:color={starColor(SOL)}
				>
					Sol
				</h2>
				<p class="text-xs text-white/50 tabular-nums">{SOL.spectral} · Home · {starDistance('sol', scene.star).toFixed(1)} light-years</p>
			</div>
			<p class="text-sm text-white/75">Its light took {Math.round(starDistance('sol', scene.star))} years to reach {world.name}.</p>
			<ActionButton
				class="w-full"
				icon={Flag}
				label="Back to the colony"
				onclick={() => scene.stopObserving()}
			/>
		</article>
	</div>
{/if}

<!-- `invisible` instead of `hidden`: display: none would restart the FillLine bars inside when the stack comes back, and hidden children are not tappable. -->
<div
	class={[
		'pointer-events-none absolute inset-x-3 bottom-(--cosmos-dock-height) z-10 flex max-h-[45%] min-h-0 flex-col items-center gap-2 pt-6 pb-3 *:pointer-events-auto md:inset-x-6 lg:pb-6',
		stackHidden && 'max-md:invisible',
		scene.observing && 'invisible',
	]}
	data-hud-obstacle
>
	{#if views}
		<!-- On a phone the title block sits where the scene centers the ship, so these buttons come down here. -->
		<div class="flex shrink-0 gap-2 sm:hidden">
			{@render viewButtons()}
		</div>
	{/if}
	{#if !colony}
		<ActionButton
			class="shrink-0"
			hint="system-colony"
			icon={Flag}
			label="Found colony"
			onclick={found}
			sub="+{formatNumber(world.colonists)} Colonists"
		/>
		<p class="max-w-md shrink-0 text-center text-xs text-white/55 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]">{world.name} can hold a colony. Founding it is free.</p>
	{:else}
		{#if building}
			<div
				class={ROW}
				data-hint="system-build"
			>
				{#key building.at}
					<FillLine
						color={WORKSHOP}
						duration={building.ms}
						elapsed={Math.max(0, now - building.at)}
					/>
				{/key}
				<Hammer
					class="shrink-0 text-cosmos-workshop"
					aria-hidden="true"
					size={18}
				/>
				<span
					class="min-w-0 flex-1 truncate text-sm font-semibold"
					role="status"
				>
					{COLONY_PIECES[paid - 1].name} · building
				</span>
				<span class="shrink-0 font-mono text-sm tabular-nums text-cosmos-workshop">{formatDuration(building.at + building.ms - now)}</span>
			</div>
		{:else if nextPiece}
			{const affordable = $derived(currenciesManager.getAmount(nextPiece.price.currency) >= nextPiece.price.amount)}
			<ActionButton
				class="shrink-0"
				cost={{ affordable, amount: nextPiece.price.amount, currency: nextPiece.price.currency }}
				disabled={!affordable}
				hint={paid === 0 || paid === COLONY_PIECES.length - 1 ? 'system-build' : undefined}
				icon={Hammer}
				label={'Build ' + nextPiece.name}
				onclick={build}
				sub="{paid + 1}/{COLONY_PIECES.length}"
			/>
		{/if}
		{#if galaxyManager.systemDone && building === null && trip === null && selected === undefined && !autopilots().ship}
			<ActionButton
				class="shrink-0"
				icon={MapIcon}
				label="Pick the next star"
				onclick={() => realmManager.openMap()}
				sub="Every body here is surveyed"
			/>
		{/if}
		{#if galaxyManager.deepScanReady(scene.star, now)}
			<ActionButton
				class="shrink-0"
				hint="system-deep-scan"
				icon={Radar}
				label="Deep scan"
				onclick={() => galaxyManager.startDeepScan(now)}
				sub="Find the faint bodies"
			/>
		{/if}
		{#if !stationReady}
			<p class="max-w-md shrink-0 text-center text-xs text-white/55 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]">Signals appear once the Orbital station is ready.</p>
		{/if}
		{#if trip}
			<div class={ROW}>
				{#key trip.departedAt}
					<FillLine
						color={WORKSHOP}
						duration={trip.arrivesAt - trip.departedAt}
						elapsed={Math.max(0, now - trip.departedAt)}
					/>
				{/key}
				<Rocket
					class="shrink-0 text-cosmos-workshop"
					aria-hidden="true"
					size={18}
				/>
				<span
					class="min-w-0 flex-1 truncate text-sm font-semibold"
					role="status"
				>
					On the way to {surveyed.includes(trip.to) ? system.bodies[trip.to].name : 'a signal'}
				</span>
				<span class="shrink-0 font-mono text-sm tabular-nums text-cosmos-workshop">{formatDuration(Math.max(0, trip.arrivesAt - now))} left</span>
			</div>
		{:else if here !== null && !surveyed.includes(here)}
			<button
				class="group relative flex h-14 w-full max-w-sm shrink-0 cursor-pointer touch-none items-center gap-3 overflow-hidden rounded-xl bg-cosmos-hud/90 pr-4 pl-2 text-left ring-1 ring-accent-400/45 shadow-[0_0_20px_rgb(74_144_226/0.35)] select-none hover:ring-accent-400 motion-safe:active:scale-[0.98]"
				data-hint="system-survey"
				type="button"
				{...hold.events}
			>
				{#if hold.active}
					<FillLine duration={SURVEY_HOLD_MS} />
				{/if}
				<span
					bind:this={tile}
					class="grid size-10 shrink-0 place-items-center rounded-lg bg-accent-500 text-white"
				>
					<Scanner
						durationMs={hold.active ? SURVEY_HOLD_MS : 0}
						size={30}
					/>
				</span>
				<span class="flex min-w-0 flex-col">
					<span class="truncate text-sm font-semibold text-white">{hold.active ? 'Surveying…' : 'Hold to survey'}</span>
					<span class="flex items-center gap-1.5 font-mono text-xs tabular-nums text-[#ff9e7a]">
						<Currency
							name={CurrenciesTypes.COLONISTS}
							size={13}
						/>
						+{formatNumber(system.bodies[here].colonists)} Colonists
					</span>
				</span>
			</button>
		{/if}
		{#if selected && surveyed.includes(selected.index)}
			<BodyCard
				body={selected}
				onClose={() => (scene.selected = null)}
				{system}
			>
				{#if selected.index !== from}
					{@render send(selected.index)}
				{/if}
			</BodyCard>
		{:else if selected && scan.located.includes(selected.index)}
			<article class={CARD}>
				<header class="flex items-start gap-1">
					<div class="min-w-0 flex-1">
						<p class="text-[10px] font-semibold tracking-widest text-cosmos-signal uppercase">Signal</p>
						<h2 class="text-xl font-bold">Unknown signal</h2>
					</div>
					<button
						class="-mt-1.5 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-white/50 transition-colors hover:bg-white/10 hover:text-white"
						aria-label="Close"
						onclick={() => (scene.selected = null)}
						type="button"
					>
						<X size={18} />
					</button>
				</header>
				{#if selected.index === here && trip === null}
					<p class="text-sm text-white/60">The ship is here, survey it to find out what it is.</p>
				{:else}
					{@render send(selected.index)}
				{/if}
			</article>
		{/if}
	{/if}
</div>
