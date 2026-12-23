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
	The first Ionize opens a sky around the Earth. You rediscover it in the order astronomers did, from the Moon to colliding neutron stars, and <strong
		>nothing here ever resets</strong
	>. Everything you find makes <Cur name="Starlight" /> and strengthens the rest of the game.
</p>

<Facts
	facts={[
		{ icon: 'ionize', label: 'opens the sky', value: 'First Ionize' },
		{ icon: 'planet', label: 'to discover', value: `${data.toFind} objects` },
		{ icon: 'telescope', label: 'to research', value: `${data.instruments.length} instruments` },
		{ icon: 'starlight', label: 'Starlight per Ionize', value: `+${data.ionizePercent}%` },
	]}
/>

<Shot
	alt="The Solar System seen from above the Earth, with the discovered planets along the bottom"
	caption="The planets you discovered line up at the bottom, the next step sits above them."
	eager
	name="cosmos"
/>

<h2 id="observe">Observing</h2>
<p>
	Each observation costs {data.observeSeconds} seconds of your current atom production, so it never becomes out of reach.
</p>
<ol>
	<li>Follow the arrow at the edge of the screen until the signal comes into view.</li>
	<li>Zoom in if you don't see it: after the naked eye objects, signals are too faint for a wide view.</li>
	<li>Drag the sky to keep the signal in the middle of the eyepiece until its ring is full.</li>
</ol>
<p>The ring empties slowly while the signal is out, but you can't fail: take the time you need. Only stopping loses the atoms you paid.</p>

<h2 id="aperture">Aperture and instruments</h2>
<p>
	If the next object is too faint, widen the Aperture. The first level costs {data.apertureCost} Starlight, and each one takes {data.apertureSeconds} seconds and shows fainter
	objects. When the instrument is at its limit, research the next one. They come one after the other, one research at a time:
</p>
<DataTable columns={['Instrument', 'Year', 'Price', 'Research', 'What it brings']} rows={data.instruments} />
<Callout>
	<p>
		<strong>The Spectroscope is the one to aim for.</strong> It opens the <a href="/guide/periodic-table">Periodic Table</a>, and some of the objects you already have start to
		shine Red, Green or Blue Light on you every second.
	</p>
</Callout>

<h2 id="spend">What to spend Starlight on</h2>
<ol>
	<li><strong>The first study level</strong> of each object you find. It pays for itself so fast that you reach the next object sooner.</li>
	<li><strong>The next object</strong>, with the Aperture level or the instrument it needs. Each one gives more than any before it.</li>
	<li><strong>The same study level everywhere</strong>, while the next instrument is far away.</li>
</ol>
<p>
	A study adds the base Starlight of the object once more and strengthens its boost. It takes {data.studySeconds} seconds, one at a time. The first level of any object pays for
	itself just as fast, then the price climbs quickly:
</p>
<DataTable columns={['Study', 'Pays for itself in', 'Starlight of the object', 'A 3% boost becomes']} rows={data.studies} />
<p>Those times are before the bonus of your Ionizes, which makes them shorter.</p>

<h2 id="starlight">More Starlight</h2>
<Ways
	ways={[
		{
			icon: 'ionize',
			text: `Each Ionize adds ${data.ionizePercent}% Starlight forever. It also pays a flash worth about ${data.flashMinutes} minutes of income, and much more if your reactor went well past the line.`,
			title: 'Ionize again',
		},
		{
			icon: 'star',
			text: `A new light flares every ${data.guestMinutes} minutes while you look at the sky. Tap it within ${data.guestLife} seconds for ${data.guestReward} seconds of income.`,
			title: 'Catch guest stars',
		},
		{
			icon: 'click',
			text: `Open an object and tap it: a tap pays ${data.tapSeconds} seconds of income. At ${data.tapTiers} taps, the object radiates ${data.tapPercent}% more for good. Moons and rings can't be tapped.`,
			title: 'Tap the objects',
		},
		{
			icon: 'currencyBoost',
			text: `Each boost point placed on Starlight adds 10%, up to ${data.boostPoints} points.`,
			title: 'Use your boost points',
		},
	]}
/>

<h2 id="objects">Every object and its boost</h2>
<p>
	In the order you find them, with the boost each adds and the Starlight it gives per second. Every study level adds both once more. Some also shine Light, once you own the
	Spectroscope.
</p>
<div class="my-5 grid gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
	{#each data.objects as { boost, id, instrument, light, name, picture, ringed, starlight, unlocks } (id)}
		<div class="flex gap-3.5">
			<div aria-hidden="true" class="relative grid size-12 shrink-0 place-items-center">
				{#if id === 'sun'}
					<!-- Its map holds shader data, not colors. -->
					<span class="size-11 rounded-full bg-[radial-gradient(circle,#fff6d0,#ffd257_55%,#f08a1c)]"></span>
				{:else}
					<img
						alt=""
						class={['rounded-full bg-black object-cover', ringed ? 'size-7' : 'size-11', id === 'mira' && 'object-right']}
						height="44"
						loading="lazy"
						src={picture}
						width="44"
					/>
					<!-- The maps are flat, the shadow turns them into globes. -->
					<span class={['absolute rounded-full shadow-[inset_-5px_-4px_9px_rgb(0_0_0/0.75)]', ringed ? 'size-7' : 'size-11']}></span>
				{/if}
				{#if ringed}
					<svg class="absolute inset-0 size-full" fill="none" viewBox="0 0 48 48">
						<ellipse cx="24" cy="24" rx="22" ry="6" stroke="#d8d2c4" stroke-opacity="0.85" stroke-width="2" transform="rotate({id === 'uranus_rings' ? 80 : -20} 24 24)" />
					</svg>
				{/if}
			</div>
			<div class="min-w-0 text-sm leading-snug">
				<h3 class="text-base font-semibold text-white">{name}</h3>
				<div class="font-medium text-white/90">{boost}</div>
				<div class="text-white/50">{starlight} Starlight, {instrument}</div>
				{#if light}
					<div class="text-white/50">Shines {light} Light</div>
				{/if}
				{#if unlocks}
					<div class="text-white/50">In the Table: {unlocks}</div>
				{/if}
			</div>
		</div>
	{/each}
</div>

<h2 id="next">Where Starlight goes next</h2>
<p>
	Don't expect to run out of uses. Starlight also buys forges and studies in <a href="/guide/periodic-table">the Periodic Table</a>, then parts of the ship and whole colonies in
	<a href="/guide/interstellar">Interstellar</a>, where every world you survey adds its own Starlight to the sky's.
</p>
<Callout kind="warning">
	<p>
		<strong>Start a long research before you close the game.</strong> With the Offline Progress skill, research continues at full speed while you are away, but the sky only
		earns 10% of its Starlight. Without the skill, nothing moves.
	</p>
</Callout>
