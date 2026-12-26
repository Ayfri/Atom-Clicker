<script lang="ts">
	import type { PageProps } from './$types';
	import Callout from '#components/guide/Callout.svelte';
	import Cur from '#components/guide/Cur.svelte';
	import DataTable from '#components/guide/DataTable.svelte';
	import Facts from '#components/guide/Facts.svelte';
	import Shot from '#components/guide/Shot.svelte';
	import Ways from '#components/guide/Ways.svelte';
	import Brand from '#components/icons/Brand.svelte';
	import type { GuideFact, GuideWay } from '#lib/types/guide.js';

	let { data }: PageProps = $props();

	/** The oldest versions Tailwind supports, `app.html` warns the older ones. */
	const BROWSERS = [
		{ brand: 'chrome', name: 'Chrome', version: '111' },
		{ brand: 'edge', name: 'Edge', version: '111' },
		{ brand: 'firefox', name: 'Firefox', version: '128' },
		{ brand: 'safari', name: 'Safari', version: '16.4' },
	] as const;

	const facts = $derived<GuideFact[]>([
		{ icon: 'generator', label: 'generators to unlock', value: String(data.generators.length) },
		{ icon: 'trendingUp', label: 'price of each extra copy', value: `+${data.costGrowth}%` },
		{ icon: 'level', label: 'copies for one level', value: String(data.level.every) },
		{ icon: 'higgsBoson', label: 'between two Higgs Bosons', value: `${data.higgsMinutes[0]} to ${data.higgsMinutes[1]} min` },
		{ icon: 'playTime', label: 'to the first reset', value: 'About 1 h 10' },
	]);

	const clicking = $derived<GuideWay[]>([
		{
			icon: 'click',
			text: 'Click Power and Click Value make each click bigger. They matter in the first minutes, then generators leave them behind.',
			title: 'Bigger clicks',
		},
		{
			icon: 'trendingUp',
			text: `Global Click Power adds a share of your production to every click, up to ${data.clickShare}% with all its levels. This is what keeps clicking useful later.`,
			title: 'Clicks that follow your production',
		},
		{
			icon: 'speed',
			text: 'Click Mastery adds 10% to all production for every 100 clicks of the run. Automatic clicks count too, once you have them.',
			title: 'Clicks that boost generators',
		},
		{
			icon: 'atom',
			text: 'Every finger counts on a phone or a tablet, so tap with several at once.',
			title: 'Use more fingers',
		},
	]);
</script>

<p>
	You start with a single atom. Click it, and put the <Cur name="Atoms" /> you earn into generators: they make atoms on their own, and they soon make far more
	than your clicks.
</p>

<Facts {facts} />

<Shot
	alt="The Atom Realm with upgrades on the left, the atom in the middle and generators on the right"
	caption="About an hour in: upgrades on the left, the atom in the middle, generators on the right."
	eager
	name="atom-realm"
/>

<h2 id="start">Your first minutes</h2>
<ol>
	<li><strong>Click {data.molecule.price} times</strong> and buy a Molecule. The upgrades panel opens right after it.</li>
	<li>
		<strong>Keep buying Molecules</strong> until the next one costs about {data.crystal.price} atoms, then get your first Crystal: it makes {data.crystal.times} times
		more than one Molecule.
	</li>
	<li><strong>Buy the cheap upgrades</strong> between two generators. A generator Boost doubles everything you already own of that type.</li>
	<li><strong>Save {data.unlockLevels}</strong> for Unlock Levels, the first skill of the <a href="/guide/skill-tree">Skill Tree</a>. Count on about half an hour.</li>
</ol>
<p>The line at the top of the screen always names your next goal. Tap it to go there.</p>

<h2 id="generators">Generators</h2>
<p>
	There are nine. The next one waits at the bottom of the list as "???" with its price, and shows its name once you can afford it. Prices below are for the first
	copy, and production is what one copy makes before any upgrade.
</p>
<DataTable columns={['Generator', 'First price', 'Atoms per second', `First ${data.level.every} together`]} rows={data.generators} />

<p>
	Every copy costs {data.costGrowth}% more than the last, so the best buy keeps moving. To compare two generators, divide the price by what one more copy makes: the
	smaller result pays for itself sooner. For example, your {data.molecule.count + 1}th Molecule costs {data.molecule.next} atoms, about the price of a first Crystal that
	makes {data.crystal.times} times more. That is the moment to switch.
</p>
<p>
	The panel helps you: each row shows its share of your total production, and after ten purchases the x5, x25 and Max buttons appear. Max spends everything you have
	on one generator, so check first that no good upgrade is within reach.
</p>

<h2 id="levels">Generator levels</h2>
<p>
	Copies of the same generator help each other. Over every {data.level.every} copies, the production of each one doubles little by little. The last of the {data.level
		.every} also gives the generator a level, worth x{data.level.multiplier}. So at level 1, every copy makes {data.level.total} times what your very first one did.
