import { untrack } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { texture, vec3 } from 'three/tsl';
import { MathUtils, type Object3D, type Texture, Vector3, type WebGPURenderer } from 'three/webgpu';
import { SOL, STARS_BY_ID } from '#data/stars.js';
import { PART_IDS, STAR_CHART_TARGETS } from '#data/starship.js';
import { ORBIT_SPREAD } from '#data/systemLayout.js';
import { generateSystem, luminosityOf } from '#data/systems.js';
import { sceneTime } from '#helpers/kepler.js';
import { perfTracker } from '#helpers/perf/perfTracker.js';
import type { GalaxyScan, GalaxyTrip } from '#lib/types/game.js';
import { CameraFlight, type FlightPivot } from '../cameraFlight.js';
import { CHART_LABEL_SECONDS, CHART_PICK_RADIUS, ChartLabels } from '../chartLabels.svelte.js';
import { ChartStar, chartStarField } from '../chartStar.js';
import { Eyepiece, type EyepieceHud, SKY_DRIFT } from '../eyepiece.js';
import { direction, LookAround, MAX_PITCH } from '../lookAround.js';
import { loadSurface } from '../maps.js';
import { OrbitRig } from '../orbitRig.js';
import { orbitFade } from '../orbits.js';
import { behindCamera, hitSize, screenPoint, SHIP_PICK_RADIUS } from '../picking.js';
import { BLOOM_STRENGTH, type CosmosQuality, createRenderer, MAX_PIXEL_RATIO, SceneStage } from '../sceneStage.svelte.js';
import { ScreenTrack } from '../screenTrack.js';
import { detail, exposure, glare, realism, scenePace } from '../shading.js';
import { Sky } from '../sky.js';
import { EARTH_ORBIT, ORIGIN, STAR_DISTANCE } from '../space.js';
import { PlanetMarkers, signalSprite } from '../sprites.js';
import { Starship } from '../starship.js';
import { Sun } from '../sun.js';
import { BakeQueue } from './bakeQueue.js';
import { Companion } from './companion.js';
import { starLook } from './looks.js';
import { Outposts } from './outposts.js';
import { PulseDrive } from './pulseDrive.js';
import { ScanEmitter } from './scanEmitter.js';
import { Scanner } from './scanner.js';
import { type RouteClock, ShipRoute } from './shipRoute.js';
import { SignalLabels } from './signalLabels.js';
import { SkyWatch } from './skyWatch.js';
import { OVERVIEW_FOV, SIGNAL_SIZE, SystemBodies } from './systemBodies.js';
import { WallPace } from './wallPace.js';
import type { WorldMap } from './worlds.js';

/** `sky` is the view from the colony world with the reticle up, `sun` the same view once the Sun is found. */
export type SystemMode = 'intro' | 'overview' | 'sky' | 'sun';

interface SystemOptions {
	hud: EyepieceHud;
	onSun: () => void;
	onZoomOut: () => void;
	orbits: boolean;
	/** Reads a small copy of every baked surface back into `maps`, for the HUD's thumbnails. */
	maps: boolean;
	/** Build share of every colony piece, null while the star has no colony. */
	pieces: readonly number[] | null;
	quality?: CosmosQuality;
	realistic?: boolean;
	scan: GalaxyScan;
	shipBody: number;
	/** The view opens on the ship and follows it, instead of opening on the body it is at. */
	shipFocus: boolean;
	/** Aborted once the canvas is gone: a scene built late would write the uniforms the one on screen shares. */
	signal: AbortSignal;
	star: string;
	surveyed: readonly number[];
	trip: GalaxyTrip | null;
	/** Dev only: forces the WebGL 2 backend, which the browser's screenshots capture. */
	webgl?: boolean;
}

const BLOOM_EVERY = 2;
const BLOOM_SCALE = 0.5;
/** A soft halo from the colony's sky: the star would dazzle the player hunting for the Sun. */
const SKY_BLOOM_STRENGTH = 0.25;
/** A wider view of the colony's sky stretches it like a fisheye. */
const FOV_RANGE = [12, 55] as const;
const SKY_FOV = 50;
const SUN_FOV = 30;
/** The flight to the sky lands looking this far past the Sun, so the player has to find it. */
const SKY_AIM = { pitch: 0.35, yaw: 1.1 } as const;
const SKY_LIMIT = 5;
const SHIP_CLOSEST = 1.15;
/** Share of a viewed-distance change the exposure follows, around `sqrt(L)` AU. 1 would hide the star's luminosity. */
const EXPOSURE_ADAPTATION = 0.5;
const ORBIT_FADE = 0.2;
const INTRO_SECONDS = 2.5;
const FLY_SECONDS = 2.2;
/** Zooming out back to the star is a quicker move than flying to a body. */
const OVERVIEW_SECONDS = 1.6;
/** On a phone (under `breakpoint` px) the followed body sits at `height` of the screen, clear of the cards on the bottom half. */
const FOCUS_SHIFT = { breakpoint: 768, height: 0.3 };

