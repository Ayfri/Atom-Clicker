<script lang="ts">
	import type { PageProps } from './$types';
	import Callout from '#components/guide/Callout.svelte';
	import Cur from '#components/guide/Cur.svelte';
	import DataTable from '#components/guide/DataTable.svelte';
	import Facts from '#components/guide/Facts.svelte';
	import Shot from '#components/guide/Shot.svelte';

	let { data }: PageProps = $props();
</script>

<p>
	Once Aluminium and Titanium are identified in <a href="/guide/periodic-table">the Periodic Table</a>, a shipyard opens near the Earth. You build a starship, fly to real nearby
	stars and settle there. Flights and construction continue while the game is closed, and nothing here ever resets.
</p>

<Facts
	facts={[
		{ icon: 'generator', label: 'in the ship', value: `${data.partsCount} parts` },
		{ icon: 'playTime', label: 'for the first flight', value: `${data.firstFlightHours} hours` },
		{ icon: 'colonists', label: 'for each colony', value: `${data.colonists} Colonists` },
		{ icon: 'star', label: 'on the map', value: `${data.starCount} stars` },
	]}
/>

<Shot alt="The finished Orion starship above the Earth, with the ship panel open" caption="The finished Orion, ready to leave." eager name="starship" />

<h2 id="ship">Building the ship</h2>
<p>
	Each part asks for elements you identified, then for a price. Hold a part to pay it, or tap to pay a tenth. You can pay in several times, and in any order your elements
	allow.
</p>
<DataTable columns={['Part', 'Elements to identify', 'Price']} rows={data.parts} />
<p>
	One more part isn't bought: the star charts. After the telescope, measure {data.charts} stars from the sky, the same way you observe objects, but for free.
</p>
<Callout>
	<p>
		<strong>Elements and Light hold most ships back.</strong> Keep every forge of the Periodic Table busy, and keep breaking colored photons in
		<a href="/guide/prism">the Prism</a>: four parts ask for billions of <Cur name="Red Light" />. The Pulse units are the only part paid in <Cur name="Decay Events" />.
	</p>
</Callout>

<h2 id="first-flight">The first flight</h2>
<Shot alt="The star map around the Sun with the stars in reach" caption="Bright stars are safe, the others are too harsh for the bare hull." name="star-map" />
<p>
	Orion reaches {data.orionReach} light-years. The four closest stars are too harsh for it without a shield, so your first destination is <strong>Tau Ceti</strong> or
	<strong>Epsilon Indi</strong>.
</p>
<DataTable columns={['Star', 'Distance', 'Kind of star', 'Shield needed', 'Flight with Orion']} rows={data.targets} />
<p>Three upgrades of the Atom Realm save time, and you keep them forever. They don't change what has already started, so before you leave:</p>
<ol>
	<li>Buy the levels of <strong>Drive Tuning</strong> you can afford, from {data.driveTuning.price}: {data.driveTuning.effect}.</li>
	<li>Then <strong>Pulse Yield</strong>, from {data.pulseYield.price}: {data.pulseYield.effect}.</li>
	<li>Start the flight before you go to sleep.</li>
	<li>Buy <strong>Prefab Modules</strong> while you wait, from {data.prefab.price}: colony pieces build in half the time.</li>
</ol>
<p>Only new stars take that long. Going back to the Earth or to a star with a colony takes {data.hopSeconds} seconds.</p>

<h2 id="colony">Founding a colony</h2>
<Shot alt="The Tau Ceti system with a colony and signals left to find" caption="A colony at Tau Ceti, with new signals to visit." name="colony" />
<p>
	On arrival, found a colony and build its pieces one after the other, {data.pieceMinutes} minutes each: {data.pieces}. Each costs more than the one before.
</p>
<p>
	A whole colony costs {data.colonyPrices.first} <Cur name="Starlight" /> for each of the first three, then {data.colonyPrices.fourth} for the fourth, {data.colonyPrices.fifth} for
	the fifth, and so on. A finished one pays {data.colonists} <Cur name="Colonists" /> and counts as one System. From the fourth on, its worlds also count less:
	{data.fourthWeight}% for the fourth, then a little less each time.
