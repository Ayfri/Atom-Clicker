<script lang="ts">
	import { highlightCurrencies } from '#components/tutorial/highlightCurrencies.js';
	import Value from '#components/ui/Value.svelte';
	import { CURRENCIES } from '#data/currencies.js';
	import { FeatureTypes } from '#data/features.js';
	import type { GoalPlace, GoalProgress, GoalStep } from '#data/goalSteps.js';
	import { currentGoal, type Goal } from '#data/goals.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { clamp } from '#helpers/math.js';
	import { perfTracker } from '#helpers/perf/perfTracker.js';
	import { reveal } from '#helpers/reveals.svelte.js';
	import { formatDuration, formatNumber } from '#lib/utils.js';
	import { tooltip } from '#stores/tooltip.svelte.js';
	import { mobile, ui } from '#stores/ui.svelte.js';
	import { ChevronRight, Sparkles, Target } from '@lucide/svelte';
	import { untrack } from 'svelte';

	interface Props {
		/** `page` is the line of the realms, `cosmos` and `table` sit in the HUD of those views. */
		placement?: 'cosmos' | 'page' | 'table';
	}

	type ModalLoader = Parameters<typeof ui.openModalLazy>[1];

	const MODALS = {
		electronize: () => import('#components/prestige/Electronize.svelte'),
		ionize: () => import('#components/prestige/Ionize.svelte'),
		protonise: () => import('#components/prestige/Protonise.svelte'),
		'skill-tree': () => import('#components/modals/SkillTree.svelte'),
	} satisfies Record<string, ModalLoader>;

	let { placement = 'page' }: Props = $props();

	/** The goal is read once per game tick, and the bar takes as long to glide to its new share. */
	const TICK_MS = 1000;
	/** A smaller share of the bar is under a pixel on a phone: not worth keeping the compositor busy. */
	const VISIBLE_SHARE = 0.002;

	let shown = $state.raw<{ glideMs: number; goal: Goal; share: number; step: GoalStep } | null>(null);
	let label = $state<HTMLElement>();

	/** The realms' line is hidden by the Table and, with no room for it on desktop, by the Cosmos, which shows its own. The Cosmos line also hides under the map and the Table. */
	const covered = $derived(
		realmManager.tableOpen ? placement !== 'table'
		: placement === 'page' ? !mobile.current && realmManager.view === 'cosmos'
		: placement === 'cosmos' && realmManager.cosmosPanel === 'map',
	);

	/**
	 * Runs once per tick, skipped when hidden or covered. Only the realms' line reads `ui.covered` (Cosmos and Table cover themselves),
	 * on phones only a modal pauses it.
	 */
	const paused = $derived(placement === 'page' && (mobile.current && realmManager.view === 'cosmos' ? ui.activeModal !== null : ui.covered));

	$effect(() => {
		void gameManager.tickTime;
		if (covered || paused || document.hidden) return;
		shown = untrack(() => {
			const start = performance.now();
			const goal = currentGoal();
			const step = goal.step();
			perfTracker.track('goals:evaluate', start);
			const share = step.progress ? clamp(fraction(step.progress), 0, 1) : 0;
			const moved = share - (shown?.goal.id === goal.id ? shown.share : 0);
			return { glideMs: Math.abs(moved) < VISIBLE_SHARE ? 0 : moved < 0 ? 200 : TICK_MS, goal, share, step };
		});
	});

	/** Whether a tap would change nothing: the place is already what fills the screen. A step in the Cosmos or the Table is acted on there, not by the tap. */
	function here(place: GoalPlace) {
		const { cosmosPanel, tableOpen, view } = realmManager;
		if (place === 'map' || place === 'ship') return !tableOpen && view === 'cosmos' && cosmosPanel === place;
		if ('realm' in place) return !tableOpen && view === place.realm;
		if ('table' in place) return tableOpen && place.table === null;
		if ('cosmos' in place) return !tableOpen && view === 'cosmos' && place.cosmos === null;
		return false;
	}

	function go(place: GoalPlace) {
		if (place === 'map') return realmManager.openMap();
		if (place === 'ship') return realmManager.openShip();
		if ('modal' in place) return ui.openModalLazy(place.modal, MODALS[place.modal]);
		if ('cosmos' in place) {
			realmManager.tableOpen = false;
			/** Coming back to a Cosmos that is already open keeps its sheet, only a step that points at an object or comes from outside moves the view. */
			if (place.cosmos !== null || realmManager.view !== 'cosmos') realmManager.cosmosPanel = null;
			return realmManager.openCosmos(place.cosmos ?? undefined);
		}
		if ('table' in place) return realmManager.openTable(place.table ?? undefined);
		realmManager.tableOpen = false;
		realmManager.cosmosOpen = false;
		realmManager.selectRealm(place.realm);
	}

	/** A timer aims where it will be at the next tick, so the gliding bar is on time and full when it ends. */
	function fraction(progress: GoalProgress) {
		if ('share' in progress) return progress.share;
		if ('leftMs' in progress) return progress.totalMs > 0 ? 1 - (progress.leftMs - TICK_MS) / progress.totalMs : 0;
		return progress.target > 0 ? progress.current / progress.target : 0;
	}

	function showFull() {
		if (mobile.current || !label || label.scrollWidth <= label.clientWidth) return;
		tooltip.show({ content: full, position: 'bottom', triggerRect: label.getBoundingClientRect() });
	}
