<script lang="ts">
	import GuideIcon from '#components/guide/GuideIcon.svelte';
	import Trailer from '#components/guide/Trailer.svelte';
	import Brand from '#components/icons/Brand.svelte';
	import { GUIDE_CHAPTERS, GUIDE_CURRENCIES, type GuideChapter, type GuideCurrency } from '#data/guide.js';
	import { ChevronDown } from '@lucide/svelte';
</script>

{#snippet chapterCards(chapters: GuideChapter[])}
	<ul class="grid gap-x-6 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
		{#each chapters as { description, icon, image, slug, title } (slug)}
			<li>
				<a class="group flex flex-col gap-3" href="/guide/{slug}">
					{#if image}
						<img
							alt=""
							class="aspect-video w-full rounded-xl object-cover transition-[filter] group-hover:brightness-125"
							height="900"
							loading="lazy"
							src="/guide/{image}.webp"
							width="1600"
						/>
					{:else}
						<span class="flex aspect-video w-full items-center justify-center rounded-xl bg-accent-800/60 text-accent-300 transition-colors group-hover:bg-accent-700/60">
							<GuideIcon name={icon} size={64} />
						</span>
					{/if}
					<span class="flex items-center gap-2 text-lg font-bold text-white">
						<GuideIcon class="text-accent-300" name={icon} size={22} />
						{title}
					</span>
					<span class="text-sm leading-relaxed text-white/60">{description}</span>
				</a>
			</li>
		{/each}
	</ul>
{/snippet}

{#snippet currencyLinks(currencies: GuideCurrency[])}
	<ul class="grid gap-x-6 gap-y-1 sm:grid-cols-2 xl:grid-cols-3">
		{#each currencies as { color, description, icon, name, slug } (slug)}
			<li>
				<a class="-mx-3 flex gap-3 rounded-xl p-3 transition-colors hover:bg-white/5" href="/guide/currencies/{slug}">
					<GuideIcon {color} name={icon} size={32} />
					<span class="flex min-w-0 flex-col gap-0.5">
						<span class="font-bold" style:color>{name}</span>
						<span class="text-sm leading-snug text-white/60">{description}</span>
					</span>
				</a>
			</li>
		{/each}
	</ul>
{/snippet}

<h1 class="text-3xl font-bold text-white sm:text-4xl">Atom Clicker guide</h1>
<p class="mt-2 mb-8 max-w-prose leading-relaxed text-white/60">
	From the first click to your first Ionize, then the late game. Every price comes straight from the current version of the game.
</p>

{@render chapterCards(GUIDE_CHAPTERS.filter(({ late }) => !late))}

<h2 class="mt-12 mb-4 text-2xl font-bold text-white">Currencies</h2>
{@render currencyLinks(GUIDE_CURRENCIES.filter(({ late }) => !late))}

<h2 class="mt-12 mb-4 text-2xl font-bold text-white">Trailer</h2>
<Trailer description="The whole idea of the game in one short video. The game is also on itch.io, where each big update gets its devlog." image="trailer" title="From 3 atoms to numbers that don't fit on screen" video="8u-FmPQyGw8">
	<a class="flex items-center gap-2 rounded-lg bg-accent-800 px-3.5 py-2.5 text-white transition-colors hover:bg-accent-700" href="https://ayfri.itch.io/atom-clicker"><Brand name="itch" /> Atom Clicker on itch.io</a>
</Trailer>

<details class="group/late mt-12 border-t border-white/10 pt-2">
	<summary class="flex cursor-pointer list-none items-center justify-between gap-3 py-4 [&::-webkit-details-marker]:hidden">
		<span class="flex flex-col">
			<span class="text-2xl font-bold text-white">Late game</span>
			<span class="text-sm text-white/50">Spoilers: everything that opens after the first Ionize</span>
		</span>
		<ChevronDown aria-hidden="true" class="shrink-0 text-white/40 transition-transform group-open/late:rotate-180" size={20} />
	</summary>
	<div class="flex flex-col gap-10 pt-4">
		{@render chapterCards(GUIDE_CHAPTERS.filter(({ late }) => late))}
		{@render currencyLinks(GUIDE_CURRENCIES.filter(({ late }) => late))}
		<Trailer description="The starship, the star map and the colonies of the Interstellar update." image="trailer-interstellar" title="From one click to 500+ real stars" video="PDrM8uxvmqo" />
	</div>
</details>