</p>

<h2 id="survey">Scanning and surveying</h2>
<ol>
	<li>
		The orbital station starts a scan that finds the planets and the inner belt. A signal shows its direction within {data.sweepMinutes} minutes, then its exact place. Large and
		close worlds come first.
	</li>
	<li>Send the ship there, a trip of {data.tripMinutes} minutes, then hold to survey the world. It pays Colonists once, then Starlight and boosts forever.</li>
	<li>With the Comms mast built and everything from the first scan surveyed, launch the deep scan for moons, asteroids, the outer belt and comets.</li>
	<li>Study the worlds you surveyed to raise what they give, like the objects of <a href="/guide/cosmos">the Cosmos</a>.</li>
</ol>
<p>What a world gives depends on its kind:</p>
<DataTable columns={['World', 'Colonists', 'Starlight', 'Boost', 'Generator it feeds']} rows={data.worlds} />
<p>
	Each world boosts one stat, by the amount above at each level: clicks, generators, XP, Red Light, Electrons, Protons, photon value or Stability Field capacity. Planets and
	moons also raise one of the six smallest generators.
</p>

<h2 id="stars">Choosing the next stars</h2>
<p>
	After the ship's {data.charts} charts, measure more stars from the map. You can measure any star within {data.chartRange} light-years of the Sun or of a finished colony. The
	price grows with the square of the distance, so a new colony makes its neighbors cheaper.
</p>
<p>
	Three Sun-like stars are one flight away from Tau Ceti or Epsilon Indi and need no shield. With their price in Starlight once both have a colony: {data.nextStars}.
</p>

<h2 id="shields">Shields</h2>
<p>Each shield opens a new kind of star:</p>
<DataTable columns={['Shield', 'Opens', 'Element', 'Price']} rows={data.shields} />
<ol>
	<li>Identify its element.</li>
	<li>
		Pass its test: hold <a href="/guide/reactor">the reactor</a> at <strong>{data.shieldCpm} CPM for {data.shieldHold} seconds</strong> with the game open.
	</li>
	<li>Pay it in Colonists.</li>
</ol>
<p>
	The rods the reactor starts with stop at {data.steelCpm} CPM, even with every upgrade. Identifying Lead opens better ones, bought in order in the reactor and kept
	through every Ionize:
</p>
<DataTable columns={['Control rods', 'Elements to identify', 'Price', 'Highest output']} rows={data.rods} />
<Callout kind="warning">
	<p>
		<strong>Only {data.topRods} rods can pass a shield test</strong>, and only with Coolant Pumps, Fusion Ignition and Blue Coolant at or near their last level. Don't spend
		Electrons on a test before that.
	</p>
</Callout>

<h2 id="daedalus">The Daedalus drive</h2>
<p>
	Survey a gas giant, then buy Daedalus for {data.daedalus.price} Colonists. It reaches {data.daedalus.reach} light-years instead of {data.orionReach} and flies
	{data.daedalus.times} times faster. It is worth saving for before the later shields: with the bare hull, Orion can only settle
	{data.orionStars} stars, and Daedalus {data.daedalus.stars}.
</p>

<h2 id="skills">Automation from your colonies</h2>
<p>Finished colonies open the last skills of the tree, paid in Decay Events:</p>
<DataTable columns={['Skill', 'Systems', 'Price', 'What it does']} rows={data.skills} />
<p>The autopilots only start something new while the game is open, and some things stay in your hands:</p>
<ul>
	<li><strong>Measuring stars.</strong> The Ship Autopilot stops when every star you measured has a colony. Measure a few ahead.</li>
	<li><strong>Ionizing.</strong> The Reactor Autopilot holds the line with the Electrons you have, but you press the button.</li>
	<li><strong>Saving Starlight.</strong> The System Autopilot spends it on the next piece as soon as it can. Turn it off to save for studies.</li>
</ul>