const approach = (value: number, goal: number, step: number) => value + MathUtils.clamp(goal - value, -step, step);

/**
 * The view of the star system the ship is parked at: the star, surveyed bodies, signals and the ship,
 * sharing shading, sky and bodies with Sol's scene.
 * @example const scene = await SystemScene.create(canvas, { hud, onSun, onZoomOut, orbits: true, scan: galaxyManager.scan(now), shipBody: 2, star: 'tau_ceti', surveyed: [2], trip: null });
 */
export class SystemScene {
	faint = $state(false);
	/** The body the camera orbits, null for the star. The ship's view keeps the body the ship is at. */
	focused = $state<number | null>(null);
	/** The Ship and Find the Sun buttons only start from a settled view. */
	flying = $state(false);
	hovered = $state(false);
	mode = $state<SystemMode>('intro');
	/** From the start of the flight to the colony's sky until it leaves: the HUD gives its cards and signal labels up for the reticle. */
	observing = $state(false);
	orbits = $state(true);
	quality = $state<CosmosQuality>('high');
	realistic = $state(false);
	selected = $state<number | null>(null);

	readonly charts: ChartLabels;
	readonly signalLabels = new SignalLabels();
	readonly stage: SceneStage;
	readonly star: string;
	/** Small copies of the baked surfaces by body, filled as they are baked when `SystemOptions.maps` is set. */
	readonly maps = new SvelteMap<number, WorldMap>();
	/** The body the desktop HUD pins its panel or its hologram to. */
	readonly track = new ScreenTrack<number | string>();

	/** Look point of the flight to the sky, also the scratch of the end of `#updateSky`. */
	readonly #aim = new Vector3();
	readonly #bakes: BakeQueue;
	readonly #canvas: HTMLCanvasElement;
	readonly #clock: RouteClock = { dt: 0, now: 0, rate: 1, scene: 0 };
	readonly #companion: Companion | null;
	readonly #drive: PulseDrive;
	readonly #emitter: ScanEmitter;
	readonly #eyepiece: Eyepiece;
	readonly #flight = new CameraFlight();
	/** What the flight in progress was asked to reach by `focus`. */
	#heading: number | null = null;
	/** Scene distance at which the star lights a world like the Sun lights the Earth. */
	readonly #habitable: number;
	readonly #look = new LookAround(SKY_FOV);
	readonly #maps: Texture[];
	readonly #markers: PlanetMarkers;
	readonly #onSun: () => void;
	readonly #onZoomOut: () => void;
	readonly #outposts: Outposts;
	readonly #pace = new WallPace(Date.now());
	readonly #projected = new Vector3();
	readonly #rig: OrbitRig;
	readonly #route = new ShipRoute();
	readonly #scanner: Scanner;
	readonly #ship = new Starship();
	readonly #signal = signalSprite();
	readonly #sky: Sky;
	readonly #sol: ChartStar;
	readonly #sun: Sun;
	readonly #system: SystemBodies;
	readonly #watch: SkyWatch;

	/** The next flight to end is the opening one, see `#flyTo`. */
	#opening = false;
	#paused = false;
	#press: { x: number; y: number } | null = null;
	#realismGoal = 0;
	#shipBody: number;
	/** The camera follows the ship instead of `focused`'s body. Any other focus ends it. */
	#shipView = false;
	#simTime = 0;
	#size = { height: 0, width: 0 };
	#trip: GalaxyTrip | null;
	/** Sky clock fast-forward of the flight to the sky: it carries the colony's star out of the Sun's way. */
	#warp: { from: number; to: number } | null = null;

