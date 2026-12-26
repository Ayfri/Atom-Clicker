<script lang="ts">
	import Currency from '#components/ui/Currency.svelte';
	import { CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
	import type { EffectStat } from '#lib/types/game.js';
	import { ChevronsUp, Cog, Factory, MousePointerClick, Shield, ShieldHalf, ShieldPlus, Timer, Zap } from '@lucide/svelte';
	import type { Component } from 'svelte';

	/** The icon of a boosted stat. A currency keeps its own color, the others take the color of the text. */
	interface Props {
		size: number;
		stat: EffectStat;
	}

	type StatGlyph = Component<{ class?: string; size?: number }> | CurrencyName;

	const STAT_ICONS: Partial<Record<EffectStat, StatGlyph>> = {
		blue_light_gain: CurrenciesTypes.BLUE_LIGHT,
		click: MousePointerClick,
		electron_gain: CurrenciesTypes.ELECTRONS,
		excited_photon_chance: CurrenciesTypes.EXCITED_PHOTONS,
		generator: Cog,
		global: Factory,
		green_light_gain: CurrenciesTypes.GREEN_LIGHT,
		photon_value: CurrenciesTypes.PHOTONS,
		power_up_duration: Timer,
		power_up_multiplier: Zap,
		proton_gain: CurrenciesTypes.PROTONS,
		red_light_gain: CurrenciesTypes.RED_LIGHT,
		stability_boost: ShieldPlus,
		stability_capacity: Shield,
		stability_speed: ShieldHalf,
		xp_gain: ChevronsUp,
	};

	let { size, stat }: Props = $props();

	const Icon = $derived(STAT_ICONS[stat]);
</script>

{#if typeof Icon === 'string'}
	<Currency
		name={Icon}
		class="shrink-0"
		{size}
	/>
{:else if Icon}
	<Icon
		class="shrink-0"
		{size}
	/>
{/if}