</script>

{#snippet progressText(progress: GoalProgress)}
	{#if 'share' in progress}
		{Math.round(Math.min(1, progress.share) * 100)}%
	{:else if 'leftMs' in progress}
		{formatDuration(Math.max(0, progress.leftMs))}
	{:else}
		{const current = $derived(formatNumber(Math.floor(Math.min(progress.current, progress.target))))}
		{#if progress.currency && !progress.unit}
			<Value
				currency={progress.currency}
				currencyClass="size-3"
				prefix="{current} / "
				value={progress.target}
			/>
		{:else}
			{current} / {formatNumber(progress.target)} {progress.unit}
		{/if}
	{/if}
{/snippet}

{#snippet full()}
	{shown?.goal.title}: {shown?.step.label} {#if shown?.step.progress}· {@render progressText(shown.step.progress)}{/if}
{/snippet}

{#snippet row(goal: Goal, step: GoalStep, tappable: boolean)}
	{const progress = $derived(step.progress)}
	{const color = $derived(progress && 'currency' in progress && progress.currency ? CURRENCIES[progress.currency].color : undefined)}
	{#if progress}
		<span
			class={['pointer-events-none absolute inset-x-0 overflow-hidden bg-white/10', placement === 'page' && mobile.current ? 'top-0 h-px' : 'bottom-0 h-0.5']}
			aria-hidden="true"
		>
			<span
				class="block h-full origin-left [transform:scaleX(var(--share))] bg-accent-400 transition-transform ease-linear motion-reduce:transition-none starting:[transform:scaleX(0)]"
				style:--share={shown?.share}
				style:background-color={color}
				style:transition-duration="{shown?.glideMs}ms"
			></span>
		</span>
	{/if}
	{#if goal.id === 'end'}
		<Sparkles class="shrink-0 text-accent-300" aria-hidden="true" size={14} />
	{:else}
		<Target class="shrink-0 text-accent-300" aria-hidden="true" size={14} />
	{/if}
	<span class="shrink-0 font-semibold text-white/85">{goal.title}</span>
	<span bind:this={label} class="min-w-0 flex-1 truncate text-white/55">{@html highlightCurrencies(step.label)}</span>
	{#if progress}
		<span class="shrink-0 tabular-nums text-accent-300" style:color>{@render progressText(progress)}</span>
	{/if}
	{#if tappable}
		<ChevronRight class="shrink-0 text-white/40" aria-hidden="true" size={14} />
	{/if}
{/snippet}

{#if covered}
	<!-- Keeps the id the phone layout reads, so the dock heights stay put while the Table covers the line. -->
	{#if placement === 'page'}
		<span id="goal-line" hidden></span>
	{/if}
{:else if shown}
	<!-- The key below remounts the row on every goal change, a live region that remounts with it announces nothing. -->
	<span class="sr-only" aria-live="polite">{shown.goal.title}</span>
	{#key shown.goal.id}
		{const { goal, step } = $derived(shown)}
		{const tappable = $derived(step.place !== undefined && !here(step.place))}
		{const levels = $derived(gameManager.features[FeatureTypes.LEVELS])}
		{const classes = $derived([
			'flex h-8 items-center gap-2 text-left text-xs lg:h-6',
			tappable && 'cursor-pointer hover:bg-white/5',
			placement === 'page' ?
				mobile.current ?
					'fixed inset-x-0 z-46 bg-accent-950/95 px-3'
				:	'fixed left-1/2 z-10 w-[calc(60%-1.5rem)] -translate-x-1/2 rounded-md px-2'
			: placement === 'table' ? 'relative mx-3 mt-1 w-[calc(100%-1.5rem)] sm:mx-4 sm:w-[calc(100%-2rem)]'
			: 'pointer-events-auto absolute top-[4.25rem] right-4 z-0 w-96 max-w-[calc(50%-10rem)] rounded-md px-2 [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]',
		])}
		{const inline = $derived(
			placement !== 'page' ? undefined
			: mobile.current ? 'bottom: calc(var(--mobile-dock-height) + var(--realm-bar-height, 0rem))'
			: `top: calc(var(--banner-height) + ${levels ? '2.5rem' : '0.5rem'})`
		)}
		{#if tappable && step.place}
			{const place = $derived(step.place)}
			<button
				id={placement === 'page' ? 'goal-line' : undefined}
				class={classes}
				in:reveal={{ y: 0 }}
				onclick={() => go(place)}
				onmouseenter={showFull}
				onmouseleave={() => tooltip.hide()}
				style={inline}
				type="button"
			>
				{@render row(goal, step, true)}
			</button>
		{:else}
			<div
				id={placement === 'page' ? 'goal-line' : undefined}
				class={classes}
				in:reveal={{ y: 0 }}
				onmouseenter={showFull}
				onmouseleave={() => tooltip.hide()}
				role="none"
				style={inline}
			>
				{@render row(goal, step, false)}
			</div>
		{/if}
	{/key}
{/if}
