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
		{ icon: 'electron', label: 'for the Radiation Realm', value: data.realm },
		{ icon: 'radiation', label: 'output cap before upgrades', value: `${data.bareCap} CPM` },
		{ icon: 'ionize', label: `held for ${data.holdSeconds} s, for the first Ionize`, value: `${data.line} CPM` },
		{ icon: 'trendingUp', label: 'production at that output', value: data.lineMultiplier },
		{ icon: 'playTime', label: 'of play to the first Ionize', value: '13 to 22 h' },
	]);

	const parts = $derived<GuideWay[]>([
		{
			icon: 'electron',
			text: `Each Electron you inject adds ${data.unitsPerElectron} u of fuel, and more fuel gives more output. You can't take it back.`,
			title: 'Fuel',
		},
		{
			icon: 'speed',
			text: 'Sets how hard the core runs. Twice the power gives twice the output, but burns the fuel four times faster.',
			title: 'The power lever',
		},
		{
			icon: 'radiation',
			text: `Limits the output, ${data.bareCap} CPM at first. The ring turns orange when you reach it: past it, more fuel and more power are wasted.`,
			title: 'The cap',
		},
		{
			icon: 'trendingUp',
			text: 'Every 50 CPM adds x1 to all your production. It is written in large at the top of the realm.',
			title: 'The multiplier',
		},
	]);
</script>

<p>
	The Radiation Realm costs <strong>{data.realm}</strong> and needs the <a href="/guide/photon-realm">Photon Realm</a> first. You feed <Cur name="Electrons" /> to a reactor, and its
	output, counted in CPM, multiplies all your production. It is also the way to Ionize, the third reset, and the step where most players get stuck.
</p>

<Facts {facts} />

<Shot
	alt="The reactor at its output cap, with the power lever and the reactor upgrades"
	caption="The orange ring means the output is at its cap: more power would only burn fuel."
	eager
	name="reactor"
/>

<h2 id="how">How the reactor works</h2>
<Ways ways={parts} />
<p>
	Here is the same core at three powers, with {data.example.mass} u of fuel ({data.example.electrons} Electrons) and no upgrade:
</p>
<DataTable columns={['Power', 'Output', 'Production', 'Fuel burnt (u/s)', 'Half the fuel gone in']} rows={data.example.rows} />
<p>
	So a lot of fuel at low power lasts much longer than a little fuel at full power, for the same output. The core loses a share of its fuel each second, not a fixed amount, which
	is why the output falls fast at first and then slower and slower.
</p>
<Callout>
	<p>
		<strong>Keep a few Electrons when you buy the realm.</strong> The core starts empty, and the list of reactor upgrades only opens once you reach 10 CPM. Ten Electrons at 100%
		power are enough.
	</p>
</Callout>

<h2 id="daily">Running it day to day</h2>
<p>
	Until you aim for Ionize, treat the reactor as a production boost. {data.breeder} adds fuel every second, for free. Once you own a level, a white line marked ∞ appears on
	the lever: at that power or below, the core never runs dry.
</p>
<ul>
	<li><strong>Playing actively:</strong> go above the ∞ line, enjoy the extra output, and inject again when it drops.</li>
	<li><strong>Leaving for a while:</strong> come back to the ∞ line. The core keeps burning while the game is closed, once you own Offline Progress.</li>
	<li>
		<strong>Saving fuel for later:</strong> pull the lever to Off. Nothing burns at 0% power, and {data.breeder} keeps filling the core as long as it is not empty.
	</li>
</ul>
<p>
	The Max output button, under the lever, finds a good setting for you, but read its tooltip. Without fuel regeneration it picks the lowest power that reaches the cap. With it, it may stop
	at the ∞ line, well under the cap.
</p>

<h2 id="upgrades">Reactor upgrades</h2>
<DataTable columns={['Upgrade', 'First price', 'First level', 'Levels', 'All levels']} rows={data.upgrades} />
<p>Buy them in this order:</p>
<ol>
	<li><strong>Isotopic Enrichment and Graphite Moderators</strong>, cheap, and they save fuel from the first level.</li>
	<li><strong>{data.breeder}</strong>, a few levels, so the core never empties.</li>
	<li><strong>Coolant Pumps</strong>, with almost everything you earn after that.</li>
	<li>
		<strong>Magnetic Confinement and Cherenkov Glow</strong>, last. They help your production but not the output, so they can wait until after your first Ionize.
	</li>