	private constructor(
		canvas: HTMLCanvasElement,
		renderer: WebGPURenderer,
		{ hud, maps, onSun, onZoomOut, orbits, pieces, quality, realistic = false, scan, shipBody, shipFocus, star, surveyed, trip }: SystemOptions,
		sunMasks: Texture | null,
		milkyWay: Texture | null,
	) {
		this.#canvas = canvas;
		this.#eyepiece = new Eyepiece(hud);
		this.#onSun = onSun;
		this.#onZoomOut = onZoomOut;
		this.stage = new SceneStage(canvas, renderer, () => this.#fit());
		this.stage.bloom.setResolutionScale(BLOOM_SCALE);
		this.star = star;
		this.#shipBody = shipBody;
		this.#trip = trip;
		this.#maps = [sunMasks, milkyWay].filter((map): map is Texture => map !== null);
		/** The uniforms are shared with the Solar System's scene: its exposure, glare and detail must not leak in. */
		this.realistic = realistic;
		realism.value = this.#realismGoal = realistic ? 1 : 0;
		this.#simTime = sceneTime(Date.now(), scenePace());
		glare.value = 0;
		detail.value = quality === 'low' ? 0 : 1;

		const nearby = STARS_BY_ID[star];
		this.#habitable = Math.sqrt(luminosityOf(nearby)) * EARTH_ORBIT * ORBIT_SPREAD;
		const system = generateSystem(nearby);
		this.#bakes = new BakeQueue(renderer, system.bodies, maps ? (index, map) => this.maps.set(index, map) : undefined);
		const { radius, tint } = starLook(system);
		this.#companion = nearby.kind === 'binary' ? new Companion(system) : null;
		this.#system = new SystemBodies(this.stage.scene, system, this.#bakes, radius, scan.located, surveyed);
		this.#scanner = new Scanner(system, this.#system, scan, this.#ship.radius, this.#clock);
		this.#emitter = new ScanEmitter(this.#ship.group, this.#ship.radius);
		this.stage.camera.far = this.#system.far;

		this.#sun = new Sun(sunMasks, { radius, tint });
		this.#sky = new Sky(id => (id === 'sky' && milkyWay ? texture(milkyWay).rgb : vec3(0)), SKY_LIMIT, []);
		/** The nebulae stay where they are: they have no catalogue distance, and a dozen light-years would not move them at kiloparsecs. */
		const chartStars = [...STAR_CHART_TARGETS.map(id => STARS_BY_ID[id]), SOL].filter(other => other !== nearby).map(other => new ChartStar(other, nearby));
		this.charts = new ChartLabels(chartStars, this.stage.camera);
		this.#sol = chartStars.find(({ star: other }) => other === SOL)!;
		this.#watch = new SkyWatch(this.#system, this.#sol.direction);
		this.#sky.group.add(chartStarField(chartStars));
		this.#markers = new PlanetMarkers(this.#system.bodies, this.#system.dots);
		this.#ship.reveal(1);
		this.#drive = new PulseDrive(this.#ship);
		for (const id of PART_IDS) this.#ship.parts[id].set(1);
		this.#outposts = new Outposts(this.#system.world, this.#system.looks[system.colony], system.bodies[system.colony].seed);
		this.stage.scene.add(this.#sun.group, this.#sky.group, this.#markers.sprite, this.#ship.group, ...this.#outposts.objects, this.#route.line, this.#route.preview, this.#scanner.group, this.#signal, ...this.#system.signalSprites);
		this.#outposts.set(pieces);
		if (this.#companion) this.stage.scene.add(this.#companion.sprite);

		this.#rig = new OrbitRig(this.stage.camera, canvas);

		this.orbits = orbits;
		this.#route.dashed = orbits;
		orbitFade.value = orbits ? 1 : 0;
		this.#system.place(this.#simTime);
		this.#placeShip();
		this.#fit();

		/** The colony world is known from Earth, so it is drawn from the start. Then the surveyed bodies, then the signals so a survey finds its texture ready. */
		const drawn = [...new Set([system.colony, ...surveyed])];
		for (const index of drawn) this.#bakes.want(index, false);
		for (const index of new Set([...drawn, ...scan.located])) this.#bakes.queue(index);
		this.#playIntro(shipFocus);
		this.#adaptExposure(1);
		this.#applyGlare();
		if (quality) this.setQuality(quality);
	}

	/** The archetype bakes compile after the scene, not awaited: the arrival run hides them (~4 s cold). A throwing build frees what it holds. */
	static async create(canvas: HTMLCanvasElement, options: SystemOptions) {
		const renderer = createRenderer(canvas, { forceWebGL: options.webgl });
		let scene: SystemScene | undefined;
		try {
			const [sunMasks, milkyWay] = await Promise.all([loadSurface('sun').catch(() => null), loadSurface('sky').catch(() => null), renderer.init()]);
			options.signal.throwIfAborted();
			const built = new SystemScene(canvas, renderer, options, sunMasks, milkyWay);
			scene = built;
			/** Splits the build and the first render into two tasks, queueing the render behind the timers that came due. */
			await new Promise<void>(resolve => setTimeout(resolve, 1));
			options.signal.throwIfAborted();
			await built.#compileHidden();
			/** Only now: a tab shown again during the compile would start the loop, which draws into the pass target the compile holds. */
			built.stage.listen({
				down: built.#onPointerDown,
				frame: built.#frame,
				move: built.#onPointerMove,
				up: built.#onPointerUp,
				visibility: built.#onVisibility,
				wheel: built.#onWheel,
			});
			/** After the scene's compile, which keeps its pass's render target set while it yields: a bake compiled meanwhile would draw into it. */
			built.#bakes.compile();
			built.stage.run(true);
			return built;
		} catch (error) {
			/** A renderer that never initialized has nothing to dispose and rejects. */
			if (scene) scene.dispose();
			else renderer.dispose().catch(() => {});
			throw error;
		}
	}

	dispose() {
		this.#rig.dispose();
		this.#bakes.dispose();
		for (const map of this.#maps) map.dispose();
		this.stage.dispose();
	}

	/**
	 * Flies to the ship and follows it from then on, also along a trip. Does nothing when the camera is already on it. On a trip the ship
	 * belongs to no body, so the card of the selected one closes.
	 */
	focusShip() {
		if (this.#trip) this.selected = null;
		if (this.#shipView && !this.#flight.active) return;
		this.#flyToShip(FLY_SECONDS);
	}

	/** Flies to the colony world and orbits it: down on its base once that is `onBase`, the lit-side view of the whole world otherwise. */
	focusColony(onBase = false) {
		this.#flyToBody(this.#system.colony, FLY_SECONDS, onBase ? () => this.#outposts.overBase() : undefined);
	}

	/** The body the camera is on, or flying to, is not flown to again. */
	focus(index: number) {
		if (this.#flight.active ? this.#heading === index : this.mode === 'overview' && this.focused === index && !this.#shipView) return;
		this.#flyToBody(index, FLY_SECONDS);
		this.#heading = index;
	}

	/**
	 * Flies to the parking spot, the Sun being the signal. Only from the overview. A hidden Sun is waited out by fast-forwarding
	 * the clock up to a period of the colony's planet (its parent's for a moon).
	 */
	observeSun() {
		if (this.mode !== 'overview' || this.#flight.active) return false;
		this.mode = 'intro';
		this.selected = null;
		this.charts.set(null);
		const { colony, world } = this.#system;
		const sun = this.#sol.direction;
		const aim = {
			pitch: MathUtils.clamp(Math.asin(sun.y) + SKY_AIM.pitch, -MAX_PITCH, MAX_PITCH),
			yaw: Math.atan2(sun.x, sun.z) + SKY_AIM.yaw,
		};
		const turn = direction(aim.yaw, aim.pitch, new Vector3());
		/** The world fills a good part of the sky, so it gets the sharp bake like any world the camera orbits. */
		this.#bakes.sharpen(colony);
		const clear = this.#watch.clearAt(this.#simTime);
		this.#flyTo(
			() => this.#watch.spot(),
			() => this.#aim.copy(this.#watch.spot()).add(turn),
			FLY_SECONDS,
			() => {
				({ pitch: this.#look.pitch, yaw: this.#look.yaw } = aim);
				this.#eyepiece.progress = 0;
				this.#look.fovGoal = SKY_FOV;
				this.#signal.visible = true;
				this.#bakes.settle(colony);
				this.#system.showOrbitLines(false);
				this.mode = 'sky';
				this.#applyGlare();
			},
			{ around: world.group.position, within: Infinity },
		);
		/** Set after `#flyTo`, which clears the warp. */
		this.#warp = clear > this.#simTime ? { from: this.#simTime, to: clear } : null;
		this.observing = true;
		/** The phone's view offset goes at the start of the flight instead of jumping at its end. */
		this.#fit();
		return true;
	}

	onScreen(): { id: string; x: number; y: number }[] {
		const { height, width } = this.#size;
		const drawn = [{ id: 'sun', position: ORIGIN }, ...this.#system.bodies.filter(body => body.group.visible).map(body => ({ id: body.object.id, position: body.group.position }))];
		return drawn.flatMap(({ id, position }) => {
			const point = screenPoint(position, this.stage.camera, width, height, this.#projected);
			return point ? [{ id, ...point }] : [];
		});
	}

	/** Flies back to the wide view of the star and orbits it. */
	overview() {
		this.selected = null;
		this.#flyTo(
			() => this.#system.overviewPosition(),
			() => ORIGIN,
			OVERVIEW_SECONDS,
			() => this.#enterOverview(null),
		);
	}

	/** A body surveyed since the last call grows in once baked, one no longer surveyed (a load at the same star) goes away. */
	setBodies(scan: GalaxyScan, surveyed: readonly number[]) {
		const { colony } = this.#system;
		const before = this.#system.surveyed;
		this.#system.signals = scan.located;
		this.#scanner.set(scan);
		this.#system.surveyed = surveyed;
		for (const index of before) if (index !== colony && !surveyed.includes(index)) this.#close(index);
		for (const index of surveyed) {
			if (index === colony || before.includes(index)) continue;
			if (this.#bakes.isBaked(index)) this.#open(index, true);
			else {
				this.#bakes.want(index, true);
				this.#bakes.rush(index);
			}
		}
		for (const index of scan.located) this.#bakes.queue(index);
	}

	setPieces(fractions: readonly number[] | null) {
		this.#outposts.set(fractions);
	}

	setOrbits(orbits: boolean) {
		this.orbits = orbits;
		this.#route.dashed = orbits;
		if (orbits && !this.#looking) this.#system.showOrbitLines(true);
	}

	setPaused(paused: boolean) {
		if (paused === this.#paused) return;
		this.#paused = paused;
		/** A view back from the star map is still at its widest: one more notch must not open the map again. */
		this.#rig.pull.reset();
		if (paused) this.charts.set(null);
		this.#onVisibility();
	}

	/** Low drops bloom, the corona, the hazes, the Milky Way and a quarter of the stars, bakes at half width and draws at pixel ratio 1. Ends the slow-start probe. */
	setQuality(quality: CosmosQuality) {
		const high = quality === 'high';
		this.stage.endProbe();
		this.quality = quality;
		detail.value = high ? 1 : 0;
		this.#sky.setQuality(high);
		this.stage.scene.traverse(object => {
			if (object.userData.highOnly) object.visible = high;
		});
		this.#applyGlare();
		this.stage.renderer.setPixelRatio(high ? Math.min(devicePixelRatio, MAX_PIXEL_RATIO) : 1);
		this.#fit();
		this.#bakes.requeueAll();
	}

	/** Cross-fades to the star's real light: inverse-square falloff, black night sides, no drawn limbs or corona. The clock slows with it (`scenePace`). */
	setRealistic(realistic: boolean) {
		this.realistic = realistic;
		this.#realismGoal = realistic ? 1 : 0;
	}

	setShip(body: number, trip: GalaxyTrip | null) {
		this.#shipBody = body;
		this.#trip = trip;
		this.#placeShip();
		if (!this.#shipView) return;
		this.#bakes.settle(this.#shipSharp);
		this.focused = this.#shipFocus;
		this.#rig.controls.maxDistance = this.#shipWidest();
	}

	stopObserving() {
		this.focusColony();
	}

	/** Eases the exposure toward the viewed point's distance from the star (the camera's during a flight), never under 3 star radii. */
	#adaptExposure(ease: number) {
		const viewed = this.#flight.active || this.mode !== 'overview' ? this.stage.camera.position : this.#rig.controls.target;
		const distance = Math.max(viewed.length(), this.#sun.radius * 3);
		const goal = 2 * Math.log(this.#habitable) + EXPOSURE_ADAPTATION * 2 * Math.log(distance / this.#habitable);
		exposure.value = Math.exp(MathUtils.lerp(Math.log(exposure.value), goal, ease));
	}

	#applyGlare() {
		const high = this.quality === 'high';
		this.#sun.corona = high;
		this.stage.setBloom(high, this.#looking ? SKY_BLOOM_STRENGTH : BLOOM_STRENGTH);
	}

	#bakeNext() {
		const baked = this.#bakes.next(this.quality);
		if (baked) this.#open(baked.index, baked.reveal);
	}

	#close(index: number) {
		this.#bakes.forget(index);
		this.#system.close(index);
		if (this.selected === index) this.selected = null;
		if (this.focused === index && !this.#shipView) this.overview();
	}

	#enterOverview(index: number | null) {
		/** The world the flight left kept its sharp bake while it still filled the screen. */
		this.#bakes.settle(this.#sharp(index));
		this.#orbit(index);
		this.mode = 'overview';
	}

	#fit() {
		const { clientHeight, clientWidth } = this.#canvas;
		if (!this.stage.resize(clientWidth, clientHeight)) return;
		this.#size.height = clientHeight;
		this.#size.width = clientWidth;
		/** The reticle of the colony's sky sits in the middle of the screen, so its view is centered. */
		if (!this.observing && innerWidth < FOCUS_SHIFT.breakpoint) this.stage.camera.setViewOffset(clientWidth, clientHeight, 0, clientHeight * (0.5 - FOCUS_SHIFT.height), clientWidth, clientHeight);
		else this.stage.camera.clearViewOffset();
		this.stage.camera.updateProjectionMatrix();
	}

	#flyToBody(index: number, duration: number, to = () => this.#system.viewpoint(index)) {
		this.#bakes.sharpen(this.#sharp(index));
		this.#flyTo(to, () => this.#system.bodies[index].group.position, duration, () => this.#enterOverview(index));
	}

	#flyToShip(duration: number) {
		const { group, radius } = this.#ship;
		this.#bakes.sharpen(this.#shipSharp);
		this.#flyTo(
			() => this.#system.viewFrom(group.position, radius),
			() => group.position,
			duration,
			() => {
				this.#orbitShip();
				this.mode = 'overview';
			},
		);
	}

	/** Every flight but the one to the sky leaves the sky first, and ends the warp of the flight that asked for it. */
	#flyTo(to: () => Vector3, look: () => Vector3, duration: number, onEnd: () => void, pivot?: FlightPivot) {
		if (this.observing) this.#leaveSky();
		this.#heading = null;
		this.#warp = null;
		this.flying = true;
		this.#rig.release();
		this.#flight.start(
			this.stage.camera,
			to,
			look,
			OVERVIEW_FOV,
			duration,
			() => {
				this.flying = false;
				onEnd();
				/** The opening flight lands with the card of the body the ship is at already up. */
				if (this.#opening) this.selected = this.#trip ? null : this.#shipBody;
				this.#opening = false;
			},
			pivot,
		);
	}

	#frame = (now: number) => {
		const dt = this.stage.tick(now, (this.mode === 'overview' || this.mode === 'sun') && !this.#flight.active);
		if (dt === null) return;
		const start = performance.now();
		this.#simTime += this.#pace.step(Date.now(), scenePace());
		this.#system.place(this.#simTime);
		this.#placeShip(dt);
		this.#sky.update(dt);

		const fade = approach(orbitFade.value, this.orbits ? 1 : 0, dt / ORBIT_FADE);
		if (fade !== orbitFade.value) {
			orbitFade.value = fade;
			if (fade === 0) this.#system.showOrbitLines(false);
		}
		realism.value = approach(realism.value, this.#realismGoal, dt * 2);
		if (this.#flight.active) this.#updateFlight(dt);
		else if (this.#looking) this.#updateSky(dt);
		else this.#updateOverview(dt);
		this.#adaptExposure(1 - Math.exp(-dt * 3));
		this.#system.reveal(dt);
		this.#bakeNext();

		this.#outposts.place(this.#simTime, this.stage.camera, this.#size.height);
		this.#companion?.place(this.#simTime, this.stage.camera, this.#size.height);
		this.#system.placeSignals(this.stage.camera, this.#size.height, this.#looking);
		const parked = this.#trip === null && this.#shipBody === this.#system.colony;
		/** The emitter goes first so the beam leaves its dish this frame, its turn reads the beam's angle of the frame before. */
		this.#emitter.update(this.#clock, this.stage.camera, this.#size.height, parked && !this.#looking && this.#scanner.turning(0), this.#scanner.azimuth(0), this.#scanner.flares);
		this.#scanner.update(this.#clock, this.stage.camera, this.#size.height, this.#looking, this.#emitter.group.visible ? this.#emitter.dish : null);
		this.#outposts.scan(this.#scanner.turning(1));
		this.#render();
		if (this.track.id !== null) {
			const tracked = Number(this.track.id);
			this.track.update(this.#system.positionOf(tracked), this.#system.radiusOf(tracked), this.stage.camera, this.#size.width, this.#size.height);
		}
		const { bodies, generated, looks } = this.#system;
		this.signalLabels.place(this.stage.camera, this.#size, bodies, looks, generated, this.#scanner);
		this.charts.follow(dt, this.mode === 'overview' && !this.#flight.active);
		if (this.stage.measure(dt, this.mode !== 'intro') && this.quality === 'high') this.setQuality('low');
		perfTracker.track('canvas:system', start);
	};

	/** Compiles every hidden object unculled so a survey or a trip never stalls. Runs under the map's arrival run. */
	async #compileHidden() {
		const hidden: Object3D[] = [...this.#system.bodies.flatMap(body => (body.orbit ? [body.group, body.orbit] : [body.group])), ...this.#system.signalSprites, this.#signal, ...this.#outposts.objects, this.#route.line, this.#route.preview, this.#drive.group, this.#emitter.group, this.#scanner.group, ...(this.#companion ? [this.#companion.sprite] : [])];
		const states: [Object3D, boolean, boolean][] = [];
		/** The ship is fully built, so its wireframe stays out: it would compile a shader that is never drawn. */
		for (const root of [...hidden, this.#ship.group])
			root.traverse(object => {
				states.push([object, object.visible, object.frustumCulled]);
				if (hidden.includes(root)) object.visible = true;
				object.frustumCulled = false;
			});
		const { scene } = this.stage;
		scene.visible = false;
		this.#render();
		scene.visible = true;
		await this.stage.compile();
		/** The drive hangs on the ship, which recorded it again already shown: the first record is restored last. */
		for (const [object, visible, culled] of states.reverse()) {
			object.visible = visible;
			object.frustumCulled = culled;
		}
	}

	#leaveSky() {
		this.observing = false;
		this.faint = false;
		this.#eyepiece.hide();
		this.#signal.visible = false;
		/** The way to the clear sky ran the bodies ahead of the wall clock, which the scanner beam still follows. */
		this.#warp = null;
		this.#simTime = sceneTime(Date.now(), scenePace());
		this.#look.clear();
		this.#system.showOrbitLines(this.orbits);
		this.stage.camera.fov = OVERVIEW_FOV;
		this.#look.fovGoal = SKY_FOV;
		this.mode = 'intro';
		this.#fit();
		this.#applyGlare();
	}

	get #looking() {
		return this.mode === 'sky' || this.mode === 'sun';
	}

	#onPointerDown = (event: PointerEvent) => {
		/** A touch pinch goes through OrbitControls, a pending wheel goal would fight it. */
		this.#rig.stopZoom();
		this.stage.input(event.timeStamp);
		this.charts.set(null);
		this.#press = { x: event.clientX, y: event.clientY };
		if (this.#looking) this.#look.press(event);
		else if (event.pointerType === 'touch') this.#rig.touch(event);
	};

	#onPointerMove = (event: PointerEvent) => {
		if (event.buttons) this.stage.input(event.timeStamp);
		if (this.#looking) return this.#look.drag(event, this.stage.camera, this.#size.height, FOV_RANGE);
		if (event.pointerType === 'mouse' && !event.buttons) {
			const pointing = this.mode === 'overview' && !this.#flight.active && event.target === this.#canvas;
			const hovered = pointing && (this.#shipAt(event.clientX, event.clientY) || this.#system.pick(this.stage.camera, this.#canvas.getBoundingClientRect(), event.clientX, event.clientY) !== undefined);
			if (hovered !== this.hovered) this.hovered = hovered;
			if (pointing && !hovered) this.charts.show(event.clientX, event.clientY, CHART_PICK_RADIUS.mouse, Infinity, this.#canvas.getBoundingClientRect());
			else this.charts.set(null);
		}
		const pulled = this.#rig.pinch(event);
		if (pulled !== null) this.#pullOut(pulled, event.timeStamp);
	};

	#onPointerUp = (event: PointerEvent) => {
		this.#look.lift(event.pointerId);
		this.#rig.lift(event.pointerId);
		const press = this.#press;
		this.#press = null;
		if (!press || this.#flight.active || this.mode !== 'overview' || Math.hypot(event.clientX - press.x, event.clientY - press.y) >= 6) return;
		const start = performance.now();
		const onShip = this.#shipAt(event.clientX, event.clientY);
		const target = onShip ? this.#shipBody : this.#system.pick(this.stage.camera, this.#canvas.getBoundingClientRect(), event.clientX, event.clientY);
		if (onShip && this.#trip) this.focusShip();
		else if (target === null) this.overview();
		else if (target !== undefined) {
			/** A body the camera already frames (or the one the parked ship is at, in the ship's view) is only selected, not flown to again. */
			const framed = this.#shipView ? !this.#trip && target === this.#shipBody : target === this.focused;
			if (onShip) this.focusShip();
			else if (!framed) this.focus(target);
			this.selected = target;
		} else if (event.pointerType !== 'mouse') this.charts.show(event.clientX, event.clientY, CHART_PICK_RADIUS.touch, CHART_LABEL_SECONDS, this.#canvas.getBoundingClientRect());
		perfTracker.track('input:system-tap', start);
	};

	#onVisibility = () => this.stage.run(!document.hidden && !this.#paused);

	/** Registered on the capture phase so it stops OrbitControls' own wheel handler, which jumps a whole step per notch. */
	#onWheel = (event: WheelEvent) => {
		event.preventDefault();
		event.stopImmediatePropagation();
		this.stage.input(event.timeStamp);
		const factor = Math.exp(event.deltaY * 0.0008);
		if (this.#looking) return this.#look.zoom(factor, FOV_RANGE);
		if (this.mode !== 'overview' || this.#flight.active) return;
		this.#pullOut(this.#rig.wheel(factor), event.timeStamp);
	};

	/** Shows a surveyed body once baked. One the camera frames was only a signal until now, so it gets its sharp bake (untracked: `setBodies` runs in an effect). */
	#open(index: number, reveal: boolean) {
		this.#system.open(index, reveal, this.orbits && !this.#looking);
		if (untrack(() => this.mode === 'overview' && !this.#flight.active && index === (this.#shipView ? this.#shipSharp : this.focused))) this.#bakes.sharpen(index);
	}

	#orbit(index: number | null) {
		const system = this.#system;
		this.#shipView = false;
		this.focused = index;
		this.#rig.hold(system.positionOf(index), system.closestOf(index), system.widest(index));
	}

	#orbitShip() {
		const { group, radius } = this.#ship;
		this.#shipView = true;
		this.#bakes.settle(this.#shipSharp);
		this.focused = this.#shipFocus;
		this.#rig.hold(group.position, radius * SHIP_CLOSEST, this.#shipWidest());
	}

	/** `dt` is 0 when the ship is placed between frames, which leaves its heading as it is. */
	#placeShip(dt = 0) {
		const clock = this.#clock;
		clock.dt = dt;
		clock.now = Date.now();
		clock.rate = scenePace();
		clock.scene = this.#simTime;
		this.#route.place(this.#ship, this.#system, this.#shipBody, this.#trip, clock);
		this.#drive.update(clock.now, this.#trip !== null);
	}

	#sharp(index: number | null) {
		return index !== null && this.#system.drawn(index) ? index : null;
	}

	get #shipSharp() {
		return this.#sharp(this.#trip ? null : this.#shipBody);
	}

	/** A ship on a trip is around no body: the view follows the ship alone, wide enough for the whole system wherever it flies. */
	get #shipFocus() {
		return this.#trip ? null : this.#shipBody;
	}

	#shipWidest() {
		return this.#trip ? 2 * this.#system.widest(null) : this.#system.widest(this.#shipBody);
	}

	#playIntro(shipFocus: boolean) {
		this.stage.camera.position.copy(this.#system.overviewPosition());
		this.stage.camera.lookAt(ORIGIN);
		this.mode = 'intro';
		this.#opening = true;
		if (shipFocus) this.#flyToShip(INTRO_SECONDS);
		else this.#flyToBody(this.#shipBody, INTRO_SECONDS);
	}

	#pullOut(amount: number, time: number) {
		if (this.#paused || this.mode !== 'overview' || this.#flight.active) return;
		if (!this.#rig.pull.add(amount, time)) return;
		this.#onZoomOut();
	}

	#render() {
		/** The sky and the markers follow after the camera moved: a frame behind, they slide against the bodies on each zoom step. */
		const looking = this.#looking;
		this.#sky.follow(this.stage.camera, this.#size.height, looking);
		this.#markers.update(this.stage.camera, this.#size.height, looking);
		this.stage.camera.updateMatrixWorld();
		this.stage.render(this.#sun, this.#size.height, BLOOM_EVERY);
	}

	#shipAt(clientX: number, clientY: number) {
		const rect = this.#canvas.getBoundingClientRect();
		return hitSize(this.#ship.group.position, this.#ship.radius, SHIP_PICK_RADIUS, this.stage.camera, rect, clientX, clientY, this.#projected) >= 0;
	}

	#updateFlight(dt: number) {
		const t = this.#flight.step(dt, this.stage.camera);
		if (this.#warp) {
			this.#simTime = this.#warp.from + (this.#warp.to - this.#warp.from) * t;
			if (t >= 1) this.#warp = null;
		}
		this.#flight.finish();
	}

	/** While the Sun is still to find the sky drifts with the ship's orbit and the signal sits on the Sun's direction: held in the reticle it fills the ring and the view settles on the Sun. */
	#updateSky(dt: number) {
		const searching = this.mode === 'sky';
		if (searching) this.#look.yaw -= SKY_DRIFT * dt;
		this.#look.apply(this.stage.camera, this.#watch.spot(), dt);
		if (!searching) return;

		const signal = this.#signal;
		const { direction: sun, faint } = this.#sol;
		/** The sky group follows the camera, so a star is `STAR_DISTANCE` away along its direction. */
		signal.position.copy(sun).multiplyScalar(STAR_DISTANCE).add(this.stage.camera.position);
		signal.scale.setScalar((2 * Math.tan(MathUtils.degToRad(this.stage.camera.fov) / 2) * STAR_DISTANCE * SIGNAL_SIZE) / this.#size.height);
		const behind = behindCamera(signal.position, this.stage.camera, this.#projected);
		const projected = this.#projected.copy(signal.position).project(this.stage.camera);
		const tooFaint = this.#eyepiece.update(dt, projected, behind, this.#size.width, this.#size.height, this.stage.camera.fov, faint);
		if (tooFaint !== this.faint) this.faint = tooFaint;
		if (this.#eyepiece.progress < 1) return;
		this.#eyepiece.hide();
		signal.visible = false;
		const toSun = this.#aim.copy(signal.position).sub(this.stage.camera.position).normalize();
		this.#look.pitch = MathUtils.clamp(Math.asin(toSun.y), -MAX_PITCH, MAX_PITCH);
		this.#look.yaw = Math.atan2(toSun.x, toSun.z);
		this.#look.fovGoal = SUN_FOV;
		this.mode = 'sun';
		this.#onSun();
	}

	#updateOverview(dt: number) {
		const focus = this.#shipView ? this.#ship.group.position : this.#system.positionOf(this.focused);
		this.#rig.follow(focus, dt);
	}
}
