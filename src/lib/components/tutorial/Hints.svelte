<script lang="ts">
	import { highlightCurrencies } from '#components/tutorial/highlightCurrencies.js';
	import { HINTS, type Hint } from '#data/hints.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { perfTracker } from '#helpers/perf/perfTracker.js';
	import { supabaseAuth } from '#stores/supabaseAuth.svelte.js';
	import type { TooltipPosition } from '#stores/tooltip.svelte.js';
	import { ui } from '#stores/ui.svelte.js';
	import { X } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { innerHeight, innerWidth } from 'svelte/reactivity/window';
	import { fly } from 'svelte/transition';

	const MARGIN = 12;
	const POLL_MS = 250;

	const tutorial = $derived(gameManager.tutorialManager);

	const unseen = $derived(tutorial.state.enabled ? HINTS.filter(hint => !tutorial.hasSeen(hint.id)) : []);

	/** A replayed hint shows even if its action is done, its target being on screen is the only condition left. */
	const inTour = (hint: Hint) => tutorial.tour !== null && hint.id.startsWith(tutorial.tour);

	/** Hints for the realm on screen, changes only on the poll so atom commits never rebuild it. */
	let pending = $state.raw<Hint[]>([]);

	/** Completion is tracked for every unseen hint, so a player who already did the action never gets told to do it. */
	function evaluate(realm: Hint['realm']) {
		const start = performance.now();
		const next: Hint[] = [];
		for (const hint of unseen) {
			const touring = inTour(hint);
			if (!touring && hint.done?.()) tutorial.markSeen(hint.id);
			else if (hint.realm === realm && (touring || !hint.show || hint.show())) next.push(hint);
		}
		if (next.length !== pending.length || next.some((hint, i) => hint !== pending[i])) pending = next;
		if (tutorial.tour !== null && !next.some(inTour)) tutorial.tour = null;
		perfTracker.track('hints:evaluate', start);
	}

	$effect(() => {
		if (unseen.length === 0) {
			pending = [];
			untrack(() => (tutorial.tour = null));
			return;
		}
		const realm = realmManager.hintScope;
		untrack(() => evaluate(realm));
		const interval = setInterval(() => evaluate(realm), POLL_MS);
		return () => clearInterval(interval);
	});

	const hasPending = $derived(pending.length > 0);

	let current = $state.raw<Hint | null>(null);
	let targetRect = $state.raw<DOMRect | null>(null);
	let bubble = $state<HTMLDivElement>();

	function visibleRect(hint: Hint): DOMRect | null {
		for (const selector of hint.targets ?? [])
			for (const target of document.querySelectorAll(selector)) {
				/** A `visibility: hidden` target keeps its box, the halo would frame an empty spot. */
				if (!target.checkVisibility({ visibilityProperty: true })) continue;
				const rect = target.getBoundingClientRect();
				if (rect.width > 0 && rect.height > 0) return rect;
			}
		return null;
	}

	/** The current hint stays until it completes, otherwise the first pending hint whose target is on screen takes over. */
	function pick() {
		const candidates = current && pending.includes(current) ? [current, ...pending] : pending;
		for (const hint of candidates) {
			const rect = hint.targets ? visibleRect(hint) : null;
			if (hint.targets && !rect) continue;
			current = hint;
			targetRect = rect;
			endTour();
			return;
		}
		current = null;
		targetRect = null;
		endTour();
	}

	/** The replay ends once none of its hints can show, the ones left unseen then follow their usual rules. */
	function endTour() {
		if (tutorial.tour !== null && !(current && inTour(current))) tutorial.tour = null;
	}

	$effect(() => {
		if (!hasPending) {
			current = null;
			return;
		}
		/** Measuring a target forces a layout, so nothing is picked while a modal hides the hint, the effect re-runs on close. */
		if (ui.activeModal) return;
		untrack(pick);
		const interval = setInterval(() => {
			const start = performance.now();
			pick();
			perfTracker.track('hints:poll', start);
		}, POLL_MS);
		window.addEventListener('scroll', pick, { capture: true, passive: true });
		return () => {
			clearInterval(interval);
			window.removeEventListener('scroll', pick, { capture: true });
		};
	});

	/** The sign-in welcome plays over the atom, right where the first hints point. */
	const visible = $derived(current && pending.includes(current) && !ui.activeModal && !realmManager.introPlaying && !realmManager.shipIntroPlaying && !supabaseAuth.welcome ? current : null);

	/** Space between the target and its halo, a round halo breathes further out. */
	const pad = $derived(visible?.round ? 14 : 4);

	const position = $derived.by(() => {
		if (!targetRect || !bubble || !visible) return null;
		const viewportWidth = innerWidth.current!;
		const viewportHeight = innerHeight.current!;
		const { height, width } = bubble.getBoundingClientRect();
		const target = {
			bottom: Math.min(viewportHeight, targetRect.bottom + pad),
			left: Math.max(0, targetRect.left - pad),
			right: Math.min(viewportWidth, targetRect.right + pad),
			top: Math.max(0, targetRect.top - pad),
		};

		const positionFor = (side: TooltipPosition) => {
			let left = (target.left + target.right) / 2 - width / 2;
			let top = side === 'top' ? target.top - height - MARGIN : target.bottom + MARGIN;
			if (side === 'left' || side === 'right') {
				left = side === 'left' ? target.left - width - MARGIN : target.right + MARGIN;
				top = (target.top + target.bottom) / 2 - height / 2;
			}
			return {
				left: Math.max(MARGIN, Math.min(left, viewportWidth - width - MARGIN)),
				top: Math.max(MARGIN, Math.min(top, viewportHeight - height - MARGIN)),
			};
		};
		const overlaps = ({ left, top }: { left: number; top: number }) =>
			left < target.right && left + width > target.left && top < target.bottom && top + height > target.top;

		/** Phones rarely fit the preferred side, and the clamp would then drop the bubble onto the very thing it points at. */
		for (const side of [visible.placement ?? 'bottom', 'bottom', 'top', 'right', 'left'] as TooltipPosition[]) {
			const pos = positionFor(side);
			if (!overlaps(pos)) return pos;
		}
		return positionFor(visible.placement ?? 'bottom');
	});

	const flyFrom = $derived.by(() => {
		const side = visible?.placement ?? 'bottom';
		if (!targetRect) return { x: 0, y: visible?.dock === 'top' ? -16 : 16 };
		return { x: side === 'left' ? 12 : side === 'right' ? -12 : 0, y: side === 'top' ? 12 : side === 'bottom' ? -12 : 0 };
	});
