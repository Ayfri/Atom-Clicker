<script lang="ts">
	import type { PageProps } from './$types';
	import Callout from '#components/guide/Callout.svelte';
	import Cur from '#components/guide/Cur.svelte';
	import DataTable from '#components/guide/DataTable.svelte';
	import Facts from '#components/guide/Facts.svelte';
	import Ways from '#components/guide/Ways.svelte';

	let { data }: PageProps = $props();
</script>

<p>
	You can play all of Atom Clicker without an account. Signing in is free and adds cloud saves, the leaderboard, Quarks and the shared Collider. Nothing in the game is sold for
	real money.
</p>

<Facts
	facts={[
		{ icon: 'playTime', label: 'saves in your browser', value: 'Every second' },
		{ icon: 'globe', label: 'saves to the cloud', value: 'Every 30 s' },
		{ icon: 'offline', label: 'offline, at first', value: 'Up to 6 hours' },
		{ icon: 'milestone', label: 'for Quarks', value: `${data.dailyQuests} quests a day` },
	]}
/>

<h2 id="saves">Your save</h2>
<p>
	The game saves by itself every second and when you leave the page. That save belongs to one browser on one device. Another browser, another device, or the game embedded on
	another site like itch.io each start with their own.
</p>
<Callout kind="warning">
	<p>
		<strong>Clearing the site data of your browser erases your save.</strong> A private window forgets it as soon as you close it. If you care about your progress, sign in:
		the cloud keeps a copy.
	</p>
</Callout>
<p>If a save ever can't be read, the game keeps a backup of it and lets you load your cloud save instead.</p>

<h2 id="account">What an account adds</h2>
<Ways
	ways={[
		{ icon: 'globe', text: 'A copy of your save that follows you to any device.', title: 'Cloud saves' },
		{ icon: 'trophy', text: 'A place among the other players, and a public profile.', title: 'The leaderboard' },
		{ icon: 'quark', text: 'A currency tied to your account, for boosts, themes and banners.', title: 'Quarks' },
		{
			icon: 'collider',
			text: `Send one particle a minute into a machine shared by every player. Each ${data.colliderStep} particles add ${data.colliderPercent}% production for all who unlocked it.`,
			title: 'The Collider',
		},
	]}
/>
<p>
	You sign in with Google, Discord or X, there is no password to create. Your username, picture, level and atoms are then visible on the leaderboard. Playing first and signing in
	later is fine, you keep your progress.
</p>

<h2 id="cloud">Cloud saves</h2>
<p>
	Once you are signed in, your progress is uploaded every 30 seconds and when you close the tab. You can turn this off in the settings, under Cloud Save. To continue on another
	device:
</p>
<ol>
	<li>Open the game there and sign in with the same account.</li>
	<li>Open the settings, then Cloud Save.</li>
	<li>Compare the two saves: play time, level and currencies. The one ahead is marked <strong>More progress</strong>.</li>
	<li>Press <strong>Load from cloud</strong>.</li>
</ol>

<h3 class="mt-6 mb-2 text-lg font-semibold text-white">When two devices disagree</h3>
<p>
	If the cloud save changed on another device, the game doesn't overwrite it. It pauses the uploads and waits for you to choose in Cloud Save: <strong>Load from cloud</strong>
	keeps the other device's progress, <strong>Save to cloud</strong> keeps this one's. The save you don't pick is lost, and two saves can't be merged.
</p>
<Callout>
	<p>
		<strong>Play in one tab on one device at a time.</strong> Close the game on your computer before you continue on your phone, and you will never have to choose.
	</p>
</Callout>

<h2 id="offline">While you are away</h2>
<p>
	Nothing happens while the game is closed until you own the Offline Progress skill ({data.offline}, in <a href="/guide/skill-tree">the Skill Tree</a>). With it, you earn 10% of
	your production for up to 6 hours, and a summary greets you when you come back. Time past the limit is lost, and your automations stop. These raise the limit, then keep the
	automations going:
</p>
<DataTable columns={['Upgrade', 'Price', 'Effect']} rows={data.offlineUpgrades} />
<p>
	The automations run 120 times slower than with the game open, so they help over a night, not over a few minutes. The Offline Caps cost <Cur name="Atoms" />, so
	<strong>Protonize and the bigger resets take them back</strong>. If you reset just before the night, buy them again before you close the game.
</p>
<p>
	Achievements, Higgs Bosons and resets need the game open. So does <a href="/guide/reactor">the reactor</a> when you hold the line for Ionize.
</p>

<h2 id="app">Install the game</h2>
<p>
	You can install Atom Clicker as an app on a computer or a phone, from the settings. It opens in its own window and your progress comes along. Production is
	<strong>{data.appPercent}% higher</strong> while you play in it, and signed-in players get {data.appQuarks} Quarks the first time.
</p>
<ul>
	<li>In Chrome or Edge, use the Install button of the settings.</li>
	<li>In Firefox on a computer, click Add tab to taskbar at the end of the address bar.</li>
	<li>In Safari on a Mac, choose File, then Add to Dock.</li>
	<li>On an iPhone or iPad, open the Share menu, then Add to Home Screen.</li>
</ul>
<p>The bonus only counts in the app window, not in a browser tab.</p>

<h2 id="quarks">Quarks and daily quests</h2>
<p><Cur name="Quarks" /> belong to your account, so no reset touches them, not even starting over. You can't buy them. There are four ways to get some:</p>
<Ways
	ways={[
		{
			icon: 'milestone',
			text: `${data.dailyQuests} quests a day, new at midnight UTC, for one Quark each. They ask for simple things like earning atoms, buying generators or catching power-ups.`,
			title: 'Daily quests',
		},
		{
			icon: 'trophy',
			text: `${data.achievementQuarks} Quark for each achievement, once. Open the achievements and claim them, they don't pay by themselves.`,
			title: 'Achievements',
		},
		{ icon: 'higgsBoson', text: 'Each Higgs Boson you catch has a small chance to give one.', title: 'Higgs Bosons' },
		{ icon: 'rocket', text: `${data.appQuarks} Quarks the first time you play from the installed app.`, title: 'The app' },
	]}
/>
<p>Quests start over every day, so claim the finished ones before midnight UTC. The shop sells these boosts:</p>
<DataTable columns={['Item', 'Quarks', 'Effect']} rows={data.shop} />
<p>
	<strong>Boosts are refunded in full at any time</strong>, so try them freely and swap them when your needs change. Themes and banners, {data.cosmetics} Quarks each, can't be
	refunded and only change how things look.
</p>

<h2 id="leaderboard">The leaderboard</h2>
<p>
	The <a href="/leaderboard">leaderboard</a> ranks players by the most atoms they reached. In the game, its button appears after 25 generators or your first Protonize. Your score
	is sent by itself while you play signed in.
</p>
<p>
	The server checks each score against the rules of the game, so a modified save stays off the board. Your best score stays even if you Protonize or start over.
</p>

<h2 id="reset">Starting over</h2>
<p>
	Cloud Save in the settings also has a Hard reset, which wipes all progress on the device. You keep your account, your Quarks and your best score. You never need it to
	progress: the resets of the game, like <a href="/guide/protonize">Protonize</a>, are something else and make you stronger.
</p>
<Callout kind="warning">
	<p>
		<strong>A hard reset also replaces your cloud save within 30 seconds</strong> if cloud saves are on. Turn them off first if you want to keep the old one.
	</p>
</Callout>

<h2 id="help">Need help?</h2>
<p>Ask on <a href="https://discord.ayfri.com">Discord</a>, or use the Feedback button at the bottom of the game to report a bug.</p>
