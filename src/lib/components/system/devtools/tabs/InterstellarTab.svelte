<script lang="ts">
	import { CurrenciesTypes } from '#data/currencies.js';
	import { bodyStudyCost } from '#data/cosmos.js';
	import { ELEMENTS } from '#data/elements.js';
	import { HINTS } from '#data/hints.js';
	import { ROD_MATERIALS } from '#data/rods.js';
	import { SKILL_UPGRADES, SYSTEM_SKILLS } from '#data/skillTree.js';
	import { NEARBY_STARS, STARS_BY_ID } from '#data/stars.js';
	import { CHARTS_NAME, CHARTS_PART, COLONY_PIECES, flightLabel, PAID_PARTS, PART_IDS, SHIELD_HOLD_MS, SHIELD_IDS, SHIELDS } from '#data/starship.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
	import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { statsConfig } from '#helpers/stats.js';
	import {
		backToSol,
		completeSystem,
		cosmosDev,
		finishPiece,
		finishStudy,
		finishTrip,
		landNow,
		launchShip,
		locateSignals,
		measureAll,
		ownDrive,
		ownShield,
		parkAt,
		readyShip,
		replayChart,
		rescanColony,
		setRods,
		settleFrontier,
		surveyLocated,
		unlockShipyard,
	} from '#lib/cosmos/devTools.svelte.js';
	import { formatDuration, formatNumber } from '#lib/utils.js';
	import LevelList from '../LevelList.svelte';
	import NumberInput from '../NumberInput.svelte';
	import Section from '../Section.svelte';
	import { btn, btnAccent, btnDanger, field, setCurrency } from '../shared.svelte.js';
	import ToggleGrid from '../ToggleGrid.svelte';

	/** Body studies have no cap in the game, the list needs one for its max button. */
	const STUDY_MAX = 30;
	const HINT_SCOPES = ['ship', 'map', 'system'] as const;
	const colonySkills = SYSTEM_SKILLS.map(({ id, systems }) => ({
		description: `${SKILL_UPGRADES[id].description}. Needs ${systems} settled System${systems > 1 ? 's' : ''}, ${formatNumber(SKILL_UPGRADES[id].cost.amount)} Decay events`,
		id,
		label: SKILL_UPGRADES[id].name,
		name: SKILL_UPGRADES[id].name,
	}));
	const colonySkillIds = new Set(SYSTEM_SKILLS.map(({ id }) => id));

	const now = $derived(gameManager.tickTime);
	const starName = (id: string) => STARS_BY_ID[id].name;

	let picked = $state<string>();
	const destinations = $derived(galaxyManager.frontier.filter(id => id !== galaxyManager.location));
	const target = $derived(picked !== undefined && destinations.includes(picked) ? picked : (destinations[0] ?? 'sol'));

	const shipBuilt = $derived(PART_IDS.filter(id => galaxyManager.progress[id] === 1).length);
	const nextPart = $derived(PART_IDS.find(id => galaxyManager.progress[id] < 1));
	const colony = $derived(galaxyManager.colonies.find(({ star }) => star === galaxyManager.location));
	const scan = $derived(galaxyManager.scan(now));
	const system = $derived(galaxyManager.currentSystem);
	const pieceBuilding = $derived(colony?.pieces.some(({ at, ms }) => at + ms > now) ?? false);
	const systemDone = $derived.by(() => {
		const progress = galaxyManager.systemProgress(galaxyManager.location);
		return !!progress?.settled && progress.surveyed === progress.bodies && galaxyManager.sunFound.includes(galaxyManager.location);
	});

	const where = $derived.by(() => {
		const { body, flight, location, trip, visiting } = galaxyManager;
		if (flight) return `flying to ${starName(flight.to)}, ${formatDuration(Math.max(0, flight.arrivesAt - now))} left`;
		const place = visiting === null ? 'at Sol' : `at ${starName(location)}`;
		if (trip && system) return `${place}, trip to ${system.bodies[trip.to].name}, ${formatDuration(Math.max(0, trip.arrivesAt - now))} left`;
		return body !== null && system ? `${place}, on ${system.bodies[body].name}` : place;
	});

	const readouts = $derived([
		['Ship', `${shipBuilt} / ${PART_IDS.length} parts, ${galaxyManager.charts.length} charts${nextPart ? `, next ${nextPart === 'charts' ? CHARTS_NAME : PAID_PARTS[nextPart].name}` : ''}`],
		['Where', where],
		['Drive', `${galaxyManager.drive.name}, reach ${galaxyManager.drive.reach} ly, ${galaxyManager.charts.length - galaxyManager.shipCharts} stars measured from the map`],
		['Systems', `${galaxyManager.systems} settled / ${galaxyManager.colonies.length} founded`],
		['Frontier', galaxyManager.frontier.filter(id => id !== 'sol').map(starName).join(', ') || 'none'],
		['Kinds', galaxyManager.supportedKinds.join(', ')],
		['Flight ×', galaxyManager.timeFactor('flight_time').toFixed(3)],
		['Piece', formatDuration(galaxyManager.pieceTime())],
	]);

	const colonyReadout = $derived.by(() => {
		if (!system || galaxyManager.visiting === null) return null;
		const surveyed = galaxyManager.surveyed[galaxyManager.location]?.length ?? 0;
		const pieces = colony ? `${galaxyManager.colonyBuilt(galaxyManager.location, now)} / ${COLONY_PIECES.length} pieces${colony.settled ? ', settled' : ''}` : 'no colony';
		const passes = ([1, 2] as const).map(pass => {
			const start = galaxyManager.passStart(galaxyManager.location, pass);
			return start === null ? 'off' : now < start ? `in ${formatDuration(start - now)}` : 'on';
		});
		return [
			['Colony', pieces],
			['Bodies', `${surveyed} / ${system.bodies.length} surveyed, ${scan.located.length} located, ${scan.detected.length} detected`],
			['Passes', `1 ${passes[0]} · 2 ${passes[1]}${galaxyManager.deepScanReady(galaxyManager.location, now) ? ', deep scan ready' : ''}`],
			['Sun', galaxyManager.sunFound.includes(galaxyManager.location) ? 'found' : 'not found'],
		];
	});

	const studyItems = $derived(
		galaxyManager.surveyedBodies.map(body => ({
			description: (level: number) => `${body.kind} · ${body.archetype} · next level ${formatNumber(bodyStudyCost(body, level))} Starlight`,
			id: body.id,
			maxLevel: STUDY_MAX,
			name: body.name,
		})),
	);

	function buildNextPart() {
		if (!nextPart) return;
		if (!galaxyManager.unlocked) unlockShipyard();
		if (nextPart === 'charts') {
			if (galaxyManager.nextChart) galaxyManager.chart(galaxyManager.nextChart);
			return;
		}
		const { price } = PAID_PARTS[nextPart];
		currenciesManager.add(price.currency, price.amount);
		galaxyManager.pourPart(nextPart, 1);
	}

	/** Pays the next piece's Starlight, waiting out the one before it first. */
	function buyPiece() {
		if (!colony) galaxyManager.foundColony(now);
		finishPiece();
		const piece = COLONY_PIECES[galaxyManager.colonies.find(({ star }) => star === galaxyManager.location)?.pieces.length ?? COLONY_PIECES.length];
		if (!piece) return;
		currenciesManager.add(piece.price.currency, piece.price.amount);
		galaxyManager.buildPiece(gameManager.clock());
	}

	function flyAndLand() {
		if (launchShip(target)) landNow();
	}

	const setColonySkills = (ids: string[]) => (gameManager.skillUpgrades = [...gameManager.skillUpgrades.filter(id => !colonySkillIds.has(id)), ...ids]);
	const elementName = (z: number) => ELEMENTS.find(element => element.z === z)?.symbol ?? String(z);
