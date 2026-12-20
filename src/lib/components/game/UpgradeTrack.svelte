<script lang="ts">
	import Value from '#components/ui/Value.svelte';
	import { CURRENCIES } from '#data/currencies.js';
	import { ICONS } from '#data/icons.js';
	import { RealmTypes } from '#data/realms.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import type { FamilyView } from '#helpers/managers/UpgradeFamilies.svelte.js';
	import { fly, scale } from '#helpers/transitions.js';
	import { buyFamily } from '#helpers/upgradeFx.js';
	import { Check } from '@lucide/svelte';
	import type { Attachment } from 'svelte/attachments';
	import { prefersReducedMotion } from 'svelte/motion';

	interface Props {
		/** Levels the auto-upgrade bought a moment ago. */
		auto: number;
		view: FamilyView;
	}

	let { auto, view }: Props = $props();

	const color = $derived(CURRENCIES[view.family.currency].color);
	const Icon = $derived(ICONS[view.family.icon]);
	/** Read together: a purchase raises the cost and lowers the balance at once, the row must not stay lit on the next level's price. */
	const offer = $derived(realmManager.live(RealmTypes.ATOMS, () => ({ affordable: view.affordable, cost: view.nextCost })));
	const affordableTiers = $derived(realmManager.live(RealmTypes.ATOMS, () => view.affordableTiers));
	/** Live amounts follow clicks and Protonizes, so only a maxed row on screen reads them. */
	const totals = $derived(view.maxed ? realmManager.live(RealmTypes.ATOMS, () => view.totals) : []);

	let chip = $state<HTMLSpanElement>();
	let pop: Animation | undefined;
	let seen = -1;
	let seenSegments = -1;

	/** A level gained pops the chip once: a pop still running swallows the next ones, so spam clicks never stack them. */
	$effect(() => {
		const level = view.level;
		const before = seen;
		seen = level;
		if (before < 0 || level <= before || !chip || prefersReducedMotion.current || pop?.playState === 'running') return;
		pop = chip.animate([{ scale: '1.3' }, { scale: '1' }], { duration: 250 });
	});

	/** Segments fill in the purchase frame, so spam clicks never see a fill catching up. Each newly filled one flashes on its own animation. */
	const flashSegments: Attachment<HTMLDivElement> = bar => {
		const level = view.level;
		const before = seenSegments;
		seenSegments = level;
		if (before < 0 || level <= before || prefersReducedMotion.current) return;
		for (let i = before; i < level; i++) bar.children[i]?.animate([{ filter: 'brightness(2.2)' }, { filter: 'brightness(1)' }], { duration: 250 });
	};
</script>

<!-- Buyable rows take their currency tint, unaffordable ones dim, maxed ones lose every color and the bar so they never outshine the rest. -->
<div
	class="relative rounded-lg border transition-[background-color] duration-200 {view.maxed
		? 'border-transparent bg-white/3 px-2 py-1.5 text-white/45'
		: offer.affordable
			? 'border-(--c)/40 bg-(--c)/10 p-2 hover:bg-(--c)/15'
			: 'border-transparent bg-white/5 p-2 opacity-45'}"
	data-family={view.family.id}
	style:--c={color}
>
	<button
		aria-label="Buy {view.family.name}"
		class="absolute inset-0 rounded-lg {offer.affordable ?'cursor-pointer' : view.next ? 'cursor-not-allowed' : ''}"
		data-hint="upgrade"
		disabled={!view.next}
		onclick={event => buyFamily(view, event, event.shiftKey)}
		type="button"
	></button>
	<div class="pointer-events-none relative">
		<h3 class="flex items-center gap-2 text-sm {view.maxed ? 'text-white/60' : 'text-blue-400'}">
			<Icon color="currentColor" size={14} />
			<span class="truncate">{view.family.name}</span>
			{#if view.maxed}
				<span class="ml-auto flex items-center gap-0.5 text-[10px] font-bold uppercase">
					<Check size={10} strokeWidth={3.5} />{view.max > 1 ? 'Max' : 'Bought'}
				</span>
			{:else if view.max > 1}
				<span bind:this={chip} class="rounded-sm bg-accent-800/30 px-1 py-0.5 text-xs whitespace-nowrap text-accent-400 tabular-nums">
					{view.level}/{view.shown}
				</span>
			{/if}
		</h3>
		<p class="my-0.5 text-xs">{view.preview.description}</p>
		{#if view.maxed}
			{#each totals as total (total)}
				<p class="text-xs text-white/60">Total: {total}</p>
			{/each}
		{:else if view.max > 1}
			<div class="mt-1.5 flex h-1.5 overflow-hidden rounded-full {view.shown > 20 ? 'gap-px' : 'gap-0.5'}" {@attach flashSegments}>
				{#each { length: view.shown } as _, i (i)}
					<div
						class="flex-1 {i < view.level
							? 'bg-(--c) opacity-80'
							: i === view.level && view.next !== null
								? offer.affordable
									? 'bg-(--c)/30 inset-ring-1 inset-ring-(--c)'
									: 'bg-white/10 inset-ring-1 inset-ring-white/25'
								: 'bg-white/10'}"
					></div>
				{/each}
			</div>
		{/if}
		{#if view.next}
			<div class="mt-1 flex h-4 items-center gap-1 text-xs" style:color>Cost: <Value currency={view.family.currency} value={offer.cost} /></div>
		{:else if view.lockReason && !view.maxed}
			<div class="mt-1 flex h-4 items-center text-xs text-white/50">{view.lockReason}</div>
		{/if}
	</div>
	{#if affordableTiers > 1}
		<button
			aria-label="Buy {affordableTiers} levels"
			class="absolute right-0 bottom-0 z-10 flex h-10 min-w-10 cursor-pointer items-end justify-end p-2"
			onclick={event => buyFamily(view, event, true)}
			title="Buy {affordableTiers} levels"
			type="button"
		>
			<span class="rounded-sm border border-accent-500/30 bg-accent-500/15 px-1 text-xs font-semibold text-accent-400 tabular-nums">×{affordableTiers}</span>
		</button>
	{/if}
	{#if auto > 0}
		<span
			class="pointer-events-none absolute top-1.5 right-2 z-10 text-sm font-bold text-(--c) tabular-nums"
			in:scale={{ duration: 200, start: 0.3 }}
			out:fly={{ duration: 500, opacity: 0, y: -20 }}
		>
			+{auto}
		</span>
	{/if}
</div>
