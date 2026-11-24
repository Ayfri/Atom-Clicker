import { ELEMENTS } from '#data/elements.js';
import { CHAINS, FORGED_BY } from '#data/sites.js';
import { PAID_PART_IDS, PAID_PARTS, PART_IDS, type PartId, STAR_CHART_TARGETS } from '#data/starship.js';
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
/** `cosmosShip()` builds the parts in the order of `PART_IDS`, each over this long. */
const PART_SECONDS = 1.5;

interface StartupBench {
	left: number;
	runs: { measures: Record<string, number>; variant: string }[];
	/** Surfaces each variant draws from their shaders instead of their baked maps, the runs alternate between variants. */
	variants: Record<string, string[]>;
}

const pendingStartupBench = () => JSON.parse(sessionStorage.getItem(STARTUP_BENCH_KEY) ?? 'null') as StartupBench | null;
const startupVariant = ({ runs, variants }: StartupBench) => Object.keys(variants)[runs.length % Object.keys(variants).length];

/** Surfaces drawn from their shaders: the startup benchmark's variant, else the followed object so an edit shows on reload. Never the Earth, too slow to compile. */
export function liveSurfaces(focus: string | undefined): string[] {
	const bench = pendingStartupBench();
	if (bench) return bench.variants[startupVariant(bench)];
	return focus && focus !== 'earth' ? [focus] : [];
}

/** The open Cosmos scene or star system, its star chart observation, its zoom out to the star map and the open star map's hyperspace run, so the DevTools panel can reach them. */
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

/** Forgets the last measured star and observes it again the way the shipyard's row does. The observation only starts from the home or the ship view. */
export function replayChart() {
	galaxyManager.charts = galaxyManager.charts.slice(0, -1);
	cosmosDev.chart?.();
}

const shipParts = (progress: (id: PartId) => number) => Object.fromEntries(PART_IDS.map(id => [id, progress(id)])) as ShipParts;

/** An identified element must be forged to survive a save and reload: its source's chain moves past it, forging the steps before it too. */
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

/** Identifies the elements of every ship part and holds enough of their currencies to pay each part twice. */
export function unlockShipyard() {
	setIdentified([...periodicManager.identified, ...PAID_PART_IDS.flatMap(id => PAID_PARTS[id].elements)]);
	for (const id of PAID_PART_IDS) currenciesManager.add(PAID_PARTS[id].price.currency, PAID_PARTS[id].price.amount * 2);
}

/** Builds every part and measures every star, so the ship can launch. The parts are paid before the charts: the telescope measures them. */
export function readyShip() {
	unlockShipyard();
	for (const id of PAID_PART_IDS) galaxyManager.pourPart(id, 1);
	for (const id of STAR_CHART_TARGETS) galaxyManager.chart(id);
	galaxyManager.introSeen = true;
}

/** Launches through the real path, making the ship ready first. Returns whether it left. */
export function launchShip(starId = 'tau_ceti') {
	if (!galaxyManager.shipReady) readyShip();
	return galaxyManager.launch(starId, gameManager.clock());
}

/** Ends the flight now through `tick`, so the landing, the arrival run and the toast play as they do for a real arrival. */
export function landNow() {
	const flight = galaxyManager.flight;
	if (!flight) return;
	galaxyManager.flight = { ...flight, arrivesAt: gameManager.clock() };
	galaxyManager.tick(gameManager.clock());
}

/** Ends the trip between two bodies now through `tick`, so the ship lands at the body as it does for a real arrival. */
export function finishTrip() {
	const trip = galaxyManager.trip;
	if (!trip) return;
	galaxyManager.trip = { ...trip, arrivesAt: gameManager.clock() };
	galaxyManager.tick(gameManager.clock());
}

