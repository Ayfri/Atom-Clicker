<script lang="ts">
	import type { CurrencyName } from '#data/currencies.js';
	import { ignoreKeyRepeat } from '#helpers/Confirm.svelte.js';
	import FillLine from '#components/cosmos/FillLine.svelte';
	import Value from '#components/ui/Value.svelte';

	/** A quiet action of the target panel, led by its keyboard key. */
	interface Props {
		/** The button waits for a second press. */
		armed?: boolean;
		busyMs?: number;
		cost?: { affordable: boolean; amount: number; currency: CurrencyName };
		disabled?: boolean;
		elapsedMs?: number;
		hint?: string;
		/** As in `aria-keyshortcuts`, which `HudKeys` reads. */
		key: string;
		label: string;
		onclick: () => void;
		sub?: string;
		title?: string;
	}

	let { armed = false, busyMs = 0, cost, disabled = false, elapsedMs = 0, hint, key, label, onclick, sub, title }: Props = $props();

	const muted = $derived(disabled && !busyMs);
</script>

<button
	class="relative flex min-h-12 items-center gap-3 overflow-hidden rounded-lg px-2.5 text-left transition-colors enabled:cursor-pointer enabled:hover:bg-cosmos-reticle/10 disabled:cursor-not-allowed"
	aria-keyshortcuts={key}
	data-hint={hint}
	disabled={disabled || busyMs > 0}
	{onclick}
	onkeydown={ignoreKeyRepeat}
	{title}
	type="button"
>
	{#if busyMs > 0}
		<FillLine
			duration={busyMs}
			elapsed={elapsedMs}
		/>
	{/if}
	<kbd class={['grid size-6 shrink-0 place-items-center rounded font-sans text-xs font-semibold ring-1', muted ? 'text-white/35 ring-white/20' : 'bg-cosmos-reticle/10 text-cosmos-reticle ring-cosmos-reticle/45']}>{key}</kbd>
	<span class="flex flex-col">
		<span class={['text-sm font-semibold', muted ? 'text-white/60' : armed ? 'text-cosmos-workshop' : 'text-white']}>{label}</span>
		<span class="flex items-center gap-2 font-mono text-xs text-white/55 tabular-nums">
			{#if cost}
				<!-- No title of its own, the button's has to show over the cost too. -->
				<Value
					class={cost.affordable ? 'text-white' : 'text-red-300'}
					currency={cost.currency}
					currencyClass="size-3.25"
					title={undefined}
					value={cost.amount}
				/>
			{/if}
			{sub}
		</span>
	</span>
</button>
