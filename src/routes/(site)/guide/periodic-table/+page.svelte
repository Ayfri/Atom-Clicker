<script lang="ts">
	import type { PageProps } from './$types';
	import Callout from '#components/guide/Callout.svelte';
	import Cur from '#components/guide/Cur.svelte';
	import DataTable from '#components/guide/DataTable.svelte';
	import Facts from '#components/guide/Facts.svelte';
	import Shot from '#components/guide/Shot.svelte';
	import Ways from '#components/guide/Ways.svelte';

	let { data }: PageProps = $props();
</script>

<p>
	The Spectroscope of <a href="/guide/cosmos">the Cosmos</a> opens the Periodic Table. The goal is to identify all {data.elements} elements, each made the way it really is in
	the universe. It takes weeks, runs mostly on its own, and no reset touches it.
</p>

<Facts
	facts={[
		{ icon: 'telescope', label: 'opens the Table', value: 'Spectroscope' },
		{ icon: 'atom', label: 'to identify', value: `${data.elements} elements` },
		{ icon: 'star', label: 'that forge them', value: `${data.sources.length} sources` },
		{ icon: 'generator', label: 'at most, one to start', value: `${data.forges} forges` },
	]}
/>

<Shot
	alt="The Periodic Table with the first five rows identified and the sources above it"
	caption="Sources at the top forge the elements, you read them in the table below."
	eager
	name="periodic-table"
/>

<p>An element takes two steps: a source <strong>forges</strong> it with time, then you <strong>identify</strong> it with Light. Only identified elements give something.</p>

<h2 id="forge">Sources and forges</h2>
<p>
	Each source makes its own list of elements, always in the same order, and only works while it holds a forge. You start with one forge and can move it freely. The next ones
	open after {data.forgeMilestones} identified elements, and each costs {data.forgeCostMinutes} minutes of your <Cur name="Starlight" /> income.
</p>
<DataTable columns={['Source', 'How it opens', 'Elements', 'What it waits for']} rows={data.sources} />
<p>
	Some elements are made from others, so a source stops at them until the ones in the last column are forged. They don't have to be identified. Move the forge meanwhile. In the
	Accelerator, each element needs one for the beam and one for the target, and the source names the missing ones.
</p>
<p>
	The objects of the first four sources come before the Spectroscope in the sky, so you should have these sources as soon as the Table opens. The kilonova is the last object of
	all, and its source makes the most elements: don't let your instruments wait.
</p>
<Callout kind="warning">
	<p>
		<strong>A source stops when {data.maxUnread} of its elements wait to be read.</strong> The rest of your time away is lost for it. Read everything before you leave, and put
		your forges on the sources with the longest work ahead.
	</p>
</Callout>

<h2 id="faster">Forging faster</h2>
<Ways
	ways={[
		{
			icon: 'starlight',
			text: `Each study level of a source adds its starting speed once more. The first costs ${data.studyCost} Starlight, and each one costs ${data.studyGrowth} times more than the last.`,
			title: 'Study the sources',
		},
		{ icon: 'generator', text: 'A free forge is lost time. Buy each one as soon as it opens, and move it when a source is done.', title: 'Use every forge' },
		{
			icon: 'radiation',
			text: 'The Reactor source follows your real reactor: it forges nothing while it is off, and faster the further it runs past the ionization line.',
			title: 'Keep the reactor on',
		},
		{
			icon: 'speed',
			text: `One crosses the Table every ${data.neutrino.every} minutes while it is open, in ${data.neutrino.crossing} seconds. Tap it to move the whole Table ${data.neutrino.skip} minutes ahead.`,
			title: 'Catch neutrinos',
		},
	]}
/>

<h2 id="order">The fastest way to the shipyard</h2>
<p><a href="/guide/interstellar">Interstellar</a> opens with Aluminium and Titanium. With your first forges:</p>
<ol>
	<li><strong>Big Bang</strong> for Hydrogen and Helium, which the stars need. It then waits a long time for Lithium.</li>
	<li><strong>Exploding massive stars</strong>, from Oxygen to Aluminium, their sixth element. Read the others on the way, or the source stops.</li>
	<li><strong>Dying low-mass stars</strong> for Carbon only.</li>
	<li><strong>Exploding white dwarfs</strong>: with Carbon and Oxygen forged, Titanium comes first.</li>
	<li>Identify Aluminium and Titanium, then spread your forges.</li>
</ol>

<h2 id="read">Identifying</h2>
<p>
	Hold a forged element to read it. It costs <Cur name="Red Light" />, <Cur name="Green Light" /> and <Cur name="Blue Light" />, in the colors of its real spectrum, and rare
	elements cost more. You can stop and continue later, what you paid is kept. These are the ones that open something:
</p>
<DataTable columns={['Element', 'Red', 'Green', 'Blue', 'What it opens']} rows={data.keys} />
<Callout>
	<p>
		<strong>Buy Prism Tuning before the expensive elements.</strong> For {data.tuning.price} of each color in <a href="/guide/prism">the Prism</a>, you choose a window of
		{data.tuning.width} nm on the spectrum. Lines inside it cost {data.tuning.inside} times less Light, the others up to {data.tuning.outside} times more, and a color never
		costs more than without Tuning. Move the window for each element, it is free.
	</p>
</Callout>

<h2 id="decay">Decay Events</h2>
<p>
	The {data.decayElements} heaviest elements have no measured spectrum. You read them with <Cur name="Decay Events" />, from {data.decayFirst.cost} for {data.decayFirst.name} to
	{data.decayLast.cost} for {data.decayLast.name}. The Radioactive decay and Accelerator sources make {data.decayRate} per second each once open, with or without a forge, and as
	much again per study level.
</p>
<p>
	Study Radioactive decay early: the ship and <a href="/guide/interstellar#skills">the autopilots of your colonies</a> ask for hundreds of thousands of Decay Events, and they
	take days to gather.
</p>

<h2 id="families">What each family gives</h2>
<p>
	Every identified element strengthens the boost of its family. Once the whole family is identified, the total is multiplied by {1 + data.setBonus / 100}. The last column is what
	a complete family gives:
</p>
<DataTable columns={['Family', 'Elements', 'Each one adds', 'Complete']} rows={data.families} />

<h2 id="generators">Elements and generators</h2>
<p>
	Each generator but the Black Hole is linked to six elements. Every one you identify adds {data.generatorPercent}% to its output, up to {data.generatorPercent * 6}%. An
	element can count for several generators.
</p>
<DataTable columns={['Generator', 'Elements']} rows={data.generators} />

<h2 id="light">The Light comes back</h2>
<p>
	An identified element shines the Light it cost back to you over {data.lampDays} days, then keeps going at the same rate forever. So reading an element early is never a waste,
	even if its family doesn't interest you.
</p>
