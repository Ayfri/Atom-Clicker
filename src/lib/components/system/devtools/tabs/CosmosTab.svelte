<script lang="ts">
	import { CLICKABLE_OBJECTS, COSMOS_INSTRUMENTS, COSMOS_OBJECTS, formatMagnitude, studyCost } from '#data/cosmos.js';
	import { CurrenciesTypes } from '#data/currencies.js';
	import { ELEMENTS, FAMILIES } from '#data/elements.js';
	import { FORGED_BY, MAX_FORGES, SITES } from '#data/sites.js';
	import { STARS_BY_ID } from '#data/stars.js';
	import { CHARTS_NAME, CHARTS_PART, PAID_PARTS, PART_IDS } from '#data/starship.js';
	import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
	import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { statsConfig } from '#helpers/stats.js';
	import type { CosmosScene } from '#lib/cosmos/CosmosScene.svelte.js';
	import {
		backToSol,
		bakeCosmos,
		cosmosDev,
		cosmosWebGL,
		finishPiece,
		finishTrip,
		landNow,
		launchShip,
		readyShip,
		replayChart,
		setIdentified,
		showWorlds,
		startCosmosStartupBench,
		unlockShipyard,
		webglSwitch,
	} from '#lib/cosmos/devTools.svelte.js';
	import { formatDuration, formatNumber } from '#lib/utils.js';
	import { neutrino } from '#stores/neutrino.svelte.js';
	import { toastStore } from '#stores/toasts.svelte.js';
	import Switch from '#components/ui/Switch.svelte';
	import LevelList from '../LevelList.svelte';
	import NumberInput from '../NumberInput.svelte';
	import Section from '../Section.svelte';
	import { btn, btnAccent, setCurrency } from '../shared.svelte.js';
	import ToggleGrid from '../ToggleGrid.svelte';

	/** Studies have no cap in the game, the list needs one for its max button. */
	const STUDY_MAX = 100;
	const LIGHTS = [CurrenciesTypes.RED_LIGHT, CurrenciesTypes.GREEN_LIGHT, CurrenciesTypes.BLUE_LIGHT];

	const instruments = COSMOS_INSTRUMENTS.slice(1);
	const discoverable = COSMOS_OBJECTS.filter(object => !object.given).map(object => ({
		description: `${object.era.replaceAll('_', ' ')} · mag ${formatMagnitude(object.magnitude)} · ${object.boost.label} · ${formatNumber(object.starlight)} Starlight/s`,
		id: object.id,
		name: object.name,
	}));
	const studyItems = COSMOS_OBJECTS.map(object => ({
		description: (level: number) =>
			`${object.boost.label} ×${(1 + object.boost.amount * (level + 1)).toFixed(2)}, next level ${formatNumber(studyCost(object, level))} Starlight`,
		id: object.id,
		maxLevel: STUDY_MAX,
		name: object.name,
	}));

	const elementItems = ELEMENTS.map(element => ({
		description: `Z ${element.z} · ${FAMILIES[element.family].name} · forged by ${SITES[FORGED_BY[element.z]].short}`,
		group: FAMILIES[element.family].name,
		id: String(element.z),
		label: element.symbol,
		name: element.name,
	}));

	let benchRuns = $state(10);
	let benching = $state(false);
	let webgl = $state(webglSwitch());

	const next = $derived(cosmosManager.nextDiscovery);
	const timersLeft = $derived(Math.max(cosmosManager.wideningMs, cosmosManager.research?.leftMs ?? 0, cosmosManager.studying?.leftMs ?? 0));
	const readouts = $derived([
		['Starlight/s', formatNumber(cosmosManager.starlightPerSecond)],
		['Ionize ×', `x${cosmosManager.starlightMultiplier.toFixed(2)}`],
		['Instrument', cosmosManager.instrument.name],
		['Limit', `${formatMagnitude(cosmosManager.limit)} / ${formatMagnitude(cosmosManager.instrument.reach)}`],
		['Next', next ? `${next.name} (${formatMagnitude(next.magnitude)})${cosmosManager.canObserve ? ', observable' : ''}` : 'needs an instrument'],
		['Next Aperture', cosmosManager.apertureMaxed ? 'maxed' : formatNumber(cosmosManager.nextApertureCost)],
	]);

	const shipBuilt = $derived(PART_IDS.filter(id => galaxyManager.progress[id] === 1).length);
	const shipInProgress = $derived.by(() => {
		const id = PART_IDS.find(part => galaxyManager.progress[part] > 0 && galaxyManager.progress[part] < 1);
		return id && `${id === 'charts' ? CHARTS_NAME : PAID_PARTS[id].name} ${(galaxyManager.progress[id] * 100).toFixed(1)}%`;
	});

	const shipWhere = $derived.by(() => {
		const { flight, location } = galaxyManager;
		if (flight) return ` · in flight to ${STARS_BY_ID[flight.to].name}, ${formatDuration(Math.max(0, flight.arrivesAt - gameManager.tickTime))} left`;
		return location === 'sol' ? '' : ` · at ${STARS_BY_ID[location].name}`;
	});

	/** A piece of the colony at the ship's star is still building. */
	const pieceBuilding = $derived.by(() => {
		const piece = galaxyManager.colonies.find(({ star }) => star === galaxyManager.location)?.pieces.at(-1);
		return piece !== undefined && piece.at + piece.ms > gameManager.tickTime;
	});

	const focusedClickable = $derived(CLICKABLE_OBJECTS.some(object => object.id === cosmosDev.scene?.focused));

	function addClicks(count: number) {
		const id = cosmosDev.scene?.focused;
		if (id) for (let i = 0; i < count; i++) cosmosManager.click(id);
	}

	/** Keeps the data order, `nextDiscovery` walks the objects in it. */
	const setDiscovered = (ids: string[]) => (cosmosManager.discovered = COSMOS_OBJECTS.filter(object => ids.includes(object.id)).map(object => object.id));

	/** Owning an instrument means owning every one before it, the game buys them in order. */
	function setInstrument(index: number) {
		const owned = cosmosManager.instruments.length === index + 1 ? index : index + 1;
		cosmosManager.instruments = instruments.slice(0, owned).map(instrument => instrument.id);
		cosmosManager.research = null;
	}

	async function renderBench() {
		const scene = cosmosDev.scene;
		if (!scene) return;
		benching = true;
		try {
			console.log('Cosmos render bench', await scene.bench());
			toastStore.success({ duration: 2500, message: 'Results logged to the console.', title: 'Render bench' });
		} catch (error) {
			toastStore.error({ message: error instanceof Error ? error.message : String(error), title: 'Render bench' });
		} finally {
			benching = false;
		}
	}
