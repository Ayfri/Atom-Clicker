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

	let shown = $state.raw<{ goal: Goal; step: GoalStep } | null>(null);
	let label = $state<HTMLElement>();

	/** The realms' line is hidden by the Table and, with no room for it on desktop, by the Cosmos, which shows its own. The Cosmos line also hides under the map and the Table. */
	const covered = $derived(
		realmManager.tableOpen ? placement !== 'table'
		: placement === 'page' ? !mobile.current && realmManager.view === 'cosmos'
		: placement === 'cosmos' && realmManager.cosmosPanel === 'map',
	);

	/**
	 * Once per game tick: the 50 Hz atom commits never reach it, and a hidden tab, a covered line or a fullscreen modal skips the work. The
	 * Cosmos and the Table cover the realms themselves (`ui.cover()`), so only the realms' line reads that cover. On phones that line is also
	 * the Cosmos one, so over the Cosmos only a modal pauses it.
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
			return { goal, step };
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

	function fraction(progress: GoalProgress) {
		if ('share' in progress) return progress.share;
		if ('leftMs' in progress) return progress.totalMs > 0 ? 1 - progress.leftMs / progress.totalMs : 0;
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
			<!-- It moves once a second, so a transition would only restart. -->
			<span
				class="block h-full origin-left bg-accent-400"
				style:background-color={color}
				style:transform="scaleX({clamp(fraction(progress), 0, 1)})"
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
