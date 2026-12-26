<script lang="ts">
	import type { PageProps } from './$types';
	import Callout from '#components/guide/Callout.svelte';
	import Cur from '#components/guide/Cur.svelte';
	import DataTable from '#components/guide/DataTable.svelte';
	import Facts from '#components/guide/Facts.svelte';
	import Shot from '#components/guide/Shot.svelte';
	import Ways from '#components/guide/Ways.svelte';
	import type { GuideFact, GuideWay } from '#lib/types/guide.js';

	let { data }: PageProps = $props();

	const facts = $derived<GuideFact[]>([
		{ icon: 'atom', label: 'atoms to open it', value: data.threshold },
		{ icon: 'proton', label: 'protons for 4 times the atoms', value: 'x2' },
		{ icon: 'currencyBoost', label: 'at most on one currency, with boost points', value: `x${data.maxBoost.multiplier}` },
		{ icon: 'playTime', label: 'to the first one', value: 'About 1 h 10' },
	]);

	const NEXT_RUN: GuideWay[] = [
		{ icon: 'proton', text: 'Permanent upgrades, starting with ones that triple all your production.', title: 'Proton upgrades' },
		{ icon: 'upgrade', text: 'Each of your first four Protonizes opens up to five more levels of every generator Boost.', title: 'More generator Boosts' },
		{ icon: 'currencyBoost', text: 'A new menu where every generator level is a point to place on a currency.', title: 'The Boosts menu' },
		{ icon: 'click', text: 'The first automation, and the start of the whole automation branch.', title: 'The Auto Clicker skill' },
	];
</script>

<p>
	Protonize is your first reset. It opens at <strong>{data.threshold} atoms</strong> and trades your current run for <Cur name="Protons" />, which buy upgrades and
	skills you keep forever. The next run goes much faster, so don't be afraid of it.
</p>

<Facts {facts} />

<Shot
	alt="The Protonize window with the Protons gained, what resets and what stays"
	caption="The window always lists what you gain, what resets and what you keep."
	eager
	name="protonize"
/>

<h2 id="why">Why start over</h2>
<p>A Protonize gives more than Protons. From your very first one, the next run has things this run can't have:</p>
<Ways ways={NEXT_RUN} />
<p>
	That is why your first Protonizes count even with a tiny gain: they lift the ceiling of your generator Boosts, which is often what slows down a first run.
</p>

<h2 id="keep">What resets, what stays</h2>
<ul>
	<li><strong>Resets:</strong> <Cur name="Atoms" />, generators, the upgrades bought with atoms, your level and your boost points.</li>
	<li>
		<strong>Stays:</strong> Protons, everything bought with them, skills, achievements, the <Cur name="Higgs Boson" /> you hold, and all of the
		<a href="/guide/photon-realm">Photon Realm</a>.
	</li>
</ul>

<h2 id="gain">How many Protons you get</h2>
<p>The gain follows the square root of the atoms you hold: you need four times more atoms to double it. Before any bonus, it looks like this:</p>
<DataTable columns={['Protons', 'Atoms needed']} rows={data.gains} />
<p>Two things follow:</p>
<ul>
	<li><strong>Several short runs beat one long wait</strong>, because the last Protons of a run are the slowest to come.</li>
	<li>
		<strong>Only the atoms you hold count</strong>, not the ones you earned. Stop buying generators and upgrades a little before you Protonize, unless they pay for
		themselves in the time left.
	</li>
</ul>
<Callout>
	<p>
		<strong>Skills are the exception, buy them before the reset.</strong> With {data.photonRealm.held} atoms you would get {data.photonRealm.without} Protons. Spend
		{data.photonRealm.price} of them on the Photon Realm skill first and you still get {data.photonRealm.with}, with a whole realm on top.
	</p>
</Callout>

<h2 id="when">When to press the button</h2>
<ul>
	<li>
		<strong>The first time</strong>, any gain works, but {data.power.atoms} atoms is a good target: it pays for Proton Power 1 ({data.power.price}), which triples
		all your production for good. If you can wait about 20 minutes more, {data.firstPowers} atoms pay for the first two levels and save you time later.
	</li>
	<li><strong>For the next runs</strong>, aim for about five times your last gain. Below that you replay the start of a run for little.</li>
	<li><strong>If your atoms barely grow anymore</strong>, go now. Waiting only gets slower.</li>
</ul>
<p>
	A dot on the Protonize button means the gain is larger than the Protons you hold. It is a useful hint while you save, but once you have spent everything it lights up at
	the first Proton, so don't obey it blindly.
</p>
<p>
	If you play without long breaks, count on 30 minutes to an hour per run, and about nine runs before you reach <a href="/guide/electronize">Electronize</a>, the next reset.
</p>

<h2 id="spend">What to buy with Protons</h2>
<p>Everything you buy with them is permanent. A good order for the first ones:</p>
<ol>
	<li><strong>Proton Power 1 and 2</strong>: each level multiplies all your production, and level 2 gives x4 on top of the x3.</li>
	<li><strong>The Auto Clicker skill</strong> ({data.autoClicker}), which leads to every other automation.</li>
	<li>
		<strong>The first three levels of Protonize Master</strong>, because it grows with each Protonize you do. Its count goes back to zero when you Electronize.
	</li>
	<li><strong>Proton Power 3</strong>, Proton Collector for a larger gain each time, then the next levels of Proton Power.</li>
	<li>
		<strong>The <a href="/guide/skill-tree#stability">Stability Field</a> skill</strong> ({data.stabilityField}), after your first <a href="/guide/electronize">Electronize</a>. Before that,
		your own Auto Clicker keeps emptying it.
	</li>
</ol>
<DataTable columns={['Upgrade', 'Price', 'What it does']} rows={data.upgrades} />
<Callout kind="warning">
	<p>
		Don't pile up Protons for their own sake. They do nothing until you spend them, and the first time you need to hold a large amount is {data.electronize}, for
		<a href="/guide/electronize">Electronize</a>.
	</p>
</Callout>

<h2 id="boosts">Don't forget your boost points</h2>
<p>
	The Boosts menu opens after your first Protonize. Every generator level gives a point, and each point adds 10% to one currency, up to {data.maxBoost.points} points on each.
	So with {data.maxBoost.points} points on Protons, a Protonize gives {data.maxBoost.multiplier} times more, as much as if you held {data.maxBoost.multiplier ** 2} times
	more atoms.
</p>
<ol>
	<li><strong>During the run</strong>, keep your points on Atoms.</li>
	<li><strong>Just before you Protonize</strong>, move them all to Protons. Moving them is free and instant.</li>
	<li><strong>After it</strong>, your generators are gone and the points with them. Place the new ones as levels come back.</li>
</ol>
<Shot
	alt="The Currency Boosts window with points placed on Atoms, Protons and Electrons"
	caption="Points can be moved at any time, for free."
	name="currency-boosts"
/>
<p>The Boost Dump skill ({data.boostDump}) turns this into one tap per currency. You will use it before every reset.</p>
