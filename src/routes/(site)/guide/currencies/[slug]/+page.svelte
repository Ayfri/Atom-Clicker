<script lang="ts">
	import type { PageProps } from './$types';
	import Callout from '#components/guide/Callout.svelte';
	import DataTable from '#components/guide/DataTable.svelte';
	import Facts from '#components/guide/Facts.svelte';
	import GuideIcon from '#components/guide/GuideIcon.svelte';
	import Ways from '#components/guide/Ways.svelte';
	import { GUIDE_CHAPTERS, GUIDE_CURRENCIES } from '#data/guide.js';

	let { data, params }: PageProps = $props();

	const { chapters, earn, facts, intro, resets, spend, tables, tips } = $derived(data.guide);
	/** The game names this one in the singular, which reads wrong in the titles below. */
	const name = $derived(GUIDE_CURRENCIES.find(({ slug }) => slug === params.slug)?.name.replace(/Boson$/, 'Bosons'));
	const further = $derived(GUIDE_CHAPTERS.filter(({ slug }) => chapters.includes(slug)));
</script>

{#each intro as paragraph (paragraph)}
	<p>{paragraph}</p>
{/each}

<Facts {facts} />

<h2 id="earn">How to earn {name}</h2>
<Ways ways={earn} />

<h2 id="spend">What to spend {name} on</h2>
<Ways ordered ways={spend} />

{#each tables as { columns, note, rows, title } (title)}
	<h2>{title}</h2>
	<DataTable {columns} {rows} />
	{#if note}
		<p>{note}</p>
	{/if}
{/each}

<h2 id="resets">What a reset does to {name}</h2>
<p>{resets}</p>

<h2 id="tips">Tips</h2>
<Callout>
	<ul>
		{#each tips as tip (tip)}
			<li>{tip}</li>
		{/each}
	</ul>
</Callout>

{#if further.length}
	<h2 id="more">Read next</h2>
	<div class="flex flex-wrap gap-2">
		{#each further as { icon, slug, title } (slug)}
			<a class="flex items-center gap-2 rounded-lg bg-accent-800 px-3.5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-700" href="/guide/{slug}">
				<GuideIcon class="text-accent-300" name={icon} />
				{title}
			</a>
		{/each}
	</div>
{/if}
