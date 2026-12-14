import { ELEMENTS } from '#data/elements.js';
import { CHAINS, FORGED_BY } from '#data/sites.js';
import { STARS_BY_ID } from '#data/stars.js';
import { COLONY_PIECES, PAID_PART_IDS, PAID_PARTS, PART_IDS, type PartId, STAR_CHART_TARGETS, SWEEP_MS } from '#data/starship.js';
import { generateSystem } from '#data/systems.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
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
export const cosmosDev = $state<{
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

/** Ends the colony piece under way by moving its start back a whole duration, then `tick` pays a finished colony. */
export function finishPiece() {
	const now = gameManager.clock();
	galaxyManager.colonies = galaxyManager.colonies.map(colony =>
		colony.star === galaxyManager.location ? { ...colony, pieces: colony.pieces.map((piece, index, all) => (index === all.length - 1 && piece.at + piece.ms > now ? { ...piece, at: now - piece.ms } : piece)) } : colony,
	);
	galaxyManager.tick(now);
}

/** Replays the scanner at the colony the ship is parked at once all its pieces are paid: pass 1 starts now, pass 2 after it. */
export function rescanColony() {
	const star = galaxyManager.location;
	const colony = galaxyManager.colonies.find(entry => entry.star === star);
	if (colony?.pieces.length !== COLONY_PIECES.length) return false;
	const now = gameManager.clock();
	galaxyManager.surveyed = { ...galaxyManager.surveyed, [star]: [generateSystem(STARS_BY_ID[star]).colony] };
	galaxyManager.studies = Object.fromEntries(Object.entries(galaxyManager.studies).filter(([id]) => !id.startsWith(`${star}:`)));
	galaxyManager.body = galaxyManager.trip = null;
	if (galaxyManager.studying?.id.startsWith(`${star}:`)) galaxyManager.studying = null;
	galaxyManager.colonies = galaxyManager.colonies.map(entry =>
		entry === colony ? { ...entry, pieces: entry.pieces.map((piece, index, all) => ({ ...piece, at: (index === all.length - 1 ? now + 2 * SWEEP_MS : now) - piece.ms })) } : entry,
	);
	galaxyManager.tick(now);
	return true;
}

/** Parks the ship by the Earth without a landing, so no toast or arrival run fires. */
export function backToSol() {
	galaxyManager.flight = null;
	galaxyManager.trip = null;
	galaxyManager.body = null;
	galaxyManager.location = 'sol';
	galaxyManager.landed = null;
}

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
