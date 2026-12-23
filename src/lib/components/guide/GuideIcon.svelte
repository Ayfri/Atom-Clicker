<script lang="ts">
	import Currency from '#components/ui/Currency.svelte';
	import type { CurrencyName } from '#data/currencies.js';
	import { CURRENCY_ICON_NAMES, type IconName } from '#data/iconNames.js';
	import { ICONS } from '#data/icons.js';
	import type { ClassValue } from 'svelte/elements';

	interface Props {
		class?: ClassValue;
		/** Left out, a currency takes its own color and the others the color of the text. */
		color?: string;
		name: IconName;
		size?: number;
	}

	let { class: className, color, name, size = 18 }: Props = $props();

	const Icon = $derived(ICONS[name]);
	const currency = $derived((Object.keys(CURRENCY_ICON_NAMES) as CurrencyName[]).find(key => CURRENCY_ICON_NAMES[key] === name));
</script>

<span aria-hidden="true" class={['inline-flex shrink-0', className]}>
	{#if currency && !color}
		<Currency name={currency} {size} />
	{:else}
		<Icon color={color ?? 'currentColor'} {size} />
	{/if}
</span>