</ol>
<p>
	They all survive Protonize and <a href="/guide/electronize">Electronize</a>, and so does the fuel in the core, so you can build them up over several resets.
</p>

<h2 id="ionize">Reaching your first Ionize</h2>
<p>
	You need to hold <strong>{data.line} CPM for {data.holdSeconds} seconds in a row</strong>. If your output stops below that and the ring is orange, the cap is the reason, not the fuel:
	injecting more changes nothing. Here is a setup that works:
</p>
<DataTable columns={['Upgrade', 'Levels', 'Price in all', 'Why']} rows={data.plan.rows} />
<p>
	That is about {data.plan.total} Electrons, earned over several Electronizes. Coolant Pumps are nearly all of it, and they must reach <strong>level {data.plan.pumps}</strong> of {data
		.pumpLevels}: level {data.plan.pumps - 1} still stops at {data.plan.shortCap} CPM.
</p>
<ol>
	<li>Buy the upgrades above, the Coolant Pumps last.</li>
	<li>
		<strong>Fill the core to about {data.plan.mass} u.</strong> Inject a few Electrons, pull the lever to Off, and {data.plan.breederLevels} levels of {data.breeder} do the rest
		in {data.plan.fillMinutes} minutes. In a hurry, inject {data.plan.fuel} Electrons instead.
	</li>
	<li><strong>Push the lever to 100% yourself.</strong> Max output picks the lowest power that touches the cap, which leaves no margin.</li>
	<li>Keep the game open for {data.holdSeconds} seconds. Open the Ionize window to follow the count.</li>
</ol>
<Callout kind="warning">
	<p>
		<strong>Reaching the line is not enough, you need fuel to spare.</strong> With {data.plan.pumps} levels of pumps, the cap is exactly the line. If you only just touch it, the output
		falls under it a second later and the count starts again from zero. Extra fuel is hidden behind the cap and keeps you there while it burns. If the output starts to drop, inject more at
		once.
	</p>
</Callout>

<h2 id="stuck">When the count doesn't move</h2>
<ul>
	<li><strong>The ring is orange, under {data.line} CPM:</strong> the cap is too low. Only Coolant Pumps help.</li>
	<li><strong>The ring is not orange:</strong> not enough fuel or power. Push the lever to 100%, then inject.</li>
	<li><strong>The count keeps going back to zero:</strong> the output drops under the line for a moment. Inject more before you start.</li>
	<li><strong>You reloaded the page or left:</strong> the count is not saved, and it never moves while the game is closed.</li>
</ul>

<h2 id="before">Before you press Ionize</h2>
<p>
	Once the {data.holdSeconds} seconds are done, Ionize stays ready even if the output drops, as long as you don't reload the page. So take your time, because this reset goes deep:
</p>
<ul>
	<li>
		<strong>Resets:</strong> <Cur name="Atoms" />, generators, <Cur name="Protons" />, <Cur name="Photons" />, <Cur name="Excited Photons" />, Electrons, and the reactor with all
		its upgrades. Even Matter Retention doesn't save your generators here.
	</li>
	<li><strong>Stays:</strong> skills, achievements, photon upgrades, and everything bought with Protons or Electrons outside the reactor.</li>
</ul>
<Callout kind="warning">
	<p>
		<strong>Spend everything first.</strong> Put your Protons in Proton upgrades, your Photons and Excited Photons in their upgrades, and your last Electrons in permanent skills and
		upgrades. All of that is kept, the currencies are not.
	</p>
</Callout>
<p>
	Then enjoy it: it opens the largest part of the game, and nothing in it ever resets. You will come back to the reactor, since each Ionize raises the line of the next one by {data.step}
	CPM.
</p>

<h2 id="expect">What to expect</h2>
<p>
	This is the longest climb of the early game. If you play without long breaks, count on 7 to 15 hours between opening the reactor and your first Ionize. Don't wait in front of the core: each
	<a href="/guide/electronize#raise">bonus to your Electrons</a> shortens it more than anything you can do here.
</p>
