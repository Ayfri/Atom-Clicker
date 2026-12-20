import { STUDY_MS } from '#data/cosmos.js';
import { CurrenciesTypes } from '#data/currencies.js';
import { ELEMENTS } from '#data/elements.js';
import { ROD_TIERS, RODS_ELEMENT } from '#data/rods.js';
import { CHAINS, FORGED_BY } from '#data/sites.js';
import { NEARBY_STARS, STARS_BY_ID } from '#data/stars.js';
import { COLONY_PIECES, type DriveId, isBuilt, PAID_PART_IDS, PAID_PARTS, PART_IDS, type PartId, SHIELDS, type ShieldId, STAR_CHART_TARGETS } from '#data/starship.js';
import { generateSystem } from '#data/systems.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
import { getItem, setItem } from '#helpers/safeLocalStorage.js';
import type { CosmosScene } from './CosmosScene.svelte.js';
import type { ShipParts } from './starship.js';
import type { WorldOptions } from './system/gallery.js';
import type { SystemScene } from './system/SystemScene.svelte.js';

const STARTUP_BENCH_KEY = 'cosmos-startup-bench';
/** Seconds `cosmosShip()` takes to build each part, in `PART_IDS` order. */
const PART_SECONDS = 1.5;

interface StartupBench {
	left: number;
	runs: { measures: Record<string, number>; variant: string }[];
	/** Surfaces each variant draws from their shaders, the runs alternate between variants. */
	variants: Record<string, string[]>;
}

const pendingStartupBench = () => JSON.parse(sessionStorage.getItem(STARTUP_BENCH_KEY) ?? 'null') as StartupBench | null;
const startupVariant = ({ runs, variants }: StartupBench) => Object.keys(variants)[runs.length % Object.keys(variants).length];

/** Surfaces drawn from their shaders: the benchmark's variant, else the followed object so an edit shows on reload. Never the Earth, too slow to compile. */
export function liveSurfaces(focus: string | undefined): string[] {
	const bench = pendingStartupBench();
	if (bench) return bench.variants[startupVariant(bench)];
	return focus && focus !== 'earth' ? [focus] : [];
}

/** What the DevTools panel reaches in the open view: the scene or star system, and the view's chart observation, zoom out and hyperspace run. */
export const cosmosDev = $state.deep<{
	chart: (() => void) | null;
	hyperspace: ((kind: 'arrive' | 'depart') => void) | null;
	scene: CosmosScene | null;
	system: SystemScene | null;
	zoomOut: (() => void) | null;
}>({
	chart: null,
	hyperspace: null,
	scene: null,
	system: null,
	zoomOut: null,
});

/** Forgets the last measured star and observes it again, from the home or the ship view only. */
export function replayChart() {
	galaxyManager.charts = galaxyManager.charts.slice(0, -1);
	cosmosDev.chart?.();
}

const shipParts = (progress: (id: PartId) => number) => Object.fromEntries(PART_IDS.map(id => [id, progress(id)])) as ShipParts;

/** An identified element must be forged to survive a reload: its source's chain moves past it, forging the steps before it too. */
export function setIdentified(zs: readonly number[]) {
	let sites = periodicManager.sites;
	for (const z of zs) {
		if (periodicManager.forged.has(z)) continue;
		const site = FORGED_BY[z];
		const forge = sites[site] ?? periodicManager.forge(site);
		sites = { ...sites, [site]: { ...forge, index: Math.max(forge.index, CHAINS[site].steps.indexOf(z) + 1), progress: 0 } };
	}
	periodicManager.sites = sites;
	periodicManager.identified = ELEMENTS.filter(element => zs.includes(element.z)).map(element => element.z);
}

/** Identifies the parts' elements and holds twice the currencies to pay each part. */
export function unlockShipyard() {
	setIdentified([...periodicManager.identified, ...PAID_PART_IDS.flatMap(id => PAID_PARTS[id].elements)]);
	for (const id of PAID_PART_IDS) currenciesManager.add(PAID_PARTS[id].price.currency, PAID_PARTS[id].price.amount * 2);
}

/** Builds every part and measures every star, parts first: the telescope does the measuring. */
export function readyShip() {
	unlockShipyard();
	for (const id of PAID_PART_IDS) galaxyManager.pourPart(id, 1);
	for (const id of STAR_CHART_TARGETS) galaxyManager.chart(id);
	galaxyManager.introSeen = true;
}

