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

	const COLUMNS = ['Skill', 'Price', 'What it does'];

	const BRANCHES: GuideWay[] = [
		{ icon: 'photon', text: 'Purple, on the left. New places to play in, each with its own currency and upgrades.', title: 'Realms' },
		{ icon: 'click', text: 'Orange, at the bottom. Clicks, generators and upgrades that take care of themselves.', title: 'Automation' },
		{ icon: 'offline', text: 'Teal, on the right. Progress while you are away, and a bonus for leaving the game alone.', title: 'Idle play' },
		{ icon: 'currencyBoost', text: 'Blue, at the top. Tools for your boost points, Overdrive and the shared Collider.', title: 'Boosts' },
	];

	const facts = $derived<GuideFact[]>([
		{ icon: 'skillTreeMaster', label: 'skills before the late game', value: String(data.count) },
		{ icon: 'atom', label: 'atoms for the first one', value: data.unlockAmount },
		{ icon: 'shieldCheck', label: 'lost to a reset', value: 'None, ever' },
		{ icon: 'playTime', label: 'to the first skill', value: 'About 30 min' },
	]);
</script>

<p>
	Skills open new ways to play: a realm, an automation, progress while you are away. <strong>You pay for each one once and never lose it</strong>, whatever you
	reset later, so a skill you can afford is almost always worth it.
</p>

<Facts {facts} />

<Shot
	alt="The Skill Tree with Unlock Levels in the middle and branches in four colors around it"
	caption="Unlock Levels sits in the middle, each branch has its color."
	eager
	name="skill-tree"
/>

<h2 id="branches">The four branches</h2>
<p>Everything starts from Unlock Levels in the middle. A skill shows up once you own the one before it, and it reads "?????" until you unlock the currency it costs.</p>
<Ways ways={BRANCHES} />

<h2 id="order">A good buying order</h2>
<ol>
	<li><strong>Unlock Levels</strong> ({data.prices.unlockLevels}). You gain experience from atoms, and it opens every branch.</li>
	<li>
		<strong>Offline Progress</strong> ({data.prices.offline}). If you close the game often, buy it in your first run. If you never do, it can wait for the second.
	</li>
	<li>
		<strong>Auto Clicker</strong> ({data.prices.autoClicker}), over your first <a href="/guide/protonize">Protonizes</a>. One click per second is modest, but it leads to every
		other automation.
	</li>
	<li>
		<strong>Photon Realm</strong> ({data.prices.photonRealm}), as soon as you have the atoms. The earlier it runs, the more
		<Cur name="Photons" /> you collect.
	</li>
	<li><strong>Quantum Magnetism</strong> ({data.prices.magnetism}). It changes the Photon Realm from tapping circles to sweeping over them.</li>
	<li>
		<strong>Auto Molecule and the next ones</strong> (from {data.prices.autoMolecule}), with your first <Cur name="Electrons" />, then <strong>Auto Upgrade</strong>
		({data.prices.autoUpgrade}).
	</li>
	<li><strong>Radiation Realm</strong> ({data.prices.radiationRealm}), when your automations run on their own.</li>
</ol>
<p>The Stability Field, Overdrive and the Collider fit in between. They depend on how you play, and each has its section below.</p>

<h2 id="levels">What levels do</h2>
<p>
	Once you own Unlock Levels, every atom you earn gives a little experience. A level does nothing by itself: it feeds the Level Boost and Level Mastery upgrades, which
	raise all production for each level you have. Buy them in every run. Your level goes back to zero when you <a href="/guide/protonize">Protonize</a>, the skill stays.
</p>

<h2 id="automation">Automation</h2>
<DataTable columns={COLUMNS} rows={data.automation} />
<Callout kind="warning">
	<p>
		<strong>Buying the skill is not enough, every automation starts switched off.</strong> Turn on its Auto button: under the atom counter for the Auto Clicker, in the
		Upgrades panel for Auto Upgrade, and on each generator's row.
	</p>
</Callout>
<p>
	Auto Upgrade does better than its description: each time it fires, it buys every upgrade you can afford, the cheapest first, in <Cur name="Atoms" />,
	<Cur name="Protons" /> and <Cur name="Electrons" />. If you are saving Protons or Electrons for something, turn it off with its Auto button.
</p>

<h2 id="buyers">Automatic generator buyers</h2>
<p>
	Each generator has its own buyer. You unlock them in order, {data.autoBuyersTotal} Electrons for the nine, and each works on its own. A buyer purchases one copy
	every 30 seconds, and its Faster Auto upgrade cuts 5 seconds.