</p>
<p>
	Level 1 brings more than that: the generator's Multiplier upgrade opens and doubles it again, its Level Mastery upgrade starts to count, and you get a point for the
	<a href="/guide/protonize#boosts">Boosts menu</a> that opens after your first reset.
</p>
<Callout>
	<p>
		<strong>When a generator is close to {data.level.every}, finish it</strong>, even if another one looks like a better buy. The level and the Multiplier upgrade together
		are worth x{data.level.multiplier * 2} on everything it makes.
	</p>
</Callout>

<h2 id="upgrades">Upgrades</h2>
<p>
	Upgrades multiply what you already have, so buy them as soon as you can afford them, starting with the generators that make the largest share. The Buy all button takes
	everything affordable, cheapest first. Beyond the Boost of each generator, these are the ones to look for in your first run:
</p>
<DataTable columns={['Upgrade', 'Price', 'What it does']} rows={data.firstUpgrades} />
<p>Level Boost and Level Mastery only show up once you own the Unlock Levels skill.</p>
<p>
	Generator Boosts stop at level 5 in your first run, and the panel says "More levels after your next Protonize". Nothing is broken: each of your first
	<a href="/guide/protonize">Protonizes</a> opens more of them.
</p>

<h2 id="clicking">Is clicking still worth it?</h2>
<p>Yes, as long as you buy the upgrades that go with it. They do different things:</p>
<Ways ways={clicking} />

<h2 id="higgs">The Higgs Boson</h2>
<p>
	Every {data.higgsMinutes[0]} to {data.higgsMinutes[1]} minutes a golden particle appears in the Atom Realm. Click it before it is gone, after 30 seconds: you keep one
	<Cur name="Higgs Boson" />, a currency for later, and start one of these boosts at random.
</p>
<DataTable columns={['Boost', 'Production', 'Lasts', 'Worth']} rows={data.powerUps} />
<p>
	"Worth" is the extra production you get, counted in seconds of your normal income: a boost is a nice bonus, but the particle itself is the real prize. Two different
	boosts multiply each other. The same boost caught twice only starts again.
</p>
<Callout kind="warning">
	<p>The particle only shows in the Atom Realm. When you have other realms to visit later, come back here regularly or you will miss it.</p>
</Callout>

<h2 id="mistakes">Common mistakes</h2>
<ul>
	<li><strong>Saving for the next generator while ignoring upgrades.</strong> An upgrade that doubles your best generator usually costs less.</li>
	<li>
		<strong>Forgetting older generators.</strong> Their copies become cheap once a bigger one opens, and a level gives the same boost point on a Molecule as on a Black
		Hole.
	</li>
	<li>
		<strong>Closing the game too early.</strong> Nothing is produced while you are away until you own the Offline Progress skill, see
		<a href="/guide/skill-tree#idle">idle play</a>.
	</li>
</ul>
<Callout>
	<p>
		Installing the game as an app, from the Install tab of the settings, gives +{data.appBonus}% production for as long as you play in it. Saves are covered in
		<a href="/guide/saves-and-account">Saves, account and Quarks</a>.
	</p>
</Callout>

<h2 id="next">What to aim for</h2>
<p>
	With Unlock Levels you gain experience from every atom you earn, which feeds the level upgrades above. Then look toward {data.protonize} atoms: that is where
	<a href="/guide/protonize">Protonize</a>, the first reset, opens. It takes a little over an hour if you stay around, longer in short sessions.
</p>

<h2 id="requirements">What you need to play</h2>
<p>The game runs in the browser of a phone, a tablet or a computer, with nothing to install. These are the oldest versions it supports:</p>
<div class="my-6 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
	{#each BROWSERS as { brand, name, version } (brand)}
		<div class="flex items-center gap-3">
			<Brand class="shrink-0 text-accent-300" name={brand} size={32} />
			<span class="flex flex-col">
				<span class="font-bold text-white">{name}</span>
				<span class="text-sm text-white/60">{version} or later</span>
			</span>
		</div>
	{/each}
</div>
<p>On an iPhone or iPad every browser follows the system, so what counts is iOS 16.4 or later.</p>
<p>Almost any recent device is fast enough. This is what we measured on about 1,000 devices of players:</p>
<DataTable
	columns={['Device', 'Playable', 'Smooth']}
	rows={[
		['Computer or Chromebook', '4 GB of memory, 2 cores', '8 GB of memory'],
		['Android phone or tablet', '4 GB of memory', '8 GB of memory'],
		['iPhone or iPad', 'iOS 16.4', 'iOS 18'],
	]}
/>
<p>If the picture stutters, check that hardware acceleration is turned on in your browser settings. Your production keeps its full speed even when the picture doesn't.</p>