export function launchShip(starId = 'tau_ceti') {
	if (!galaxyManager.shipReady) readyShip();
	return galaxyManager.launch(starId, gameManager.clock());
}

/** Ends the flight through `tick`, so the landing, arrival run and toast play for real. */
export function landNow() {
	const flight = galaxyManager.flight;
	if (!flight) return;
	galaxyManager.flight = { ...flight, arrivesAt: gameManager.clock() };
	galaxyManager.tick(gameManager.clock());
}

export function finishTrip() {
	const trip = galaxyManager.trip;
	if (!trip) return;
	galaxyManager.trip = { ...trip, arrivesAt: gameManager.clock() };
	galaxyManager.tick(gameManager.clock());
}

/** Moves the whole colony at `star` back by `ms` (founding, pieces, deep scan), as if that much more time had passed there, then `tick` settles it. */
function ageColony(star: string, ms: number) {
	if (!(ms > 0)) return;
	galaxyManager.colonies = galaxyManager.colonies.map(({ deepScanAt, ...colony }) =>
		colony.star === star ?
			{ ...colony, at: colony.at - ms, pieces: colony.pieces.map(piece => ({ ...piece, at: piece.at - ms })), ...(deepScanAt === undefined ? {} : { deepScanAt: deepScanAt - ms }) }
		:	{ ...colony, ...(deepScanAt === undefined ? {} : { deepScanAt }) },
	);
	galaxyManager.tick(gameManager.clock());
}

/** Ends the colony piece under way at the ship's star, the scanner moves on with it. */
export function finishPiece() {
	const last = galaxyManager.colonies.find(({ star }) => star === galaxyManager.location)?.pieces.at(-1);
	if (last) ageColony(galaxyManager.location, last.at + last.ms - gameManager.clock());
}

/** Ages the colony the ship is parked at until every body of the scanner passes started there is located. */
export function locateSignals() {
	const star = galaxyManager.visiting;
	if (star === null) return;
	const { bodies } = generateSystem(STARS_BY_ID[star]);
	/** Bearings are read at the pass start, so aging the colony moves every crossing: a few rounds settle them. */
	for (let round = 0; round < 8; round++) {
		const last = Math.max(...bodies.map(({ index }) => galaxyManager.locatedAt(star, index) ?? -Infinity));
		if (last < gameManager.clock()) return;
		ageColony(star, last - gameManager.clock() + 1);
	}
}

/** Surveys every located signal without the trips, paying their Colonists, and leaves the ship by the colony world. */
export function surveyLocated() {
	galaxyManager.trip = null;
	for (const index of galaxyManager.signals(gameManager.clock()).located) {
		galaxyManager.body = index;
		galaxyManager.survey(index);
	}
	galaxyManager.body = null;
}

export function finishStudy() {
	const studying = galaxyManager.studying;
	if (!studying) return;
	galaxyManager.studying = { ...studying, at: gameManager.clock() - STUDY_MS };
	galaxyManager.tick(gameManager.clock());
}

/** Founds the colony where the ship is parked if needed, builds every piece for free, runs both scanner passes, surveys every body and finds the Sun. */
export function completeSystem() {
	const star = galaxyManager.visiting;
	if (star === null) return;
	const now = gameManager.clock();
	galaxyManager.foundColony(now);
	const ms = galaxyManager.pieceTime();
	galaxyManager.colonies = galaxyManager.colonies.map(colony =>
		colony.star === star && !isBuilt(colony.pieces, now) ? { ...colony, pieces: COLONY_PIECES.map((_, index) => ({ at: now - (COLONY_PIECES.length - index) * ms, ms })) } : colony,
	);
	galaxyManager.tick(now);
	locateSignals();
	surveyLocated();
	galaxyManager.startDeepScan(gameManager.clock());
	locateSignals();
	surveyLocated();
	galaxyManager.findSun(star);
}

/** Parks the ship at `star` without a flight, so no toast or arrival run fires. */
export function parkAt(star: string) {
	galaxyManager.flight = null;
	galaxyManager.trip = null;
	galaxyManager.body = null;
	galaxyManager.location = star;
	galaxyManager.landed = null;
}

/** Measures, for free, every star within range of Sol and the settled colonies. */
export function measureAll() {
	for (let next = NEARBY_STARS.find(({ id }) => galaxyManager.measurable(id)); next; next = NEARBY_STARS.find(({ id }) => galaxyManager.measurable(id))) {
		currenciesManager.add(CurrenciesTypes.STARLIGHT, galaxyManager.chartPrice(next.id));
		galaxyManager.measure(next.id);
	}
}

