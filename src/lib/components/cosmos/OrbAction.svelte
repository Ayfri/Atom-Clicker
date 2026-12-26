<script lang="ts">
	import type { CurrencyName } from '#data/currencies.js';
	import { ignoreKeyRepeat } from '#helpers/Confirm.svelte.js';
	import type { Hold } from '#helpers/Hold.svelte.js';
	import Value from '#components/ui/Value.svelte';
	import type { Telescope } from '@lucide/svelte';
	import { type Snippet, untrack } from 'svelte';

	/** The one thing to do now on desktop, over the orbit rail: a round dial, its name and its price, pressed with Space too. */
	interface Props {
		/** The button waits for a second press. */
		armed?: boolean;
		/** A short wait the dial runs by itself, from `elapsedMs`. */
		busyMs?: number;
		cost?: { affordable: boolean; amount: number; currency: CurrencyName };
		disabled?: boolean;
		elapsedMs?: number;
		hint?: string;
		/** The button has to be held, `onclick` is not called. */
		hold?: Hold;
		icon?: typeof Telescope;
		kicker?: string;
		label: string;
		onclick?: (event: MouseEvent) => void;
		/** 0 to 1, for a long wait that follows the one second clock. */
		progress?: number;
		pulse?: boolean;
		sub?: string;
		tile?: Snippet;
	}

	let { armed = false, busyMs = 0, cost, disabled = false, elapsedMs = 0, hint, hold, icon: Icon, kicker, label, onclick, progress, pulse = false, sub, tile }: Props = $props();

	/** Read once, so a ticking value never restarts the dial. */
	const delay = untrack(() => -elapsedMs);
	const waiting = $derived(busyMs > 0 || progress !== undefined);
	const muted = $derived(disabled && !waiting);
	const events = $derived(hold ? hold.events : { onclick });
</script>

<button
	class={[
		'orb group flex items-center gap-2.5 rounded-full py-1 pr-4 pl-1 text-left select-none [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]',
		hold && 'touch-none',
		muted ? 'cursor-not-allowed' : waiting ? 'cursor-default' : 'cursor-pointer',
	]}
	aria-keyshortcuts="Space"
	data-hint={hint}
	disabled={disabled || waiting}
	onkeydown={ignoreKeyRepeat}
	type="button"
	{...events}
>
	<span
		class={[
			'relative grid size-11 shrink-0 place-items-center rounded-full bg-cosmos-hud/90 transition-[scale] duration-150 motion-safe:group-enabled:group-hover:scale-105 motion-safe:group-enabled:group-active:scale-95',
			muted ? 'text-white/40' : waiting ? 'text-cosmos-workshop' : 'text-cosmos-reticle',
		]}
	>
		{#if pulse}
			<span
				class="orb-pulse pointer-events-none absolute inset-0 rounded-full shadow-[0_0_20px_1px_var(--color-cosmos-reticle)] motion-reduce:hidden"
				aria-hidden="true"
			></span>
		{/if}
		<svg
			class="absolute inset-0 size-full -rotate-90"
			aria-hidden="true"
			fill="none"
			viewBox="0 0 64 64"
		>
			<circle
				class="stroke-current"
				cx="32"
				cy="32"
				r="30"
				stroke-opacity={waiting || muted ? 0.25 : 0.7}
				stroke-width="2.5"
			/>
			{#if waiting}
				<circle
					style:--busy="{busyMs}ms"
					style:--delay="{delay}ms"
					class={['stroke-current', busyMs > 0 && 'dial']}
					cx="32"
					cy="32"
					pathLength="1"
					r="30"
					stroke-dasharray="1"
					stroke-dashoffset={1 - (progress ?? 0)}
					stroke-width="2.5"
				/>
			{/if}
		</svg>
		{#if tile}
			{@render tile()}
		{:else if Icon}
			<Icon size={18} />
		{/if}
	</span>
	<span class="flex min-w-0 flex-col">
		{#if kicker}
			<span class={['text-[9px] leading-3 font-semibold tracking-[0.16em] uppercase', muted ? 'text-white/40' : 'text-cosmos-workshop']}>{kicker}</span>
		{/if}
		<span class={['text-sm leading-tight font-semibold whitespace-nowrap', muted ? 'text-white/60' : armed ? 'text-cosmos-workshop' : 'text-white']}>{label}</span>
		<span class="mt-0.5 flex items-center gap-1.5 text-xs whitespace-nowrap">
			{#if !waiting}
				<kbd class={['rounded px-1 font-sans text-[10px] leading-4 font-semibold ring-1', muted ? 'text-white/35 ring-white/20' : 'bg-cosmos-reticle/10 text-cosmos-reticle ring-cosmos-reticle/45']}>
					{hold ? 'Hold Space' : 'Space'}
				</kbd>
			{/if}
			{#if cost}
				<Value
					class="font-mono tabular-nums {cost.affordable ? 'text-white' : 'text-red-300'}"
					currency={cost.currency}
					currencyClass="size-3"
					value={cost.amount}
				/>
			{/if}
			{#if sub}
				<span class={['font-mono tabular-nums', waiting ? 'text-cosmos-workshop' : 'text-white/60']}>{sub}</span>
			{/if}
		</span>
	</span>
</button>

<style>
	.dial {
		animation: dial var(--busy) linear var(--delay) both;
	}

	/* A few beats then a steady glow: an endless one restyles on every frame the 3D sky draws. */
	.orb-pulse {
		animation: orb-pulse 1.2s ease-in-out 5 alternate forwards;
	}

	@keyframes dial {
		from {
			stroke-dashoffset: 1;
		}
		to {
			stroke-dashoffset: 0;
		}
	}

	@keyframes orb-pulse {
		from {
			opacity: 0.15;
		}
		to {
			opacity: 0.5;
		}
	}
</style>