</script>

<Section title="Interstellar">
	{#snippet actions()}
		<button class={btn} disabled={!galaxyManager.unlocked} onclick={() => realmManager.openShip()}>Shipyard</button>
		<button class={btnAccent} disabled={galaxyManager.charts.length === 0} onclick={() => realmManager.openMap()}>Map</button>
	{/snippet}
	<div class="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-xs text-white/70">
		<span>Colonists</span>
		<NumberInput label="Colonists" onCommit={value => setCurrency(CurrenciesTypes.COLONISTS, Math.max(0, value))} value={currenciesManager.getAmount(CurrenciesTypes.COLONISTS)} />
		<span>Starlight</span>
		<NumberInput label="Starlight" onCommit={value => setCurrency(CurrenciesTypes.STARLIGHT, Math.max(0, value))} value={currenciesManager.getAmount(CurrenciesTypes.STARLIGHT)} />
		{#each readouts as [label, value] (label)}
			<span class="text-white/45">{label}</span>
			<span class="truncate font-mono text-white/70" title={value}>{value}</span>
		{/each}
	</div>
	<div class="mt-3 flex flex-wrap gap-1.5">
		<button class={btnAccent} onclick={settleFrontier} title="Readies the ship, then founds, builds, scans and surveys every star the ship can reach, and finds the Sun there">
			Settle the frontier
		</button>
		{#each HINT_SCOPES as scope (scope)}
			<button class={btn} onclick={() => gameManager.tutorialManager.forget(`${scope}:`)}>Replay {HINTS.filter(hint => hint.realm === scope).length} {scope} hints</button>
		{/each}
		<button class={btnDanger} onclick={() => galaxyManager.loadState(structuredClone(statsConfig.galaxy.defaultValue))}>Reset galaxy</button>
	</div>
	{#if !galaxyManager.unlocked}
		<p class="mt-2 text-[12px] text-white/35">The shipyard opens once Aluminium and Titanium are identified, Unlock below identifies them.</p>
	{/if}
</Section>

<Section title="Shipyard">
	<div class="flex flex-wrap gap-1.5">
		<button class={btn} onclick={unlockShipyard} title="Identifies the elements of every part and grants twice the price of each">Unlock</button>
		<button class={btn} disabled={!nextPart || (nextPart === 'charts' && galaxyManager.progress[CHARTS_PART] < 1)} onclick={buildNextPart} title="Pays the next part, or measures the next chart star">
			Build next part
		</button>
		<button class={btnAccent} disabled={galaxyManager.shipReady} onclick={readyShip} title="Builds every part and measures every star">Ready ship</button>
		<button
			class={btn}
			disabled={galaxyManager.progress[CHARTS_PART] < 1 || !galaxyManager.nextChart}
			onclick={() => galaxyManager.nextChart && galaxyManager.chart(galaxyManager.nextChart)}
			title="Measures the next chart target without the reticle"
		>
			Chart a star
		</button>
		<button class={btn} disabled={!cosmosDev.chart || galaxyManager.charts.length === 0} onclick={replayChart} title="Forgets the last measured star and observes it again, from the home or the ship view">
			Replay measure
		</button>
		<button class={btn} onclick={() => (galaxyManager.introSeen = false)}>Replay intro</button>
		<button class={btn} disabled={galaxyManager.drives.includes('daedalus')} onclick={() => ownDrive('daedalus')} title="Fits Daedalus without a gas giant or Colonists">Fit Daedalus</button>
		<button class={btn} disabled={!NEARBY_STARS.some(({ id }) => galaxyManager.measurable(id))} onclick={measureAll} title="Measures every star within range of Sol and the settled colonies, for free">
			Measure all in range
		</button>
	</div>
</Section>

<Section title="Flight">
	<div class="flex flex-wrap items-center gap-1.5">
		<select aria-label="Destination" class="{field} w-auto" disabled={destinations.length === 0} onchange={e => (picked = e.currentTarget.value)} value={target}>
			{#each destinations as id (id)}
				<option class="bg-accent-950" value={id}>
					{starName(id)}, {flightLabel(galaxyManager.flightTime(id))}{galaxyManager.reachable.includes(id) ? '' : ', out of reach'}
				</option>
			{/each}
		</select>
		<button class={btn} disabled={!galaxyManager.canLaunch(target)} onclick={() => launchShip(target)} title="Launches for real, the flight runs on the clock">Launch</button>
		<button class={btn} disabled={!galaxyManager.canLaunch(target)} onclick={flyAndLand} title="Launches and lands at once, with the arrival run and toast">Fly and land</button>
		<button class={btn} disabled={!galaxyManager.frontier.includes(target)} onclick={() => parkAt(target)} title="Parks the ship there without a flight, no toast">Park there</button>
	</div>
	<div class="mt-2 flex flex-wrap gap-1.5">
		<button class={btn} disabled={!galaxyManager.flight} onclick={landNow} title="Ends the flight now, with the landing run and toast">Land now</button>
		<button class={btn} disabled={galaxyManager.location === 'sol' && !galaxyManager.flight} onclick={backToSol}>Back to Sol</button>
		<button class={btn} disabled={!cosmosDev.hyperspace} onclick={() => cosmosDev.hyperspace?.('depart')} title="Open the star map first">Replay hyperspace</button>
		<button class={btn} disabled={!cosmosDev.hyperspace} onclick={() => cosmosDev.hyperspace?.('arrive')} title="Open the star map first">Replay arrival</button>
		<button class={btn} disabled={!cosmosDev.zoomOut || galaxyManager.charts.length === 0} onclick={() => cosmosDev.zoomOut?.()} title="From the Sol scene, needs a measured star">
			Replay zoom to map
		</button>
	</div>
</Section>

<Section title="Colony">
	{#if colonyReadout}
		<div class="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-xs text-white/70">
			{#each colonyReadout as [label, value] (label)}
				<span class="text-white/45">{label}</span>
				<span class="truncate font-mono text-white/70" title={value}>{value}</span>
			{/each}
		</div>
		<div class="mt-3 flex flex-wrap gap-1.5">
			<button class={btnAccent} disabled={systemDone} onclick={completeSystem} title="Founds, builds, runs both passes, surveys every body and finds the Sun">
				Complete system
			</button>
			<button class={btn} disabled={!!colony} onclick={() => galaxyManager.foundColony(now)}>Found colony</button>
			<button class={btn} disabled={(colony?.pieces.length ?? 0) === COLONY_PIECES.length} onclick={buyPiece} title="Grants and pays the next piece's Starlight, after finishing the one under way">
				Buy next piece
			</button>
			<button class={btn} disabled={!pieceBuilding} onclick={finishPiece} title="Ends the piece under way, the scanner moves on with it">Finish piece</button>
			<button class={btn} disabled={scan.detected.length === 0} onclick={locateSignals} title="Moves the colony's clock until every body of the started passes is located">
				Locate signals
			</button>
			<button class={btn} disabled={scan.located.length === 0} onclick={surveyLocated} title="Surveys every located body without the trips">Survey located</button>
			<button class={btn} disabled={!galaxyManager.deepScanReady(galaxyManager.location, now)} onclick={() => galaxyManager.startDeepScan(now)}>Launch deep scan</button>
			<button class={btn} disabled={!galaxyManager.trip} onclick={finishTrip} title="Ends the trip between two bodies now">Finish trip</button>
			<button
				class={btn}
				disabled={galaxyManager.body === null || galaxyManager.trip !== null}
				onclick={() => galaxyManager.body !== null && galaxyManager.survey(galaxyManager.body)}
				title="Surveys the body the ship stands on without the hold"
			>
				Survey here
			</button>
			<button class={btn} disabled={!colony || galaxyManager.sunFound.includes(galaxyManager.location)} onclick={() => galaxyManager.findSun(galaxyManager.location)}>Find the Sun</button>
		</div>
		<div class="mt-2 flex flex-wrap gap-1.5">
			<button class={btn} disabled={colony?.pieces.length !== COLONY_PIECES.length} onclick={rescanColony} title="Forgets the surveys here and replays pass 1 from now">Rescan</button>
			<button class={btn} disabled={!cosmosDev.system} onclick={() => cosmosDev.system?.observeSun()} title="Flies to the ship's parking spot and looks for the Sun">Colony sky</button>
			<button class={btn} disabled={!cosmosDev.system} onclick={() => cosmosDev.system?.setPieces([1, 1, 1, 1])} title="Shows the station and the base fully built, until the scene reads the colony again">
				Show outposts
			</button>
		</div>
	{:else}
		<p class="text-xs text-white/35">Park the ship at another star for the colony tools.</p>
	{/if}
</Section>

<Section collapsed title="Body studies">
	{#if galaxyManager.studying}
		<div class="mb-2 flex items-center justify-between gap-2 text-xs text-white/70">
			<span class="truncate font-mono">studying {galaxyManager.surveyedBodies.find(({ id }) => id === galaxyManager.studying?.id)?.name}</span>
			<button class={btn} onclick={finishStudy}>Finish study</button>
		</div>
	{/if}
	{#if studyItems.length > 0}
		<LevelList items={studyItems} levels={galaxyManager.studies} onChange={levels => (galaxyManager.studies = Object.fromEntries(Object.entries(levels).filter(([, level]) => level > 0)))} />
	{:else}
		<p class="text-xs text-white/35">No body surveyed yet.</p>
	{/if}
</Section>

<Section title="Shields and rods">
	<div class="flex flex-col gap-1.5 text-xs text-white/70">
		{#each SHIELD_IDS as id (id)}
			{const shield = SHIELDS[id]}
			{const state = $derived(
				galaxyManager.shields.includes(id) ? 'owned'
				: galaxyManager.tested.includes(id) ? 'tested'
				: galaxyManager.testing === id ? `testing, ${formatDuration(galaxyManager.heldMs)} / ${formatDuration(SHIELD_HOLD_MS)}`
				: 'untested',
			)}
			<div class="flex items-center justify-between gap-2">
				<span class="truncate">
					{shield.name} <span class="font-mono text-white/45">{elementName(shield.element)} · {formatNumber(shield.cpm)} CPM · {shield.colonists} Colonists · {state}</span>
				</span>
				<button class={btn} disabled={galaxyManager.shields.includes(id)} onclick={() => ownShield(id)} title="Identifies its element, passes the reactor test and buys it">Own</button>
			</div>
		{/each}
		<div class="mt-1 flex flex-wrap items-center gap-1.5">
			<span class="mr-1 text-white/45">Rods</span>
			{#each ROD_MATERIALS as material, tier (material.id)}
				<button class={tier === radiationManager.rods ? btnAccent : btn} onclick={() => setRods(tier)} title="{formatNumber(radiationManager.steelCap * material.cap)} CPM cap">{material.name}</button>
			{/each}
		</div>
		<p class="font-mono text-white/45">core {formatNumber(radiationManager.currentCpm)} / cap {formatNumber(radiationManager.maxCpm)} CPM · {periodicManager.identified.length} elements</p>
	</div>
</Section>

<Section collapsed title="Colony skills">
	<ToggleGrid items={colonySkills} onChange={setColonySkills} owned={gameManager.skillUpgrades.filter(id => colonySkillIds.has(id))} />
</Section>
