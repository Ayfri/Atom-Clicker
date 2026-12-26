<script lang="ts">
	import { bodyStudyCost } from '#data/cosmos.js';
	import { CurrenciesTypes } from '#data/currencies.js';
	import { starColor } from '#data/stars.js';
	import { COLONY_PIECES, flightLabel, tripMs } from '#data/starship.js';
	import type { GeneratedSystem } from '#data/systems.js';
	import { Confirm } from '#helpers/Confirm.svelte.js';
	import type { Hold } from '#helpers/Hold.svelte.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { type BodyRow, bodyRows, hiddenCount } from '#lib/cosmos/system/bodyRows.js';
	import { tintOf } from '#lib/cosmos/system/palettes.js';
	import type { SystemScene } from '#lib/cosmos/system/SystemScene.svelte.js';
	import type { GalaxyScan } from '#lib/types/game.js';
	import { formatDuration, formatNumber } from '#lib/utils.js';
	import OrbAction from '#components/cosmos/OrbAction.svelte';
	import OrbitRail, { type RailStop } from '#components/cosmos/OrbitRail.svelte';
	import Scanner from '#components/cosmos/Scanner.svelte';
	import { skyThumbnails } from '#components/cosmos/SkyThumbnails.svelte.js';
	import Value from '#components/ui/Value.svelte';
	import { Flag, Hammer, Map as MapIcon, Radar, Rocket, Telescope } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { autopilots } from './AutopilotPlan.svelte';
	import BodyTarget from './BodyTarget.svelte';
	import LocatingRing from './LocatingRing.svelte';
	import ShipStatus from './ShipStatus.svelte';
	import SurveyOrb from './SurveyOrb.svelte';

	/** The star system on desktop: the rail is the menu, one action waits above it, and the picked world carries its own facts. */
	interface Props {
		hold: Hold;
		onBuild: () => void;
		onFound: () => void;
		onPick: (index: number) => void;
		scan: GalaxyScan;
		scene: SystemScene;
		surveyed: readonly number[];
		system: GeneratedSystem;
		tile?: HTMLElement;
	}

	let { hold, onBuild, onFound, onPick, scan, scene, surveyed, system, tile = $bindable() }: Props = $props();

	/** Specks of a belt in a 32 x 48 box: one per height, its place across shuffled so they draw no line. */
	const SPECKS = Array.from({ length: 34 }, (_, i) => ({ r: 0.7 + ((i * 7) % 10) / 9, x: 6 + ((7 * i * i + 11 * i) % 21), y: 4 + i * 1.2 }));

	const star = $derived(system.star);
	const world = $derived(system.bodies[system.colony]);
	const now = $derived(gameManager.tickTime);
	const entry = $derived(galaxyManager.colonies.find(({ star: id }) => id === star.id));
	const colony = $derived(entry !== undefined);
	const paid = $derived(entry?.pieces.length ?? 0);
	const last = $derived(entry?.pieces.at(-1));
	const building = $derived(last !== undefined && last.at + last.ms > now ? last : null);
	const price = $derived(colony && building === null && paid < COLONY_PIECES.length ? galaxyManager.nextPiecePrice(star.id) : null);
	const buildable = $derived(price !== null && realmManager.slow(() => currenciesManager.getAmount(price.currency)) >= price.amount);
	const trip = $derived(galaxyManager.trip);
	const here = $derived(galaxyManager.body);
	const from = $derived(here ?? system.colony);
	const flightTo = (index: number) => tripMs(system, from, index);

	const sheetOpen = $derived(realmManager.cosmosPanel === 'ship');
	const toSurvey = $derived(galaxyManager.toSurvey);
	const selected = $derived(scene.selected);
	const isWorld = $derived(selected !== null && surveyed.includes(selected));
	const isSignal = $derived(selected !== null && scan.located.includes(selected));
	const target = $derived(selected !== null && selected !== toSurvey && (isWorld || isSignal) ? system.bodies[selected] : null);
	const orb = $derived(target === null ? toSurvey : null);
	/** The signal Space flies to: the picked one, else the closest. */
	const course = $derived(trip !== null ? null : isSignal && selected !== here ? selected : toSurvey === null ? galaxyManager.nearestSignal(now) : null);

	const confirm = new Confirm();
	$effect(() => {
		void [course, system, here, trip];
		return confirm.disarm;
	});

	/** The camera flies in while the hologram is scanned, whatever was picked before. */
	$effect(() => {
		if (!hold.active) return;
		untrack(() => {
			if (toSurvey === null) return;
			scene.selected = toSurvey;
			scene.focus(toSurvey);
		});
	});

	/** The colony world is known from Earth, before anything here is surveyed. */
	const known = $derived(colony ? surveyed : [system.colony]);
	const rows = $derived(bodyRows(system, known, scan));
	const hidden = $derived(hiddenCount(system, surveyed, scan));
	/** A string, so the 10 Hz read only rebuilds the stops when a study becomes affordable or stops being it. */
	const affordable = $derived(
		realmManager.slow(() => {
			const starlight = currenciesManager.getAmount(CurrenciesTypes.STARLIGHT);
			return surveyed.filter(index => bodyStudyCost(system.bodies[index], galaxyManager.level(system.bodies[index].id)) <= starlight).join();
		}),
	);
	const stops = $derived.by(() => {
		const studies = new Set(affordable.split(',').filter(Boolean).map(Number));
		const hinted = scan.located[0] ?? scan.detected[0];
		const stopOf = ({ index, state }: BodyRow, minor: boolean): RailStop => {
			const hint = index === hinted ? 'system-signal' : state === 'colony' ? 'system-bodies' : undefined;
			if (state === 'detected') return { disabled: true, hint, id: index, label: 'Locating', minor, sub: '…' };
			if (state === 'located') return { hint, id: index, label: 'Signal', minor, sub: index === here && trip === null ? 'Here' : flightLabel(flightTo(index)), tone: 'signal' };
			const { id, name } = system.bodies[index];
			const level = galaxyManager.level(id);
			return { flag: state === 'colony' && colony, hint, id: index, label: name, minor, sub: !colony ? 'No colony yet' : level ? `Lv ${level}` : '', tone: studies.has(index) ? 'affordable' : undefined };
		};
		return rows.flatMap(row => [stopOf(row, false), ...row.children.map(child => stopOf(child, true))]);
	});
	const ship = $derived(trip ?? { at: from });
	/** On screen a giant is not eleven times a rocky world, only clearly bigger. */
	const discSize = (radius: number) => Math.min(38, 13 + 7 * Math.sqrt(radius));