/** Fits a drive without its gas giant or Colonists. */
export function ownDrive(id: DriveId) {
	if (!galaxyManager.drives.includes(id)) galaxyManager.drives = [...galaxyManager.drives, id];
}

/** Readies the ship, then completes the system of every star of the frontier and parks the ship back where it was. */
export function settleFrontier() {
	if (!galaxyManager.shipReady) readyShip();
	const from = galaxyManager.flight ? 'sol' : galaxyManager.location;
	for (const star of galaxyManager.frontier.filter(id => id !== 'sol')) {
		parkAt(star);
		completeSystem();
	}
	parkAt(from);
}

/** Identifies the shield's element, passes its reactor test and buys it, granting the Colonists it lacks. */
export function ownShield(id: ShieldId) {
	const { colonists, element } = SHIELDS[id];
	setIdentified([...periodicManager.identified, element]);
	if (!galaxyManager.tested.includes(id)) galaxyManager.tested = [...galaxyManager.tested, id];
	currenciesManager.add(CurrenciesTypes.COLONISTS, Math.max(0, colonists - currenciesManager.getAmount(CurrenciesTypes.COLONISTS)));
	galaxyManager.buyShield(id);
}

/** Fits a rod tier for free, identifying Lead and the absorbers of every tier up to it so a reload keeps it. */
export function setRods(tier: number) {
	if (tier > 0) setIdentified([...periodicManager.identified, RODS_ELEMENT, ...ROD_TIERS.slice(0, tier).flatMap(rods => rods.elements)]);
	radiationManager.rods = tier;
}

/** Replays the scanner at the colony the ship is parked at once all its pieces are paid: pass 1 starts now, the deep scan waits to be launched. */
export function rescanColony() {
	const star = galaxyManager.location;
	const colony = galaxyManager.colonies.find(entry => entry.star === star);
	if (colony?.pieces.length !== COLONY_PIECES.length) return false;
	const now = gameManager.clock();
	galaxyManager.surveyed = { ...galaxyManager.surveyed, [star]: [generateSystem(STARS_BY_ID[star]).colony] };
	galaxyManager.studies = Object.fromEntries(Object.entries(galaxyManager.studies).filter(([id]) => !id.startsWith(`${star}:`)));
	galaxyManager.body = galaxyManager.trip = null;
	if (galaxyManager.studying?.id.startsWith(`${star}:`)) galaxyManager.studying = null;
	const { deepScanAt, ...rest } = colony;
	galaxyManager.colonies = galaxyManager.colonies.map(entry => (entry === colony ? { ...rest, pieces: rest.pieces.map(piece => ({ ...piece, at: now - piece.ms })) } : entry));
	galaxyManager.tick(now);
	return true;
}

export const backToSol = () => parkAt('sol');

const WEBGL_KEY = 'cosmos-webgl';

/** Whether the star systems draw on WebGL 2, the only backend the browser's screenshots capture. */
export const webglSwitch = () => getItem(WEBGL_KEY, 'sessionStorage') === '1';

/** Takes effect when the system view next mounts. */
export function cosmosWebGL(on = true) {
	setItem(WEBGL_KEY, on ? '1' : '0', 'sessionStorage');
	console.log(`The star systems draw with ${on ? 'WebGL 2' : 'the default backend'} from the next reload, reload the page.`);
}

/**
 * The tools that only touch game state, so they work over any scene and stay installed until the page closes. `cosmosOutposts` and
 * `cosmosSky` drive the star system in `cosmosDev.system`. Returns the call that lets go of that system.
 */
export function installStateTools(system?: SystemScene) {
	if (system) cosmosDev.system = system;
	Object.assign(window, {
		cosmosHome: backToSol,
		cosmosLand: landNow,
		cosmosLaunch: launchShip,
		cosmosPiece: finishPiece,
		cosmosReady: readyShip,
		cosmosRescan: rescanColony,
		cosmosShipyard: unlockShipyard,
		cosmosOutposts: (fraction = 1) => cosmosDev.system?.setPieces([fraction, fraction, fraction, fraction]),
		cosmosSky: () => cosmosDev.system?.observeSun() ?? false,
		cosmosTrip: finishTrip,
		cosmosWebGL,
	});
	return () => {
		if (cosmosDev.system === system) cosmosDev.system = null;
	};
}

