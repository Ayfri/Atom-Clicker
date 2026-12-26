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
		{ icon: 'proton', label: 'protons to open it', value: data.threshold },
		{ icon: 'electron', label: 'before bonuses, for 10 times the protons', value: '+1 Electron' },
		{ icon: 'generator', label: 'electrons for the nine automatic buyers', value: String(data.autoBuyers) },
		{ icon: 'playTime', label: 'of play to the first one', value: '4 to 6 h' },
	]);

	const checklist = $derived<GuideWay[]>([
		{ icon: 'skillTreeMaster', text: 'Any skill paid in Atoms or Protons is yours for good, both currencies are about to go.', title: 'Buy the skills you can afford' },
		{
			icon: 'proton',
			text: 'Whatever you hold above the last step you reached adds nothing to the gain. Turn it into permanent upgrades.',
			title: 'Spend the spare Protons',
		},
		{
			icon: 'photon',
			text: 'Electron Amplifier and Electron Overdrive raise this very gain. They only show while you hold some Electrons, so check from your second Electronize.',
			title: 'Visit the Photon Realm',
		},
		{
			icon: 'currencyBoost',
			text: `Put up to ${data.maxBoostPoints} points on Electrons in the Boosts menu, for up to x${data.first.boost}. They would be lost in the reset anyway.`,
			title: 'Move your boost points last',
		},
	]);
</script>

<p>
	Electronize is the second reset. It opens at <strong>{data.threshold} Protons</strong> and also empties your <Cur name="Protons" />. In return you get
	<Cur name="Electrons" />, which pay for the automations that make the rest of the game comfortable.
</p>

<Facts {facts} />

<Shot
	alt="The Electronize window with the Electrons gained, what resets and what stays"
	caption="Proton upgrades, photons, skills and the reactor are all kept."
	eager
	name="electronize"
/>

<h2 id="keep">What resets, what stays</h2>
<ul>
	<li>
		<strong>Resets:</strong> everything a <a href="/guide/protonize#keep">Protonize</a> resets, plus your Protons and the count of Protonizes that feeds upgrades like Protonize
		Master.
	</li>
	<li>
		<strong>Stays:</strong> Electrons, every upgrade paid in Protons or Electrons, skills, achievements, and your <Cur name="Photons" /> with all their upgrades.
	</li>
</ul>
<p>So it hurts less than it sounds. You keep all your multipliers, and you usually climb back to where you were much faster than the first time.</p>

<h2 id="gain">How many Electrons you get</h2>
<p>Before any bonus you get one Electron at the threshold, and one more each time your Protons are multiplied by ten.</p>
<DataTable columns={['Electrons', 'Protons needed']} rows={data.gains} />
<p>
	The first steps are the good ones: {data.nextStep} Protons doubles the gain of {data.threshold}, but the step after that only adds half as much again, and the next one a third.
	So past the first two or three steps, <strong>Electronize and start again</strong> rather than wait. After that, go as soon as the gain matches your last one: the "five times" advice
	of Protonize would slow you down here. Proton gains grow very fast at this point, so don't be surprised if a single Protonize
	carries you several steps past the line.
</p>
<Callout>
	<p>
		<strong>Only full steps count.</strong> With {data.spare.held} Protons you get the same Electrons as with {data.threshold}. So buy {data.spare.name} for {data.spare
			.price} first: you keep it forever, and it doubles what you are about to receive.
	</p>
</Callout>

<h2 id="raise">How to raise the gain</h2>
<p>Bonuses do far more than waiting, because they multiply the whole gain and each other. The first ones are cheap:</p>
<DataTable columns={['Upgrade', 'First price', 'What it does']} rows={data.raising} />
<p>
	For example, with exactly {data.threshold} Protons, Electron Harvester and {data.maxBoostPoints} boost points on Electrons, your first Electronize gives {data.first.gain}
	Electrons instead of 1. That already pays for the first {data.first.buyers} automatic buyers.
</p>
<p>
	Electron Residue is far away but stronger than it reads: it counts the Protonizes since your last Electronize, and all the other bonuses multiply what it adds.
</p>

<h2 id="before">Just before you press it</h2>
<Ways ordered ways={checklist} />

<h2 id="spend">What to buy with Electrons</h2>
<ol>
	<li>
		<strong>Auto Molecule</strong> ({data.autoMolecule}) and the automatic buyers after it. They come in order and get you to the Black Hole for {data.autoBuyers} Electrons.
	</li>
	<li><strong>Auto Upgrade</strong> ({data.autoUpgrade}): with it, a run mostly plays itself.</li>
	<li>
		<strong>The Radiation Realm</strong> ({data.radiationRealm}), the way to the next reset. It burns Electrons as fuel, so read
		<a href="/guide/reactor">the reactor chapter</a> first.
	</li>
	<li>
		<strong>{data.retention.name}</strong> ({data.retention.price}): your generators survive Protonize, which makes each run start at full speed. It is a long-term goal.
	</li>
</ol>
<p>Here are the purchases worth knowing, from the cheapest:</p>
<DataTable columns={['Skill or upgrade', 'Price', 'What it does']} rows={data.shopping} />
<p>
	Each automatic buyer also has a Faster Auto upgrade for a few Electrons more. All the prices are in <a href="/guide/skill-tree#automation">Skill Tree and automation</a>.
</p>
<Callout kind="warning">
	<p>
		Auto Upgrade also spends Protons and Electrons. While you save for the Radiation Realm or for {data.retention.name}, or climb back to {data.threshold} Protons, turn it off.
	</p>
</Callout>
<p>Everything bought with Electrons is kept forever, except the upgrades of the reactor, which the third reset takes back.</p>

<h2 id="expect">What to expect</h2>
<p>
	The first one comes after 4 to 6 hours of play without long breaks, the second 1 to 4 hours later. Start your new run by turning on the Auto button of each generator you
	unlocked, then go collect some photons while they work. From there your pace depends on the <a href="/guide/reactor">reactor</a>, which multiplies all your production.
</p>