</p>
<DataTable columns={['Skill', 'Price', 'Faster Auto upgrade']} rows={data.autoBuyers} />
<p>
	One copy every 30 seconds gets slow in a long run. Much later, the Bulk Assembly upgrade of the <a href="/guide/photon-realm#upgrades">Photon Realm</a> makes them buy 5, 15, 50, then as
	many as you can afford.
</p>

<h2 id="realms">New realms</h2>
<DataTable columns={COLUMNS} rows={data.realms} />
<p>
	Quantum Magnetism also asks for one photon upgrade, any of them. The Radiation Realm needs the Photon Realm first. Read more on the
	<a href="/guide/photon-realm">Photon Realm</a> and the <a href="/guide/reactor">reactor</a>.
</p>

<h2 id="idle">Offline progress</h2>
<p>
	With Offline Progress, your generators keep working at 10% of their speed while the game is closed, for up to 6 hours. So a night away is worth about half an hour of
	play. The two other skills let your automations run too, 120 times slower than when you are here.
</p>
<DataTable columns={['Skill or upgrade', 'Price', 'What it does']} rows={data.offline} />
<p>
	The Offline Cap upgrades raise the 6 hours. They are regular Atom upgrades, so a Protonize takes them away: <strong>buy them again before a long break</strong>, time past the limit
	is lost.
</p>
<p>
	Automatic generator buyers don't follow a skill here: they work offline once you own the Offline Photons upgrade of the
	<a href="/guide/photon-realm#upgrades">Photon Realm</a>.
</p>

<h2 id="stability">The Stability Field</h2>
<p>
	It fills while you leave the atom alone, up to x2 production after 10 minutes. A click empties it at once, and so does catching a Higgs Boson. The Steady skills remove
	those limits one by one:
</p>
<DataTable columns={COLUMNS} rows={data.stability} />
<p>One limit always stays: the field gives nothing while a Higgs Boson boost is running, it comes back when the boost ends.</p>
<p>Three families of Proton upgrades make it stronger. Prices are for the first level:</p>
<DataTable columns={['Upgrade', 'First price', 'Levels', 'Each level']} rows={data.fieldUpgrades} />
<p>
	Temporal Expansion is the big one, with a catch: a first level turns x2 into x{data.expansion.max}, but the field then takes {data.expansion.minutes} minutes to fill instead
	of 10. Buy Field Coherence with it, and only go far if you really leave the game running.
</p>
<Callout kind="warning">
	<p>
		<strong>Your own Auto Clicker empties the field every second.</strong> Turning it off costs you more than the field brings, so leave the Stability Field
		({data.prices.stabilityField}) for later and buy it together with Steady Auto-clicker ({data.prices.steadyAutoClicker}).
	</p>
</Callout>
<p>
	The two Steady Photon skills ({data.prices.steadyPhotons} together) can wait. Clicking photons only empties the field once you own Field Overcharge, an upgrade paid in
	<Cur name="Excited Photons" />. Until then, they only serve to open Steady Catch. So a good order is:
</p>
<ol>
	<li><strong>Stability Field and Steady Auto-clicker</strong>, so the field and the Auto Clicker work together.</li>
	<li><strong>The first levels of Field Strength and Field Coherence.</strong> Bought sooner, they only slow down your first <a href="/guide/electronize">Electronize</a>.</li>
	<li><strong>Temporal Expansion</strong>, if you leave the game running for long stretches.</li>
	<li><strong>Steady Hands</strong>, if you like to click while the field is full.</li>
	<li><strong>The Steady Photon skills and Steady Catch</strong>, last.</li>
</ol>

<h2 id="boosts">Boosts, Overdrive and the Collider</h2>
<DataTable columns={COLUMNS} rows={data.boosts} />
<p>
	Boost Dump and Boost Balancer save you many taps in the <a href="/guide/protonize#boosts">Boosts menu</a>. Boost Dump ({data.prices.boostDump}) is worth it early, because you
	move your points before each reset. It also leads to the other three skills.
</p>
<p>
	Overdrive is what the <Cur name="Higgs Boson" /> is for. One generator costs {data.overdrivePerHour} of them per hour, and about {data.higgsPerHour} appear in an hour at first, so
	what you catch pays for one generator at a time. Put it on the one with the largest share.
</p>
<Callout kind="warning">
	<p>With the Offline Progress skill, Overdrive keeps spending Higgs Bosons while the game is closed. Turn it off before a long break.</p>
</Callout>
<p>
	The Collider is shared by every player: each injection counts for everybody, and the bonus only grows. You need an account to inject, see
	<a href="/guide/saves-and-account">Saves, account and Quarks</a>.
</p>
