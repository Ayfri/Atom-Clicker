<script lang="ts">
	import AtomIcon from '#components/icons/Atom.svelte';
	import HiggsBosonIcon from '#components/icons/HiggsBoson.svelte';
	import Journey from '#components/profile/Journey.svelte';
	import Lifetime from '#components/profile/Lifetime.svelte';
	import StatTiles, { type StatTile } from '#components/profile/StatTiles.svelte';
	import { CurrenciesTypes } from '#data/currencies.js';
	import { GENERATOR_COLORS, GENERATOR_TYPES, GENERATORS } from '#data/generators.js';
	import { RealmTypes } from '#data/realms.js';
	import type { ProfileCounts } from '#helpers/profileCounts.js';
	import type { PublicProfileStats } from '#lib/types/leaderboard.js';
	import { formatDuration, formatNumber } from '#lib/utils.js';
	import { Clock, FlaskRound, GraphHub, MousePointerClick, Orbit, Trophy } from '@lucide/svelte';

	interface Props {
		counts: ProfileCounts;
		stats: Omit<PublicProfileStats, 'achievements' | 'skills'>;
	}

	let { counts, stats }: Props = $props();

	const tiles: StatTile[] = $derived([
		{ icon: Clock, label: 'Play time', value: formatDuration(stats.playTime) },
		{ icon: MousePointerClick, label: 'Clicks', value: formatNumber(stats.clicks) },
		{ icon: Trophy, label: 'Achievements', value: counts.achievements },
		{ icon: GraphHub, label: 'Skills', value: counts.skills },
		{ icon: AtomIcon, label: 'Best atoms / s', value: formatNumber(stats.highestAPS) },
		{ icon: HiggsBosonIcon, label: 'Higgs Boson caught', value: formatNumber(stats.lifetime[CurrenciesTypes.HIGGS_BOSON] ?? 0) },
		...(stats.discoveries > 0 ? [{ icon: Orbit, label: 'Cosmos discoveries', value: counts.discoveries }] : []),
		...(stats.elements > 0 ? [{ icon: FlaskRound, label: 'Elements identified', value: counts.elements }] : []),
		...(stats.skyTaps > 0 ? [{ icon: MousePointerClick, label: 'Sky taps', value: formatNumber(stats.skyTaps, 0) }] : []),
		...(stats.guestStars > 0 ? [{ icon: Orbit, label: 'Guest stars caught', value: formatNumber(stats.guestStars, 0) }] : []),
		...(stats.neutrinos > 0 ? [{ icon: FlaskRound, label: 'Neutrinos caught', value: formatNumber(stats.neutrinos, 0) }] : []),
	]);
	const owned = $derived(GENERATOR_TYPES.filter(type => (stats.generators[type] ?? 0) > 0));
	const totalGenerators = $derived(owned.reduce((sum, type) => sum + (stats.generators[type] ?? 0), 0));
</script>

<StatTiles {tiles} />

<Journey
	electronizes={stats.electronizes}
	ionizes={stats.ionizes}
	photonRealm={stats.realms.includes(RealmTypes.PHOTONS)}
	protonizes={stats.protonizes}
	radiationRealm={stats.realms.includes(RealmTypes.RADIATION)}
/>

{#if totalGenerators > 0}
	<section class="rounded-2xl border border-white/10 bg-black/20 p-4">
		<h3 class="mb-3 flex items-baseline justify-between text-xs font-semibold tracking-wider text-white/40 uppercase">
			Generators
			<span class="text-sm font-bold text-white tabular-nums">{formatNumber(totalGenerators)}</span>
		</h3>
		<div class="flex h-3 gap-px overflow-hidden rounded-full bg-white/10">
			{#each owned as type (type)}
				<span class="h-full" style:background={GENERATOR_COLORS[GENERATOR_TYPES.indexOf(type)]} style:flex-grow={stats.generators[type]}></span>
			{/each}
		</div>
		<ul class="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-3">
			{#each owned as type (type)}
				<li class="flex items-center gap-2 text-white/60">
					<span class="size-2 shrink-0 rounded-full" style:background={GENERATOR_COLORS[GENERATOR_TYPES.indexOf(type)]}></span>
					<span class="truncate">{GENERATORS[type].name}</span>
					<b class="ml-auto text-white tabular-nums">{formatNumber(stats.generators[type] ?? 0)}</b>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<Lifetime earned={stats.lifetime} />