</script>

{#snippet glyph({ disabled, id, minor }: RailStop)}
	{const body = $derived(system.bodies[Number(id)])}
	{const tint = $derived(tintOf(body))}
	{#if disabled}
		<LocatingRing
			class={minor ? 'size-4' : 'size-6'}
			index={body.index}
			star={star.id}
		/>
	{:else if !known.includes(body.index)}
		<span class={['grid place-items-center rounded-full ring-1 ring-cosmos-reticle/25', minor ? 'size-5' : 'size-9']}>
			<span class={['grid place-items-center rounded-full ring-1 ring-cosmos-reticle/80', minor ? 'size-3' : 'size-5']}>
				<span class={['rounded-full bg-cosmos-reticle', minor ? 'size-1' : 'size-1.5']}></span>
			</span>
		</span>
	{:else if body.kind === 'belt'}
		<svg
			class="h-12 w-8"
			aria-hidden="true"
			viewBox="0 0 32 48"
		>
			{#each SPECKS as { r, x, y }, i (i)}
				<circle
					cx={x}
					cy={y}
					fill="color-mix(in oklab, {tint}, white 20%)"
					{r}
				/>
			{/each}
		</svg>
	{:else}
		{const size = $derived(minor || body.kind === 'comet' ? 11 : discSize(body.radius))}
		{const map = $derived(scene.maps.get(body.index))}
		<span
			style:background={map ? undefined : `radial-gradient(circle at 32% 32%, color-mix(in oklab, ${tint}, white 55%), ${tint} 40%, color-mix(in oklab, ${tint}, #05070f 78%) 95%)`}
			style:height="{size}px"
			style:width="{size}px"
			class="relative rounded-full"
		>
			{#if body.kind === 'comet'}
				<span class="absolute top-1/2 left-1/2 h-0.5 w-7 origin-left -rotate-12 bg-linear-to-r from-white/60 to-transparent"></span>
			{/if}
			{#if map}
				<canvas
					class="pointer-events-none absolute inset-0 z-auto size-full"
					{@attach canvas => skyThumbnails.attach(canvas, body.id, 'globe', size, size / 2, undefined, map)}
				></canvas>
			{/if}
		</span>
	{/if}
{/snippet}

{#snippet starGlyph()}
	<button
		class="pointer-events-auto relative w-28 shrink-0 cursor-pointer"
		aria-label="See the whole system"
		onclick={() => scene.overview()}
		title="See the whole system"
		type="button"
	>
		<span
			style:--star={starColor(star)}
			class="absolute top-14 left-10 size-14 -translate-1/2 rounded-full bg-[radial-gradient(circle,#fff_0%,var(--star)_45%,color-mix(in_srgb,var(--star),transparent_65%)_62%,transparent_72%)] shadow-[0_0_44px_6px_color-mix(in_srgb,var(--star),transparent_72%)]"
		></span>
	</button>
{/snippet}

<div
	class="pointer-events-none absolute top-7 left-6 z-10 flex flex-col gap-2 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]"
	data-hud-obstacle
>
	<h2
		class="text-2xl leading-none font-light tracking-[0.2em] uppercase"
		style:color={starColor(star)}
	>
		{star.name}
	</h2>
	{#if colony}
		<p
			class="pointer-events-auto flex w-fit items-center gap-1"
			title="Bodies surveyed"
		>
			{#each system.bodies as { index }, i (index)}
				<span
					class={['h-0.75 w-3.5 rounded-full', i < surveyed.length ? 'bg-[#ff9e7a]' : 'bg-white/20']}
					aria-hidden="true"
				></span>
			{/each}
			<span class="ml-1.5 font-mono text-xs text-white/60 tabular-nums">{surveyed.length}/{system.bodies.length}<span class="sr-only"> bodies surveyed</span></span>
		</p>
	{/if}
	<div class="flex items-center gap-4 text-xs">
		<Value
			class="gap-1.5 font-mono text-[#ff9e7a] tabular-nums"
			currency={CurrenciesTypes.COLONISTS}
			currencyClass="size-3.5"
		/>
		{#if colony && scene.mode === 'overview' && !galaxyManager.sunFound.includes(star.id)}
			<button
				class="pointer-events-auto flex cursor-pointer items-center gap-1.5 font-semibold text-cosmos-reticle hover:text-white"
				aria-label="Look for the Sun from {world.name}"
				data-hint="system-sky"
				onclick={() => scene.observeSun()}
				type="button"
			>
				<Telescope
					aria-hidden="true"
					size={14}
				/>
				Find the Sun
			</button>
		{/if}
	</div>
</div>

<!-- The Starship sheet opens over the panel's place, the hologram stays: Space still surveys. -->
{#if target}
	{#if !sheetOpen}
		<BodyTarget
			body={target}
			onClose={() => (scene.selected = null)}
			surveyed={isWorld}
			{system}
			track={scene.track}
			trip={trip === null && target.index !== from ? flightTo(target.index) : null}
		/>
	{/if}
{:else if orb !== null}
	{#key orb}
		<SurveyOrb
			body={system.bodies[orb]}
			{hold}
			{system}
			bind:tile
			track={scene.track}
		/>
	{/key}
{/if}

<div
	class="pointer-events-none absolute inset-x-0 bottom-0 h-80 bg-linear-to-t from-cosmos-sky via-cosmos-sky/75 via-50% to-transparent"
	aria-hidden="true"
></div>

<div class="pointer-events-none absolute inset-x-6 bottom-1 z-10 flex flex-col gap-2">
	<div class="relative flex min-h-14 items-end justify-center gap-10">
		{#if colony && !sheetOpen}
			<div class="absolute bottom-1 left-0">
				<ShipStatus
					onShip={() => scene.focusShip()}
					{surveyed}
					{system}
				/>
			</div>
		{/if}
		<div class="pointer-events-auto max-xl:ml-72">
			{#if !colony}
				<OrbAction
					hint="system-colony"
					icon={Flag}
					kicker="{world.name} can hold a colony"
					label="Found the colony"
					onclick={onFound}
					pulse
					sub="+{formatNumber(world.colonists)} Colonists"
				/>
			{:else if isSignal && course !== null}
				<OrbAction
					armed={confirm.armed}
					icon={Rocket}
					label={confirm.armed ? 'Skip survey?' : 'Send the ship'}
					onclick={() => confirm.press(galaxyManager.toSurvey !== null, () => galaxyManager.sendShip(course, now))}
					sub={confirm.armed ? 'again' : flightLabel(flightTo(course))}
				/>
			{:else if toSurvey !== null}
				<OrbAction
					hint="system-survey"
					{hold}
					label={hold.active ? 'Surveying…' : 'Survey this world'}
					pulse
					sub="+{formatNumber(system.bodies[toSurvey].colonists)} Colonists"
				>
					{#snippet tile()}
						<Scanner size={28} />
					{/snippet}
				</OrbAction>
			{:else if price && buildable}
				{@render buildAction()}
			{:else if galaxyManager.deepScanReady(star.id, now)}
				<OrbAction
					hint="system-deep-scan"
					icon={Radar}
					label="Deep scan"
					onclick={() => galaxyManager.startDeepScan(now)}
					pulse
					sub="Find the faint bodies"
				/>
			{:else if course !== null}
				<OrbAction
					icon={Rocket}
					label="Fly to the next signal"
					onclick={() => galaxyManager.sendShip(course, now)}
					sub={flightLabel(flightTo(course))}
				/>
			{:else if price}
				{@render buildAction()}
			{:else if galaxyManager.systemDone && building === null && trip === null && !autopilots().ship}
				<OrbAction
					icon={MapIcon}
					label="Pick the next star"
					onclick={() => realmManager.openMap()}
					sub="Every world here is surveyed"
				/>
			{/if}
		</div>
		{#if building}
			<!-- Beside the action, a colony piece never waits for the player. -->
			<div class="flex items-center gap-3 pb-1 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]">
				<span class="relative grid size-11 place-items-center rounded-full bg-cosmos-hud/90 text-cosmos-workshop">
					<svg
						class="absolute inset-0 size-full -rotate-90"
						aria-hidden="true"
						fill="none"
						viewBox="0 0 44 44"
					>
						<circle
							class="stroke-current"
							cx="22"
							cy="22"
							r="20.5"
							stroke-opacity="0.25"
							stroke-width="2"
						/>
						<circle
							class="stroke-current"
							cx="22"
							cy="22"
							pathLength="1"
							r="20.5"
							stroke-dasharray="1"
							stroke-dashoffset={1 - (now - building.at) / building.ms}
							stroke-width="2"
						/>
					</svg>
					<Hammer
						aria-hidden="true"
						size={17}
					/>
				</span>
				<span class="flex flex-col whitespace-nowrap">
					<span class="text-sm font-semibold">{COLONY_PIECES[paid - 1].name}</span>
					<span class="font-mono text-xs text-cosmos-workshop tabular-nums">{formatDuration(building.at + building.ms - now)}</span>
				</span>
			</div>
		{/if}
	</div>
	<!-- The realm switcher owns the corner. -->
	<div class="mr-38">
		<OrbitRail
			{glyph}
			label="Worlds of {star.name}"
			onPick={id => onPick(Number(id))}
			onShip={() => scene.focusShip()}
			scanning={scan.beams.length > 0}
			{selected}
			{ship}
			star={starGlyph}
			{stops}
			tail={!colony || hidden === 0 ? undefined : galaxyManager.colonyBuilt(star.id, now) > 0 ? 'More to find' : 'The Orbital station finds the rest'}
		/>
	</div>
</div>

{#snippet buildAction()}
	{#if price}
		<OrbAction
			cost={{ affordable: buildable, amount: price.amount, currency: price.currency }}
			disabled={!buildable}
			hint={paid === 0 || paid === COLONY_PIECES.length - 1 ? 'system-build' : undefined}
			icon={Hammer}
			kicker="Colony · piece {paid + 1} of {COLONY_PIECES.length}"
			label="Build the {COLONY_PIECES[paid].name}"
			onclick={onBuild}
			pulse={buildable}
		/>
	{/if}
{/snippet}
