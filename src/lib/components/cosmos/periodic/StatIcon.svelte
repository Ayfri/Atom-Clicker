<script lang="ts">
	import Currency from '#components/ui/Currency.svelte';
	import { CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
	import type { EffectStat } from '#lib/types/game.js';
	import { ChevronsUp, Cog, Factory, MousePointerClick, Shield, Zap } from '@lucide/svelte';
	import type { Component } from 'svelte';

	interface Props {
		size: number;
		stat: EffectStat;
	}

	type StatGlyph = Component<{ size?: number }> | CurrencyName;

	const STAT_ICONS: Partial<Record<EffectStat, StatGlyph>> = {
		blue_light_gain: CurrenciesTypes.BLUE_LIGHT,
		click: MousePointerClick,
		electron_gain: CurrenciesTypes.ELECTRONS,
		excited_photon_chance: CurrenciesTypes.EXCITED_PHOTONS,
		generator: Cog,
		global: Factory,
		green_light_gain: CurrenciesTypes.GREEN_LIGHT,
		power_up_multiplier: Zap,
		proton_gain: CurrenciesTypes.PROTONS,
		red_light_gain: CurrenciesTypes.RED_LIGHT,
		stability_capacity: Shield,
		xp_gain: ChevronsUp,
	};

	let { size, stat }: Props = $props();

	const Icon = $derived(STAT_ICONS[stat]);
</script>

{#if typeof Icon === 'string'}
	<Currency
		name={Icon}
		{size}
	/>
{:else if Icon}
	<Icon {size} />
{/if}