</script>

<Section title="Cosmos">
	{#snippet actions()}
		<button class={btnAccent} disabled={!cosmosManager.unlocked} onclick={() => (realmManager.cosmosOpen = true)}>Open</button>
	{/snippet}
	<div class="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-xs text-white/70">
		<span>Ionizes</span>
		<NumberInput label="Ionizes" onCommit={value => (radiationManager.ionizes = Math.max(0, Math.round(value)))} value={radiationManager.ionizes} />
		<span>Starlight</span>
		<NumberInput label="Starlight" onCommit={value => setCurrency(CurrenciesTypes.STARLIGHT, Math.max(0, value))} value={currenciesManager.getAmount(CurrenciesTypes.STARLIGHT)} />
		<span>Aperture</span>
		<NumberInput
			label="Aperture"
			onCommit={value => {
				cosmosManager.aperture = Math.max(0, Math.round(value));
				cosmosManager.wideningMs = 0;
			}}
			value={cosmosManager.aperture}
		/>
		{#each readouts as [label, value] (label)}
			<span class="text-white/45">{label}</span>
			<span class="truncate font-mono text-white/70">{value}</span>
		{/each}
	</div>
	<div class="mt-3 flex flex-wrap gap-1.5">
		<button class={btn} disabled={!next} onclick={() => next && setDiscovered([...cosmosManager.discovered, next.id])}>Discover next</button>
		<button class={btn} disabled={timersLeft === 0} onclick={() => cosmosManager.advance(timersLeft)}>
			Finish timers{timersLeft > 0 ? ` (${formatDuration(timersLeft)})` : ''}
		</button>
		<button class={btn} disabled={!cosmosDev.scene} onclick={() => cosmosDev.scene?.spawnGuestStar()}>Guest star</button>
		<button class={btn} disabled={!focusedClickable} onclick={() => addClicks(100)} title="Taps the object the camera follows">+100 clicks</button>
	</div>
	{#if !cosmosManager.unlocked}
		<p class="mt-2 text-[12px] text-white/35">Locked until the first Ionize, set Ionizes to 1 to open it.</p>
	{/if}
</Section>

<Section title="Instruments">
	<div class="flex flex-col gap-1">
		{#each instruments as instrument, index (instrument.id)}
			{const owned = $derived(cosmosManager.instruments.includes(instrument.id))}
			{const building = $derived(cosmosManager.research?.id === instrument.id)}
			<button
				class="grid cursor-pointer grid-cols-[1fr_auto] items-center gap-2 rounded px-2 py-1 text-left text-xs transition-colors hover:bg-white/5 {owned ? 'text-white' : 'text-white/45'}"
				onclick={() => setInstrument(index)}
				title="{instrument.description} Click to own every instrument up to this one, click the last owned one to drop it."
			>
				<span class="truncate">
					<span class={owned ? 'text-accent-300' : 'text-white/40'}>{owned ? '●' : '○'}</span>
					{instrument.name} <span class="text-white/45">{instrument.year}</span>
				</span>
				<span class="font-mono text-[12px] text-white/40">
					{building ? `building, ${formatDuration(cosmosManager.research?.leftMs ?? 0)}` : `${formatNumber(instrument.cost)} · ${formatMagnitude(instrument.reach)}`}
				</span>
			</button>
		{/each}
	</div>
</Section>

<Section title="Discoveries">
	<ToggleGrid items={discoverable} onChange={setDiscovered} owned={cosmosManager.discovered} />
</Section>

<Section collapsed title="Studies">
	<LevelList
		items={studyItems}
		levels={cosmosManager.studies}
		onChange={levels => (cosmosManager.studies = Object.fromEntries(Object.entries(levels).filter(([, level]) => level > 0)))}
	/>
</Section>

<Section title="Periodic Table">
	{#snippet actions()}
		<button class={btnAccent} disabled={!periodicManager.unlocked} onclick={() => realmManager.openTable()}>Open</button>
	{/snippet}
	<div class="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-xs text-white/70">
		<span class="text-white/45">Identified</span>
		<span class="font-mono">{periodicManager.identified.length} / {periodicManager.forged.size} forged, {periodicManager.ready.length} ready</span>
		<span class="text-white/45">Decay events</span>
		<span class="font-mono">{formatNumber(periodicManager.decayEventsPerSecond)}/s</span>
		<span class="text-white/45">Neutrinos</span>
		<span class="font-mono">{periodicManager.neutrinos} caught</span>
		<span class="text-white/45">Forges</span>
		<span class="font-mono">{periodicManager.active.length} busy / {periodicManager.forges}, next {periodicManager.nextForgeUnlocked ? `buyable for ${formatNumber(periodicManager.forgeCost)}` : 'locked'}</span>
		{#each [...periodicManager.open] as id (id)}
			<span class="text-white/45">{SITES[id].short}</span>
			<span class="truncate font-mono">
				level {periodicManager.forge(id).level} · {periodicManager.statuses[id].kind}
				{#if Number.isFinite(periodicManager.etaOf(id))}· {formatDuration(periodicManager.etaOf(id) * 1000)}{/if}
			</span>
		{/each}
	</div>
	<div class="mt-3 flex flex-wrap gap-1.5">
		<button class={btn} disabled={periodicManager.forges >= MAX_FORGES} onclick={() => periodicManager.forges++}>+1 forge</button>
		{#each [1, 24] as hours (hours)}
			<button class={btn} disabled={!periodicManager.unlocked} onclick={() => periodicManager.tick(hours * 3_600_000)}>Forge {hours}h</button>
		{/each}
		<button class={btn} onclick={() => LIGHTS.forEach(light => currenciesManager.add(light, 1e7))}>+10M Light</button>
		<button
			class={btn}
			disabled={!periodicManager.unlocked || neutrino.visible}
			onclick={() => {
				neutrino.requested = true;
				realmManager.openTable();
			}}
		>
			Neutrino
		</button>
	</div>
	{#if !periodicManager.unlocked}
		<p class="mt-2 text-[12px] text-white/35">Opens with the Spectroscope instrument.</p>
	{/if}
</Section>

<Section collapsed title="Elements">
	<ToggleGrid items={elementItems} onChange={ids => setIdentified(ids.map(Number))} owned={periodicManager.identified.map(String)} />
</Section>

<Section title="Starship">
	<p class="font-mono text-xs text-white/70">
		built {shipBuilt} / {PART_IDS.length}{shipInProgress ? ` · ${shipInProgress}` : ''}{shipWhere}
	</p>
	<div class="mt-3 flex flex-wrap gap-1.5">
		<button class={btn} onclick={readyShip} title="Builds every part and measures every star">Ready ship</button>
		<button class={btn} onclick={unlockShipyard} title="Identifies the elements of every part and grants twice the price of each">Unlock</button>
		<button
			class={btn}
			disabled={galaxyManager.progress[CHARTS_PART] < 1 || !galaxyManager.nextChart}
			onclick={() => galaxyManager.nextChart && galaxyManager.chart(galaxyManager.nextChart)}
			title="Measures the next chart target without the reticle"
		>
			Chart a star
		</button>
		<button
			class={btn}
			disabled={!cosmosDev.chart || galaxyManager.progress[CHARTS_PART] < 1}
			onclick={replayChart}
			title="Forgets the last measured star and observes it again, from the home or the ship view"
		>
			Replay measure
		</button>
		<button class={btn} onclick={() => (galaxyManager.introSeen = false)}>Replay intro</button>
		<button class={btn} disabled={!galaxyManager.canLaunch('tau_ceti')} onclick={() => launchShip()} title="Launches to Tau Ceti">Launch</button>
		<button class={btn} disabled={!galaxyManager.flight} onclick={landNow} title="Ends the flight now, with the landing run and toast">Land now</button>
		<button class={btn} disabled={!cosmosDev.hyperspace} onclick={() => cosmosDev.hyperspace?.('depart')} title="Open the star map first">Replay hyperspace</button>
		<button class={btn} disabled={!cosmosDev.hyperspace} onclick={() => cosmosDev.hyperspace?.('arrive')} title="Open the star map first">Replay arrival</button>
		<button class={btn} disabled={!cosmosDev.zoomOut || galaxyManager.charts.length === 0} onclick={() => cosmosDev.zoomOut?.()} title="Needs a measured star">Replay zoom to map</button>
		<button class={btn} disabled={!galaxyManager.trip} onclick={finishTrip} title="Ends the trip between two bodies now, the ship lands at the body">Finish trip</button>
		<button class={btn} disabled={!pieceBuilding} onclick={finishPiece} title="Ends the colony piece under way at the star the ship is parked at">Finish colony piece</button>
		<button class={btn} disabled={!cosmosDev.system} onclick={() => cosmosDev.system?.observeSun()} title="Flies to the ship's parking spot by the colony world of the star system on screen and looks for the Sun, from a settled view">
			Colony sky
		</button>
		<button class={btn} disabled={!cosmosDev.system} onclick={() => cosmosDev.system?.setPieces([1, 1, 1, 1])} title="Shows the station and the base of the star system on screen fully built">
			Show outposts
		</button>
		<button class={btn} onclick={backToSol}>Back to Sol</button>
		<button class={btn} onclick={() => galaxyManager.loadState(structuredClone(statsConfig.galaxy.defaultValue))}>Reset</button>
	</div>
	{#if !galaxyManager.unlocked}
		<p class="mt-2 text-[12px] text-white/35">Opens once Aluminium and Titanium are identified.</p>
	{/if}
</Section>

{#snippet sceneTools(scene: CosmosScene)}
	<div class="flex flex-col gap-2 text-xs">
		<span class="font-mono text-white/50">{scene.stage.backend} · {scene.stage.fps} fps · {scene.mode}</span>
		<div class="flex flex-wrap items-center gap-1.5">
			<button class={btn} disabled={benching || scene.mode !== 'overview'} onclick={renderBench} title="Times every rendering variant, from the overview">
				{benching ? 'Benching…' : 'Render bench'}
			</button>
			<button class={btn} onclick={() => bakeCosmos(scene)} title="Writes every surface map to static/cosmos/, then reloads">Bake maps</button>
			<button class={btn} onclick={() => showWorlds(scene)} title="Bakes one world per archetype in a viewer of its own, Escape closes it. cosmosWorlds() in the console takes a star id and a quality">
				Generated worlds
			</button>
		</div>
		<div class="flex items-center gap-1.5">
			<NumberInput class="w-16" label="Startup bench runs" onCommit={value => (benchRuns = Math.max(2, Math.round(value)))} value={benchRuns} />
			<button class={btn} onclick={() => startCosmosStartupBench(benchRuns)} title="Reloads that many times, the table lands in the console">
				Startup bench
			</button>
		</div>
	</div>
{/snippet}

<Section title="Scene">
	<label class="mb-2 flex items-center justify-between gap-3 text-xs text-white/70" title="Star systems draw with WebGL 2 after a reload, a screenshot captures it and not a WebGPU canvas">
		WebGL renderer (screenshots)
		<Switch bind:checked={webgl} label="WebGL renderer" onchange={cosmosWebGL} />
	</label>
	{#if cosmosDev.scene}
		{@render sceneTools(cosmosDev.scene)}
	{:else}
		<p class="text-xs text-white/35">Open the Cosmos to bench or bake the scene.</p>
	{/if}
</Section>