/** Writes the surface maps to `static/cosmos/` through the dev server, then reloads. */
export async function bakeCosmos(scene: CosmosScene) {
	const form = new FormData();
	for (const { blob, id } of await scene.bakeSurfaces()) form.append(id, blob);
	await fetch('/__cosmos-bake', { body: form, method: 'POST' });
	location.reload();
}

/** On demand: the gallery pulls in Three.js and the world shaders. */
export const showWorlds = (scene: CosmosScene, options?: WorldOptions) => import('./system/gallery.js').then(gallery => gallery.showWorlds(scene, options));

/** Reloads `runs` times alternating variants and tables the mean of each `cosmos:*` startup measure, the first, cold run left out. */
export function startCosmosStartupBench(runs = 10, variants: Record<string, string[]> = { current: [] }) {
	sessionStorage.setItem(STARTUP_BENCH_KEY, JSON.stringify({ left: runs, runs: [], variants } satisfies StartupBench));
	location.reload();
}

/**
 * Dev console tools (`cosmosScene.bench`, `cosmosBake`, `cosmosStartupBench`, `cosmosGuestStar`, `cosmosChart`, `cosmosShip`, `cosmosWorlds`),
 * also in the DevTools Cosmos tab, plus `installStateTools`. The Cosmos reopens on reload so the startup benchmark keeps running.
 * `cosmosShip(fraction?)` shows every part at `fraction`, without one it builds them one after the other. `cosmosWorlds(options?)` bakes the
 * generated worlds in a full-screen viewer (the Cosmos stops drawing) and returns the timings and a `close()`.
 * `chart` starts a chart observation, `zoomOut` replays the star map zoom. Returns the uninstall to call when the scene is disposed.
 * @example cosmosStartupBench(21, { baked: [], live: ['sky', 'sun'] })
 * @example await cosmosWorlds({ star: 'epsilon_indi', quality: 'low' })
 */
export function installDevTools(scene: CosmosScene, chart: () => void, zoomOut: () => void): () => void {
	const pending = pendingStartupBench();
	if (pending) {
		const measures = Object.fromEntries(performance.getEntriesByType('measure').flatMap(({ duration, name }) => (name.startsWith('cosmos:') ? [[name.slice(7), duration]] : [])));
		pending.runs.push({ measures, variant: startupVariant(pending) });
		if (--pending.left > 0) {
			sessionStorage.setItem(STARTUP_BENCH_KEY, JSON.stringify(pending));
			location.reload();
			return () => {};
		}
		sessionStorage.removeItem(STARTUP_BENCH_KEY);
		const warm = pending.runs.slice(1);
		const table = Object.keys(pending.variants).map(variant => {
			const runs = warm.filter(run => run.variant === variant);
			const means = Object.keys(runs[0]?.measures ?? {}).map(name => [name, Math.round(runs.reduce((sum, run) => sum + run.measures[name], 0) / runs.length)]);
			return { runs: runs.length, variant, ...Object.fromEntries(means) };
		});
		console.table(table);
		Object.assign(window, { cosmosStartupResult: { runs: pending.runs, table } });
	}
	let shipTimer: ReturnType<typeof setInterval> | undefined;
	const cosmosShip = (fraction?: number) => {
		clearInterval(shipTimer);
		if (fraction === undefined) {
			const start = performance.now();
			const build = () => {
				const seconds = (performance.now() - start) / 1000;
				scene.setShip(shipParts(id => seconds / PART_SECONDS - PART_IDS.indexOf(id)));
				if (seconds >= PART_SECONDS * PART_IDS.length) clearInterval(shipTimer);
			};
			shipTimer = setInterval(build, 50);
			build();
		} else scene.setShip(shipParts(() => fraction));
		scene.focusShip();
	};
	installStateTools();
	Object.assign(window, {
		cosmosBake: () => bakeCosmos(scene),
		cosmosChart: replayChart,
		cosmosGuestStar: () => scene.spawnGuestStar(),
		cosmosScene: scene,
		cosmosShip,
		cosmosStartupBench: startCosmosStartupBench,
		cosmosWorlds: (options?: WorldOptions) => showWorlds(scene, options),
	});
	cosmosDev.chart = chart;
	cosmosDev.scene = scene;
	cosmosDev.zoomOut = zoomOut;
	return () => {
		clearInterval(shipTimer);
		if (cosmosDev.scene !== scene) return;
		cosmosDev.chart = null;
		cosmosDev.scene = null;
		cosmosDev.zoomOut = null;
	};
}
