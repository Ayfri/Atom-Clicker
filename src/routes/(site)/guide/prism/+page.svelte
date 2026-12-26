<script lang="ts">
	import type { PageProps } from './$types';
	import Callout from '#components/guide/Callout.svelte';
	import Cur from '#components/guide/Cur.svelte';
	import DataTable from '#components/guide/DataTable.svelte';
	import Facts from '#components/guide/Facts.svelte';
	import Shot from '#components/guide/Shot.svelte';
	import Ways from '#components/guide/Ways.svelte';

	let { data }: PageProps = $props();

	const UPGRADE_COLUMNS = ['Upgrade', 'First price', 'All levels', 'Levels', 'Fully upgraded'];
</script>

<p>
	After your first Ionize, colored photons join the circles of the <a href="/guide/photon-realm">Photon Realm</a>. Break them for Light. No reset ever takes your Light, your
	spectrum levels or your Prism upgrades, and the whole late game asks for more of it.
</p>

<Facts
	facts={[
		{ icon: 'ionize', label: 'opens the Prism', value: 'First Ionize' },
		{ icon: 'photon', label: 'between two colored photons', value: `${data.spawnSeconds} s` },
		{ icon: 'trendingUp', label: 'highest spectrum per color', value: String(data.maxSpectrum) },
		{ icon: 'whiteLight', label: 'for one White Light', value: `${data.whiteRecipe} of each color` },
	]}
/>

<Shot
	alt="Red, green and blue photons among the purple circles, with the Prism upgrades on the right"
	caption="Red triangles, green diamonds and blue hexagons, with the Prism tab open."
	eager
	name="prism"
/>

<h2 id="colors">The three colors</h2>
<p>
	A colored photon takes several taps. The thick ring around it shows its health, the thin outer one the time it has left. At the start a new one appears every
	{data.spawnSeconds} seconds in a random color, and up to {data.maxOnScreen} stay on screen.
</p>
<DataTable columns={['Photon', 'Health', 'On screen for', 'Light']} rows={data.colors} />
<p>When several are on screen, take them in this order:</p>
<Ways
	ordered
	ways={[
		{ icon: 'greenLight', text: 'It keeps moving and disappears first, but a few taps are enough.', title: 'Green' },
		{ icon: 'blueLight', text: 'Breaking it pays nothing yet: it splits into two halves that fly apart, and each half holds the Light. Follow them.', title: 'Blue' },
		{ icon: 'redLight', text: 'It never moves and stays the longest, so it can wait. It has the most health and pays the most Light.', title: 'Red' },
	]}
/>
<p>A photon that runs out of time pays nothing, even if it was almost broken. Finish one before you start the next.</p>

<h2 id="spectrum">Spectrum levels</h2>
<p>
	Every {data.breaksPerLevel} photons broken in a color raise its spectrum, up to {data.maxSpectrum}. Each level adds {data.hpGrowth}% health but {data.lightGrowth}% Light, so
	pushing a color always pays, as long as you can still break it in time.
</p>
<DataTable columns={['Spectrum', 'Photons broken', 'Red health', 'Green health', 'Blue health', 'Light']} rows={data.spectrum} />

<h2 id="order">What to buy first</h2>
<ol>
	<li><strong>Focused Red, Green and Blue</strong>, until each photon breaks in a few taps.</li>
	<li><strong>Prism Frequency</strong> for more photons, and <strong>Prism Persistence</strong> to have the time to break them.</li>
	<li><strong>Yield</strong> in the color you miss the most.</li>
	<li><strong>Prism Autofocus</strong>, so the photon auto-clicker does more of the work.</li>
	<li>After three Ionizes, <strong>Chromatic Lens</strong> in the Atom Realm: each level, paid in <Cur name="Protons" />, doubles your damage to colored photons.</li>
</ol>

<h2 id="upgrades">Prism upgrades</h2>
<p>
	Most upgrades are paid in one color. The last six open at spectrum {data.boostSpectrum} and help the rest of the game: <Cur name="Red Light" /> raises your production and clicks,
	<Cur name="Green Light" /> the gains of Protonize and Electronize, and <Cur name="Blue Light" /> the reactor.
</p>
<DataTable columns={UPGRADE_COLUMNS} rows={data.single} />
<p>
	<strong>Buy Blue Coolant whenever your next Ionize is out of reach.</strong> The line rises with each Ionize, and once Coolant Pumps and Fusion Ignition are full, Blue Coolant is
	what lifts <a href="/guide/reactor">the reactor cap</a>.
</p>
<p>The next ones cost the listed price in Red, in Green and in Blue at the same time, so your weakest color decides when you can buy them:</p>
<DataTable columns={['Upgrade', 'First price, of each', 'All levels, of each', 'Levels', 'Fully upgraded']} rows={data.mixed} />
<p>Prism Tuning only shows up once the <a href="/guide/periodic-table">Periodic Table</a> is open. It makes elements cheaper to read.</p>

<h2 id="white">White Light</h2>
<p>
	The Recombine button turns {data.whiteRecipe} Light of each color into one <Cur name="White Light" />. It pays for four strong upgrades. Start with
	<strong>Full Spectrum</strong>, since it raises the three colors you make White Light from.
</p>
<DataTable columns={UPGRADE_COLUMNS} rows={data.white} />
<Callout kind="warning">
	<p>
		<strong>Recombining can't be undone, and it converts everything it can at once.</strong> If you are saving a color for an upgrade, an element or a ship part, buy it before you
		recombine.
	</p>
</Callout>

<h2 id="ionize">More Light from each Ionize</h2>
<p>
	Every Ionize adds half of the base amount to the Light you earn from photons, with a bonus on top at some counts. So the way to more Light also goes through the reactor.
</p>
<DataTable columns={['Ionizes', 'Light from photons']} rows={data.ionizes} />

<h2 id="passive">Light without tapping</h2>
<Ways
	ways={[
		{
			icon: 'speed',
			text: `It also hits colored photons, for ${data.autoDamage}% of the damage of a tap. Prism Autofocus brings it up to a full tap.`,
			title: 'The photon auto-clicker',
		},
		{ icon: 'radiation', text: 'A running reactor glows with a little Blue Light, more when its output is close to the cap.', title: 'The reactor' },
		{ icon: 'telescope', text: 'With the Spectroscope, some objects of the Cosmos shine Light on you every second.', title: 'The sky' },
		{ icon: 'decayEvent', text: `Each element you identify pays back the Light it cost over ${data.lampDays} days, and never stops.`, title: 'The elements' },
	]}
/>

<h2 id="uses">What to keep Light for</h2>
<p>
	The Prism is only the first shop. Later, Light identifies the elements of <a href="/guide/periodic-table">the Periodic Table</a>, buys better control rods for the reactor
	and pays most parts of the <a href="/guide/interstellar">starship</a>. Those prices reach billions, so raise your income early.
</p>
