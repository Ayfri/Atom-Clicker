<script lang="ts">
	import type { PageProps } from './$types';
	import ReleaseGroups from '#components/settings/ReleaseGroups.svelte';
	import { formatReleaseDate } from '#lib/changelog.js';
	import { groupBy } from '#lib/utils.js';

	let { data }: PageProps = $props();

	/** The year has its own line in the timeline. */
	const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

	const releases = $derived(data.releases.map(release => ({ ...release, id: release.date.toISOString().slice(0, 10) })));
	const years = $derived(groupBy(releases, ({ date }) => date.getUTCFullYear()));

	let seen = $state<string>();
	const reading = $derived(seen ?? releases[0].id);

	/** The release being read is the one crossing the top of the screen, just under the header. */
	function followReading(list: HTMLElement) {
		const observer = new IntersectionObserver(
			entries => {
				for (const { isIntersecting, target } of entries) if (isIntersecting) seen = target.id;
			},
			{ rootMargin: '-90px 0px -85% 0px' },
		);
		for (const release of list.children) observer.observe(release);
		return () => observer.disconnect();
	}

	/** On a short screen the timeline scrolls by itself. Not with `scrollIntoView`, which would also move the page once its end pushes the timeline up. */
	function keepInView(link: HTMLElement) {
		const timeline = link.closest('nav')!;
		timeline.scrollTop = link.offsetTop - timeline.clientHeight / 2;
	}
</script>

<div class="lg:grid lg:grid-cols-[minmax(0,1fr)_13rem] lg:gap-12">
	<div>
		<h1 class="text-3xl font-bold text-white sm:text-4xl">Changelog</h1>
		<p class="mt-2 mb-8 text-white/60">What changed in Atom Clicker, newest first.</p>

		<ol class="divide-y divide-white/10" {@attach followReading}>
			{#each releases as { bigUpdate, date, groups, id }, i (id)}
				<li class="scroll-mt-16 py-8 first:pt-0 sm:grid sm:grid-cols-[7rem_minmax(0,1fr)]" {id}>
					<!-- The date follows the reader through a long release. -->
					<div class="mb-3 flex items-baseline gap-2 sm:sticky sm:top-20 sm:mb-0 sm:flex-col sm:gap-1 sm:self-start">
						<h2 class="text-sm font-semibold text-white/80"><time datetime={id}>{formatReleaseDate(date)}</time></h2>
						{#if i === 0}<span class="text-xs font-medium text-accent">Latest</span>{/if}
					</div>
					<div>
						{#if bigUpdate}
							<h3 class="mb-4 text-2xl leading-none font-bold text-white">{bigUpdate}</h3>
						{/if}
						<ReleaseGroups columns {groups} />
					</div>
				</li>
			{/each}
		</ol>
	</div>

	<nav aria-label="Releases" class="custom-scrollbar sticky top-20 hidden max-h-[calc(100dvh-6rem)] self-start overflow-y-auto text-xs lg:block">
		{#each years as [year, list] (year)}
			<p class="mb-1 pl-5 font-bold text-white/40 tabular-nums not-first:mt-3">{year}</p>
			<ul class="ml-1.5 border-l border-white/10">
				{#each list as { bigUpdate, date, id } (id)}
					{const current = $derived(id === reading)}
					<li>
						<a
							aria-current={current ? 'location' : undefined}
							{@attach current && keepInView}
							class={['relative flex items-baseline gap-2 py-0.75 pl-3.5 transition-colors hover:text-white', current ? 'font-semibold text-white' : bigUpdate ? 'text-white/80' : 'text-white/45']}
							href="#{id}"
						>
							<span
								aria-hidden="true"
								class={['absolute top-1/2 left-0 -translate-1/2 rounded-full transition-colors', bigUpdate ? 'size-2.5' : 'size-1.5', current ? 'bg-accent-300' : bigUpdate ? 'bg-accent-500' : 'bg-white/25']}
							></span>
							<span class="w-11 shrink-0 tabular-nums">{dayFormat.format(date)}</span>
							{#if bigUpdate}<span class="font-semibold">{bigUpdate}</span>{/if}
						</a>
					</li>
				{/each}
			</ul>
		{/each}
	</nav>
</div>