/** Ends the colony piece under way at the star the ship is parked at: its start moves back by its whole duration, then `tick` pays a colony that is finished. */
export function finishPiece() {
	const now = gameManager.clock();
	galaxyManager.colonies = galaxyManager.colonies.map(colony =>
		colony.star === galaxyManager.location ? { ...colony, pieces: colony.pieces.map((piece, index, all) => (index === all.length - 1 && piece.at + piece.ms > now ? { ...piece, at: now - piece.ms } : piece)) } : colony,
	);
	galaxyManager.tick(now);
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

/** Whether the star systems draw on the WebGL 2 backend, which the browser's screenshots capture and a WebGPU canvas never shows. */
export const webglSwitch = () => getItem(WEBGL_KEY, 'sessionStorage') === '1';

/** Takes effect when the system view next mounts, a reload while the ship is at a star does it. */
export function cosmosWebGL(on = true) {
	setItem(WEBGL_KEY, on ? '1' : '0', 'sessionStorage');
	console.log(`The star systems draw with ${on ? 'WebGL 2' : 'the default backend'} from the next reload, reload the page.`);
}

/**
 * The tools that read and write game state only, so they work over any scene: the Solar System's or a star system's. They stay installed
 * until the page closes, `cosmosOutposts` and `cosmosSky` drive the star system in `cosmosDev.system`. Returns the call that lets go of that system when it is disposed.
 */
export function installStateTools(system?: SystemScene) {
	if (system) cosmosDev.system = system;
	Object.assign(window, {
		cosmosHome: backToSol,
		cosmosLand: landNow,
		cosmosLaunch: launchShip,
		cosmosPiece: finishPiece,
		cosmosReady: readyShip,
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

/** Writes every surface map to `static/cosmos/` through the dev server, then reloads onto them. */
export async function bakeCosmos(scene: CosmosScene) {
	const form = new FormData();
	for (const { blob, id } of await scene.bakeSurfaces()) form.append(id, blob);
	await fetch('/__cosmos-bake', { body: form, method: 'POST' });
	location.reload();
}

/** Loaded on demand, the gallery pulls in Three.js and the world shaders. */
export const showWorlds = (scene: CosmosScene, options?: WorldOptions) => import('./system/gallery.js').then(gallery => gallery.showWorlds(scene, options));

/** Reloads `runs` times alternating variants and tables the mean of each `cosmos:*` startup measure, the first, cold run left out. */
export function startCosmosStartupBench(runs = 10, variants: Record<string, string[]> = { current: [] }) {
	sessionStorage.setItem(STARTUP_BENCH_KEY, JSON.stringify({ left: runs, runs: [], variants } satisfies StartupBench));
	location.reload();
}

/**
 * Dev console tools, also in the DevTools Cosmos tab. The Cosmos reopens on reload so the startup benchmark keeps running:
 * - `cosmosScene.bench(options?)` times the rendering variants
 * - `cosmosStartupBench(runs, variants?)`, see `startCosmosStartupBench`
 * - `cosmosBake()`, see `bakeCosmos`
 * - `cosmosGuestStar()` flares a guest star now, false while one is up or the view isn't a settled overview
 * - `cosmosShip(fraction?)` shows the starship with every part at `fraction` and flies to it, without one it builds the parts one after the
 *   other, `PART_SECONDS` each. The camera only flies from the overview.
 * - `cosmosShipyard()` opens the shipyard on any save, see `unlockShipyard`
 * - `cosmosChart()` replays the last star chart measure, see `replayChart`
 * - `cosmosReady()` builds the whole ship and measures every star, see `readyShip`
 * - `cosmosLaunch(starId?)` launches to Tau Ceti by default, see `launchShip`
 * - `cosmosLand()` lands the flight now, see `landNow`
 * - `cosmosHome()` parks the ship by the Earth, see `backToSol`
 * - `cosmosTrip()` ends the trip between two bodies now, see `finishTrip`
 * - `cosmosPiece()` ends the colony piece under way now, see `finishPiece`
 * - `cosmosOutposts(fraction?)` shows the station and the base of the star system on screen with every piece built to `fraction` (1 by default),
 *   see `SystemScene.setPieces`
 * - `cosmosSky()` flies to the ship's parking spot by the colony world of the star system on screen and looks for the Sun, false anywhere else, see `SystemScene.observeSun`
 * - `cosmosWorlds(options?)` bakes the generated worlds in a full-screen viewer of its own, one per archetype or those of `options.star`, and
 *   returns the timings and a `close()` that frees them (also Escape), see `showWorlds`. The Cosmos stops drawing meanwhile.
 * - `cosmosWebGL(on?)` draws the star systems with WebGL 2 from the next reload, which a screenshot captures, see `cosmosWebGL`
 * `chart` is the Cosmos view's own start of a chart observation, `zoomOut` replays the star map opened by zooming out of the system.
 * The ones that only touch game state (`cosmosHome`, `cosmosLand`, `cosmosLaunch`, `cosmosPiece`, `cosmosReady`, `cosmosShipyard`, `cosmosTrip`, `cosmosWebGL`) also exist
 * over a star system, see `installStateTools`, which also gives `cosmosOutposts` and `cosmosSky` the scene they drive. Returns the uninstall to call when the scene is disposed.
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
