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

	const COLUMNS = ['Upgrade', 'First price', 'Levels', 'First level'];

	const facts = $derived<GuideFact[]>([
		{ icon: 'atom', label: 'atoms for the skill', value: data.realmAtoms },
		{ icon: 'photon', label: 'photons in one circle, at first', value: '1 to 10' },
		{ icon: 'speed', label: 'between two circles, at first', value: '2 s' },
		{ icon: 'excitedPhoton', label: 'circles are golden, at first', value: `1 in ${data.excitedOdds.base}` },
		{ icon: 'playTime', label: 'of play when it opens', value: '1 h to 2 h 30' },
	]);

	const collecting = $derived<GuideWay[]>([
		{ icon: 'click', text: 'Click or tap a circle. The thin ring around it shows the time it has left.', title: 'By hand' },
		{
			icon: 'magnet',
			text: `The Quantum Magnetism skill, at ${data.magnetism.price}, collects every circle your mouse passes over. On a phone, slide your finger across the field.`,
			title: 'By sweeping',
		},
		{
			icon: 'speed',
			text: 'The Photon Auto Clicker collects one circle every 5 seconds per level, and keeps going while you are in another realm.',
			title: 'Automatically',
		},
		{
			icon: 'offline',
			text: 'With Offline Photons, the auto-clicker also works while the game is closed, 120 times slower.',
			title: 'While you are away',
		},
	]);
</script>

<p>
	The Photon Realm is the first place outside the atom. It costs <strong>{data.realm}</strong> in the <a href="/guide/skill-tree">Skill Tree</a>. You catch circles there to
	earn <Cur name="Photons" />, and its upgrades raise your <Cur name="Protons" />, your <Cur name="Electrons" /> and your atoms.
</p>

<Facts {facts} />

<Shot
	alt="Purple photon circles floating in the Photon Realm, with golden ones among them"
	caption="A developed Photon Realm. Purple circles give Photons, the rare golden ones give Excited Photons."
	eager
	name="photon-realm"
/>

<h2 id="collect">Collecting photons</h2>
<p>
	A circle appears every 2 seconds at first and stays 5 seconds. <strong>Photons only come from the circles you collect</strong>: one that fades is lost, and nothing comes in
	by itself until you automate it.
</p>
<Ways ways={collecting} />
<p>
	If you catch every circle, the bare realm gives about {data.firstMinute} Photons a minute, so Quantum Magnetism is roughly {data.magnetism.minutes} minutes away, less with a few
	upgrades. It asks for one photon upgrade, which you will have long before.
</p>

<h2 id="upgrades">Which upgrades to buy</h2>
<p>
	<strong>Photon upgrades survive every reset</strong>, so nothing here is ever wasted. Make the realm pay first, then buy the boosts that help everywhere else:
</p>
<ol>
	<li><strong>One level of Photon Auto Clicker</strong>, if you only visit the realm: it works while you are elsewhere. If you stay here to collect, it can wait.</li>
	<li><strong>Faster Circles and Photon Value</strong>, side by side: they multiply each other.</li>
	<li><strong>More levels of Photon Auto Clicker</strong>, to catch the circles you miss.</li>
	<li><strong>Circle Duration</strong>, a few levels, while you still collect by hand.</li>
	<li>
		<strong>Photon Efficiency, then Photon Catalyst</strong>. They have a single level, but they count every photon upgrade level you own, so they keep growing with the cheap ones. Efficiency
		asks for three different photon upgrades.
	</li>
	<li><strong>The Proton and Electron boosts</strong>, for whichever reset comes next.</li>
	<li>
		<strong>Offline Photons</strong>, if you close the game often. The <a href="/guide/skill-tree#buyers">automatic generator buyers</a> need it too to work while the game is closed. It
		shows up once you own the Offline Progress skill.
	</li>
	<li><strong>Bulk Assembly</strong>, a long-term goal. It shows up with your first automatic buyer.</li>
</ol>
<p>Each level costs more than the last, the prices below are for the first one.</p>
<DataTable columns={COLUMNS} rows={data.upgrades} />
<Callout>
	<p>
		<strong>Take Faster Circles to the end.</strong> Each level cuts the same amount from a shorter and shorter wait, so the last ones are the strongest. At level {data
			.fasterCircles.levels} a circle appears every {data.fasterCircles.seconds} s, {data.fasterCircles.times} times more often than at the start, for {data.fasterCircles.total}
		Photons in all.
	</p>
</Callout>

<Callout kind="warning">
	<p>
		If a boost is missing from the list, check your balance. Proton and Electron boosts only show <strong>while you hold some</strong> of that currency: 5 Protons for Proton
		Overdrive, 10 Electrons for Electron Overdrive. Right after a reset or a big purchase they disappear, and come back later.
	</p>
</Callout>

<h2 id="excited">Excited Photons</h2>
<p>
	Golden circles give <Cur name="Excited Photons" />, usually one at a time, with their own list of upgrades. They are rare: 1 circle in {data.excitedOdds.base} at first,
	so do not worry if you see none in your first minutes.
</p>
<DataTable columns={COLUMNS} rows={data.excited} />
<p>
	<strong>Spend your first ones on Quantum Fluctuation</strong>, which costs a single Excited Photon and makes the next ones come sooner. Unstable Flux, paid in Photons, does the
	same. With Flux maxed, 1 circle in {data.excitedOdds.flux} is golden, and with both maxed 1 in {data.excitedOdds.full}. Faster Circles helps too, since more circles
	means more chances.
</p>
<Callout kind="warning">
	<p>
		<strong>The auto-clicker ignores golden circles</strong> until you buy Excited Targeting, at {data.targeting} Excited Photons. Before that, catch them yourself, first of all when
		several circles are on screen.
	</p>
</Callout>
<p>
	Be careful with Field Overcharge, at the end of the list: once you own it, collecting photons empties your
	<a href="/guide/skill-tree#stability">Stability Field</a>. Get the two Steady Photon skills before it.
</p>

<h2 id="routine">How to fit it in your game</h2>
<p>
	You don't have to live here. Sweep the field for a few minutes while your atoms grow, spend, and go back. Two moments are worth a visit: just after a reset, when the Atom Realm
	is slow, and before you <a href="/guide/protonize">Protonize</a> or <a href="/guide/electronize">Electronize</a>, to buy a boost to the gain first.
</p>
<p>Protonize and Electronize never touch your Photons. Points of the Boosts menu can go on Photons and Excited Photons too, while you collect.</p>