</script>

{#if visible}
	{const hint = $derived(visible)}
	{#key hint.id}
		{#if targetRect}
			<div
				class="hint-ring pointer-events-none fixed z-9998 ring-2 ring-accent-400 {hint.round ? 'rounded-full' : 'rounded-xl'}"
				style="left: {targetRect.left - pad}px; top: {targetRect.top - pad}px; width: {targetRect.width + pad * 2}px; height: {targetRect.height + pad * 2}px;"
			></div>
		{/if}
		<div
			bind:this={bubble}
			class="pointer-events-none fixed z-9999 w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border border-accent-400/40 bg-accent-950/95 p-3 pr-7 shadow-2xl shadow-accent-500/20 backdrop-blur-md transition-[left,top] duration-200 {(
				targetRect
			) ?
				''
			: hint.dock === 'top' ?
				'top-[calc(var(--banner-height,0px)+10rem)] left-1/2 -translate-x-1/2'
			:	'bottom-[calc(var(--mobile-nav-height,0px)+1.5rem)] left-1/2 -translate-x-1/2'}"
			style={position ? `left: ${position.left}px; top: ${position.top}px;` : targetRect ? 'visibility: hidden;' : ''}
			in:fly={{ ...flyFrom, duration: 350 }}
			out:fly={{ ...flyFrom, duration: 200 }}
		>
			<button
				aria-label="Dismiss tip"
				class="pointer-events-auto absolute right-1.5 top-1.5 rounded p-0.5 text-white/40 transition-colors hover:text-white"
				onclick={() => tutorial.markSeen(hint.id)}
			>
				<X size={14} />
			</button>
			<h3 class="text-sm font-bold text-white">{hint.title}</h3>
			<p class="mt-1 text-xs text-white/70">{@html highlightCurrencies(hint.text)}</p>
			{#if hint.action}
				<button
					class="pointer-events-auto mt-2 rounded-md bg-accent-500 px-3 py-1 text-xs font-bold text-white transition-colors hover:bg-accent-400"
					onclick={hint.action.run}
				>
					{hint.action.label}
				</button>
			{:else if !hint.done || inTour(hint)}
				<button
					class="pointer-events-auto mt-2 rounded-md bg-accent-500 px-3 py-1 text-xs font-bold text-white transition-colors hover:bg-accent-400"
					onclick={() => tutorial.markSeen(hint.id)}
				>
					{inTour(hint) ? 'Next' : 'Got it'}
				</button>
			{/if}
		</div>
	{/key}
{/if}

<style>
	.hint-ring {
		transition: all 200ms;
	}

	@media (prefers-reduced-motion: no-preference) {
		.hint-ring {
			animation: hint-pulse 1.6s ease-in-out infinite;
		}
	}

	@keyframes hint-pulse {
		0%,
		100% {
			box-shadow: 0 0 0 0 color-mix(in srgb, var(--color-accent-400) 50%, transparent);
			opacity: 1;
		}
		50% {
			box-shadow: 0 0 0 8px transparent;
			opacity: 0.6;
		}
	}
</style>
