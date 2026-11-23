import { prefersReducedMotion } from 'svelte/motion';
import { texture } from 'three/tsl';
import { MathUtils, type Texture, type TextureNode, Vector3, type WebGPURenderer } from 'three/webgpu';
import { CLICKABLE_OBJECTS, CosmosEras } from '#data/cosmos.js';
import { guestStarSpot } from '#data/guestStars.js';
import { STARS_BY_ID } from '#data/stars.js';
import { STAR_CHART_TARGETS } from '#data/starship.js';
import { perfTracker } from '#helpers/perf/perfTracker.js';
import { Body, BODY_LOOKS } from './bodies.js';
import { CameraFlight, type FlightPivot } from './cameraFlight.js';
import { CHART_LABEL_SECONDS, CHART_PICK_RADIUS, ChartLabels } from './chartLabels.svelte.js';
import { ChartStar, chartStarField } from './chartStar.js';
import type { BenchOptions, BenchScenario, CosmosTuning } from './CosmosBench.js';
import { Eyepiece, type EyepieceHud, MIN_ELONGATION, SKY_DRIFT } from './eyepiece.js';
import { GlareMeter } from './glareMeter.js';
import { GUEST_MARGIN, GuestStarFlare } from './guestStar.js';
import { direction, LookAround } from './lookAround.js';
import { bakeSurfaces, liveSurface, loadSurface, loadSurfaces, SHARP } from './maps.js';
import { OrbitRig } from './orbitRig.js';
import { DAY_MS, J2000, orbitFade } from './orbits.js';
import { BLOOM_STRENGTH, type CosmosQuality, createRenderer, MAX_PIXEL_RATIO, SceneStage } from './sceneStage.svelte.js';
import { detail, realism, REALISTIC_PACE } from './shading.js';
import { ShipDock } from './shipDock.js';
import { Nebula, Sky } from './sky.js';
import { SolarSystem, toward } from './solarSystem.js';
import { DEEP_SKY_DISTANCE, EARTH_ORBIT, EARTH_RADIUS, EARTH_YEAR, GALAXY_CORE, ORIGIN, SKY_DISTANCE, UP } from './space.js';
import { signalSprite } from './sprites.js';
import type { ShipParts } from './starship.js';

type CosmosMode = 'discovery' | 'intro' | 'observe' | 'overview';
type Target = Body | ChartStar | Nebula;

interface CosmosOptions {
	/** Ids of the objects already in the sky, the others stay hidden until discovered. */
	discovered: readonly string[];
	/** Object to start on, skipping the intro, so a reload lands back where the player was. */
	focus?: string;
	hud: EyepieceHud;
	limit: number;
	/** Surfaces drawn from their shaders instead of their baked maps, to see edits without baking. */
	live?: readonly string[];
	/** Called once a chart star's signal is fully resolved, with its id. */
	onChart: (starId: string) => void;
	/** Called with the screen position of a tap on the object the camera already orbits, once its panel is open. */
	onClick: (id: string, x: number, y: number) => void;
	/** Called once the signal is fully resolved, as the object starts condensing. */
	onDiscover: (id: string) => void;
	/** Called with the screen position of a tap that caught the guest star. */
	onGuestStar: (x: number, y: number) => void;
	/** Called by a tap on the ship, near enough to its center or its outline, picked before the sky behind it. */
	onShip: () => void;
	/** Called when the player keeps zooming out past the widest view of the overview, see `OrbitRig`. */
	onZoomOut: () => void;
	orbits: boolean;
	/** The quality the player picked, without one the scene starts high and drops to low by itself if its first seconds run slow. */
	quality?: CosmosQuality;
	realistic: boolean;
	/** Progress of each part of the starship if it is already built at startup, so its shaders compile with the first frame. */
	ship?: ShipParts;
	/** Records the GPU time of every render pass, which the benchmark reads. */
	timestamps?: boolean;
}

const DEFAULT_TUNING: CosmosTuning = { bloom: 0.5, bloomEvery: 2, idleCap: true, pixelRatio: MAX_PIXEL_RATIO };
/** At the eyepiece the bloom stays a soft halo, the Sun would dazzle the player hunting a faint signal. */
const OBSERVE_BLOOM_STRENGTH = 0.25;
/** Observation zoom range, a wider view stretches the sky like a fisheye. */
const FOV_RANGE = [12, 55] as const;
/** Looking at a nebula zooms further, the Crab is a third of a degree wide. */
const GAZE_FOV_RANGE = [2, 55] as const;
const SIGNAL_SIZE = 44;
const ORBIT_FADE = 0.2;
const CLICKABLE = new Set(CLICKABLE_OBJECTS.map(object => object.id));
/**
 * A flight that starts and ends within this distance of the Earth turns around it: a straight line between two sides of the globe (the ship's
 * view and an eyepiece facing a star behind the Earth) cuts through it. It covers the home view, 16 away.
 */
const EARTH_NEIGHBOURHOOD = 24;

/**
 * The sky of the Cosmos realm around the Earth: an observation mode where the player keeps a signal inside the telescope reticle,
 * then the discovered object condenses out of it and stays in the system.
 * @example const scene = await CosmosScene.create(canvas, { discovered: ['moon'], hud: { arrow, progress }, onDiscover });
 */
export class CosmosScene {
	/** The signal is in the reticle but needs a narrower field of view to resolve. */
	faint = $state(false);
	focused = $state('earth');
	/** A guest star is flaring in the sky. */
	guestStar = $state(false);
	hovered = $state<string | null>(null);
	/** The pointer is over the ship, which `onShip` answers to. */
	shipHovered = $state(false);
	mode = $state<CosmosMode>('intro');
	orbits = $state(true);
	quality = $state<CosmosQuality>('high');
	realistic = $state(false);
	revealed = $state<string | null>(null);
	/** Object whose info panel is open, the view clears it to close the panel. */
	selected = $state<string | null>(null);

	/** The name of the chart star under the pointer or a tapped finger, which `Cosmos.svelte` reads. */
	readonly charts: ChartLabels;
	/** The renderer, camera and loop, which `Cosmos.svelte` and the dev tools read the backend and the FPS from. */
	readonly stage: SceneStage;

	/** Baked map reads by surface id, `#sharpen` swaps their texture. */
	readonly #albedoMaps = new Map<string, TextureNode>();
	readonly #canvas: HTMLCanvasElement;
	/** The starship parked by the Earth, `#shipView` below is the camera's side of it. */
	readonly #dock: ShipDock;
	readonly #eyepiece: Eyepiece;
	readonly #flare = new GuestStarFlare();
	readonly #flight = new CameraFlight();
	/** Scratch of the look point of the flight to the eyepiece. */
	readonly #heading = new Vector3();
	/** The camera at the eyepiece, on a nebula or on a measured star: it stands beside the Earth and turns on the spot. */
	readonly #look = new LookAround(55);
	readonly #meter: GlareMeter;
	/** What `#observerPosition` returns, so a caller uses it before asking again. */
	readonly #observer = new Vector3();
	readonly #onChart: (starId: string) => void;
	readonly #onClick: (id: string, x: number, y: number) => void;
	readonly #onDiscover: (id: string) => void;
	readonly #onGuestStar: (x: number, y: number) => void;
	readonly #onShip: () => void;
	readonly #onZoomOut: () => void;
	readonly #pivot: FlightPivot;
	readonly #rig: OrbitRig;
	readonly #signal = signalSprite();
	readonly #sky: Sky;
	readonly #solar: SolarSystem;

	/** Nebula looked at from beside the Earth, the camera can't orbit something that far. Also the chart star just measured, while its card is up. */
	#gaze: ChartStar | Nebula | null = null;
	/** The benchmark or a freeze owns the loop, a tab coming back to the foreground must not restart it. */
	#held = false;
	#paused = false;
	/** A dev viewer draws over the scene: apart from `#paused`, which the Cosmos view owns and resets on its own. */
	#covered = false;
	/** Where a pointer went down outside observation, a release close to it is a click. */
	#press: { x: number; y: number } | null = null;
	/** The farthest the orbit controls zoom out, which the ship view narrows to its framing. */
	#reach = 0;
	#realismGoal = 0;
	/** The discovered object condensing, plus the companions growing in with it. */
	#revealing: (Body | Nebula)[] = [];
	/** The body drawn with its sharp map, `map` stays null while it loads. */
	#sharp: { base: Texture; id: string; map: Texture | null } | null = null;
	/**
	 * The camera follows the ship instead of `focused`, which then stays `earth`: the ship is no sky object, so no panel, label or
	 * look-up by id ever sees it. Every other focus, and `observe`, ends it.
	 */
	#shipView = $state(false);
	#simTime = 0;
	#target: Target | null = null;
	#tuning: CosmosTuning = { ...DEFAULT_TUNING, pixelRatio: Math.min(devicePixelRatio, DEFAULT_TUNING.pixelRatio) };
	/** Sky clock fast-forward played during a flight, it carries a target out of the Sun's glare. */
	#warp: { from: number; to: number } | null = null;

	private constructor(
		canvas: HTMLCanvasElement,
		renderer: WebGPURenderer,
		{ discovered, focus, hud, limit, onChart, onClick, onDiscover, onGuestStar, onShip, onZoomOut, orbits, quality, realistic, ship }: CosmosOptions,
		maps: Map<string, Texture>,
	) {
		this.#canvas = canvas;
		this.#eyepiece = new Eyepiece(hud);
		this.#onChart = onChart;
		this.#onClick = onClick;
		this.#onDiscover = onDiscover;
		this.#onGuestStar = onGuestStar;
		this.#onShip = onShip;
		this.#onZoomOut = onZoomOut;
		this.stage = new SceneStage(canvas, renderer, () => this.#fit());
		this.#dock = new ShipDock(this.stage.scene);
		const sinceJ2000 = (Date.now() - J2000) / DAY_MS;
		const albedo = (id: string) => {
			const map = maps.get(id);
			if (!map) return liveSurface(id);
			const node = texture(map);
			this.#albedoMaps.set(id, node);
			return node.rgb;
		};
		this.#sky = new Sky(albedo, limit, discovered);
		this.#solar = new SolarSystem({ albedo, camera: this.stage.camera, discovered, maps, nebulae: this.#sky.nebulae, scene: this.stage.scene, sinceJ2000 });
		this.#meter = new GlareMeter(this.stage.camera);
		this.#pivot = { around: this.#solar.earth.position, within: EARTH_NEIGHBOURHOOD };
		this.charts = new ChartLabels(STAR_CHART_TARGETS.map(id => new ChartStar(STARS_BY_ID[id])), this.stage.camera);
		this.#sky.group.add(chartStarField(this.charts.stars));
		this.orbits = orbits;
		orbitFade.value = orbits ? 1 : 0;
		this.#solar.showOrbits(orbits);
		this.realistic = realistic;
		realism.value = this.#realismGoal = realistic ? 1 : 0;
		/** The uniform is shared with the star systems' scene, which may have left it low. */
		detail.value = quality === 'low' ? 0 : 1;
		this.stage.scene.add(this.#sky.group, this.#solar.markers.sprite, this.#signal, this.#flare.sprite);

		this.#rig = new OrbitRig(this.stage.camera, canvas);
		this.#rig.controls.minDistance = 3;
		this.#fitZoomRange();

		this.#place();
		if (ship) this.setShip(ship);
		this.#fit();

		const nebula = focus ? this.#sky.nebulae.get(focus) : undefined;
		if (nebula?.discovered) {
			this.#lookAt(nebula);
			this.stage.camera.fov = nebula.fov;
			this.mode = 'overview';
		} else if (focus && this.#solar.pickable().includes(focus)) {
			this.stage.camera.position.copy(this.#solar.viewpoint(focus));
			this.stage.camera.lookAt(this.#solar.positionOf(focus)!);
			this.#orbit(focus);
			this.mode = 'overview';
		} else this.#playIntro();
		this.#adapt(1);
		if (quality) this.setQuality(quality);
	}

	/**
	 * Startup phases land in the performance timeline as `cosmos:*` measures, the startup benchmark reads them. A build that throws frees
	 * what it holds before rethrowing, so a retry starts from nothing.
	 */
	static async create(canvas: HTMLCanvasElement, options: CosmosOptions) {
		const start = performance.now();
		const renderer = createRenderer(canvas, { trackTimestamp: options.timestamps });
		let scene: CosmosScene | undefined;
		try {
			const [maps] = await Promise.all([
				loadSurfaces(options.live ?? []).finally(() => performance.measure('cosmos:textures', { start })),
				renderer.init().finally(() => performance.measure('cosmos:device', { start })),
			]);
			const building = performance.now();
			const built = new CosmosScene(canvas, renderer, options, maps);
			scene = built;
			built.stage.listen({
				down: built.#onPointerDown,
				frame: built.#frame,
				move: built.#onPointerMove,
				up: built.#onPointerUp,
				visibility: built.#onVisibility,
				wheel: built.#onWheel,
			});
			const constructed = performance.now();
			/**
			 * The build and the first render are two tasks with a frame in between: in one task they blocked 1.3 s at 4x CPU throttle. The 1 ms
			 * delay queues the render behind the timers that came due during the build, a zero delay runs before them.
			 */
			await new Promise<void>(resolve => setTimeout(resolve, 1));
			const compiling = performance.now();
			built.#compileHidden();
			performance.measure('cosmos:build', { end: constructed, start: building });
			performance.measure('cosmos:compile', { start: compiling });
			performance.measure('cosmos:ready', { start });
			built.stage.run(true);
			return built;
		} catch (error) {
			/** A renderer that never initialized has nothing to dispose and rejects. */
			if (scene) scene.dispose();
			else renderer.dispose().catch(() => {});
			throw error;
		}
	}

	/** Dev only: renders every surface map for `static/cosmos/`. */
	bakeSurfaces() {
		return bakeSurfaces(this.stage.renderer);
	}

	/** Dev only: times every tuning variant on fixed views with the GPU's timestamps, see `CosmosBench.ts`. Needs `timestamps`. */
	async bench(options?: Partial<BenchOptions>) {
		if (this.mode !== 'overview') throw new Error('The benchmark starts from the overview.');
		const { runBench } = await import('./CosmosBench.js');
		const restore = this.#snapshot();
		this.setQuality('high');
		this.stage.run(false);
		this.#held = true;
		try {
			return await runBench(
				{
					defaults: DEFAULT_TUNING,
					loop: on => this.stage.run(on),
					render: () => this.#render(),
					renderer: this.stage.renderer,
					restore,
					stage: scenario => this.#stage(scenario),
					tune: tuning => this.tune(tuning),
				},
				options,
			);
		} finally {
			this.#held = false;
			restore();
			this.#onVisibility();
		}
	}

	/** Catches the guest star the way a tap on it does, reporting its screen position (the view's center while it is behind the camera). False when none is up. */
	catchGuestStar(): boolean {
		if (!this.#flare.visible || this.mode !== 'overview') return false;
		const { height, left, top, width } = this.#canvas.getBoundingClientRect();
		const point = this.#flare.point(this.stage.camera, { height, left, top, width }) ?? { x: left + width / 2, y: top + height / 2 };
		this.#hideFlare();
		this.#onGuestStar(point.x, point.y);
		return true;
	}

	/** Closes the discovery card, the camera keeps orbiting the new object and its info panel opens. A measured star has no panel, the view goes home. */
	continue() {
		if (this.mode !== 'discovery') return;
		this.mode = 'overview';
		if (this.#gaze instanceof ChartStar) {
			this.#gaze = null;
			this.#flyTo(() => this.#solar.overviewPosition(), () => this.#solar.earth.position, 50, 2.4, () => this.#enterOverview());
		} else this.selected = this.revealed;
	}

	dispose() {
		this.#rig.dispose();
		this.#sharp?.map?.dispose();
		this.#sharp = null;
		this.stage.dispose();
	}

	/** Flies to an object and orbits it from then on, or looks at a nebula from beside the Earth, `earth` goes back to the home view. */
	focus(id: string) {
		if (this.mode !== 'overview') return;
		const nebula = this.#sky.nebulae.get(id);
		if (nebula) {
			if (!nebula.discovered) return;
			this.#shipView = false;
			this.selected = id;
			this.#gazeAt(nebula);
			return;
		}
		if (!this.#solar.positionOf(id)) return;
		this.#gaze = null;
		this.#shipView = false;
		this.selected = id;
		this.#flyTo(() => this.#solar.viewpoint(id), () => this.#solar.positionOf(id)!, 50, 2.2, () => this.#orbit(id));
	}

	/**
	 * Flies to the starship parked by the Earth and follows it from there. Works from the overview whatever the camera is doing (orbiting an
	 * object, mid-flight, gazing at a nebula), and only while the ship is shown. Does nothing when the camera is already on the ship or on its way.
	 */
	focusShip() {
		if (this.mode !== 'overview' || this.#shipView || !this.#dock.visible) return;
		perfTracker.action('cosmos:ship');
		const dock = this.#dock;
		this.#gaze = null;
		this.#shipView = true;
		this.focused = 'earth';
		this.selected = null;
		this.#sharpen();
		this.#flyTo(() => dock.viewpoint(), () => dock.centre, 50, 2.2, () => dock.hold(this.#rig, this.stage.camera));
	}

	/** Dev only: stops on a benchmark view, so screenshots of two variants show the exact same frame. A reload resumes. */
	freeze(scenario: BenchScenario) {
		this.#held = true;
		this.#stage(scenario);
		this.#render();
		/** After the render, which restarts three's internal loop. */
		this.stage.run(false);
	}

	/** Flies the ship view back to the Earth-centred home view without opening the Earth's panel. */
	leaveShip() {
		if (!this.#shipView) return;
		this.focus('earth');
		this.selected = null;
	}

	/**
	 * Flies next to the Earth and hands the view to the player, `pay` runs once accepted and can still refuse.
	 * Runs in intro mode so the overview HUD can't redirect it.
	 */
	observe(id: string, pay: () => boolean): boolean {
		const target = this.#solar.bodies.get(id) ?? this.#sky.nebulae.get(id) ?? this.charts.stars.find(({ star }) => star.id === id);
		if (!target || target.discovered || this.mode !== 'overview' || !pay()) return false;
		this.mode = 'intro';
		this.selected = null;
		this.#gaze = null;
		this.#shipView = false;
		this.#target = target;
		this.#warp = { from: this.#simTime, to: this.#clearOfSun(target) };
		/** The starting view is aimed where the target will be once the warp ends, the flight lands looking past it. */
		const aim = () => {
			const toTarget = toward(target, this.#observerPosition());
			return { pitch: Math.asin(toTarget.y) + 0.35, yaw: Math.atan2(toTarget.x, toTarget.z) + 1.1 };
		};
		const look = () => {
			const { pitch, yaw } = aim();
			return this.#observerPosition().add(direction(yaw, pitch, this.#heading));
		};
		this.#flyTo(() => this.#observerPosition(), look, 50, 2.4, () => {
			({ pitch: this.#look.pitch, yaw: this.#look.yaw } = aim());
			this.#eyepiece.progress = 0;
			this.#look.fovGoal = 50;
			this.#signal.visible = true;
			this.mode = 'observe';
			this.#applyGlare();
		});
		return true;
	}

	onScreen(): { id: string; x: number; y: number }[] {
		if (this.mode === 'observe' || this.mode === 'intro') return [];
		return this.#solar.onScreen(this.#canvas.clientWidth, this.#canvas.clientHeight);
	}

	setBuilding(building: boolean) {
		this.#solar.earth.beacon.visible = building;
	}

	/** Eases the sky toward a limiting magnitude, the bright field and Milky Way first, then deep-sky objects and faint stars. */
	setLimit(limit: number) {
		this.#sky.limit = limit;
	}

	/** Fades the orbit lines in or out over `ORBIT_FADE`, the asteroid belt and the planet dots stay. */
	setOrbits(orbits: boolean) {
		this.orbits = orbits;
		if (orbits) this.#solar.showOrbits(true);
	}

	/** Stops the render loop while something covers the view, like a modal. */
	setPaused(paused: boolean) {
		if (paused === this.#paused) return;
		this.#paused = paused;
		/** A view coming back from the star map is still at its widest: one more notch must not open the map again. */
		this.#rig.pull.reset();
		if (paused) this.charts.set(null);
		this.#onVisibility();
	}

	/** Stops the render loop while a dev viewer covers the scene, independent of `setPaused`. */
	hold(on: boolean) {
		this.#covered = on;
		this.#onVisibility();
	}

	/**
	 * Low drops bloom, the Milky Way dome, clouds, atmosphere, hazes, corona, limb darkening, earthshine and sharp maps, and keeps 1/4 of the stars.
	 * Any set quality ends the slow-start probe, so it never overrides the player's pick.
	 */
	setQuality(quality: CosmosQuality) {
		const high = quality === 'high';
		this.stage.endProbe();
		this.quality = quality;
		detail.value = high ? 1 : 0;
		this.#solar.earth.setQuality(high);
		this.#sky.setQuality(high);
		this.stage.scene.traverse(object => {
			if (object.userData.highOnly) object.visible = high;
		});
		this.#sharpen();
		this.tune({ pixelRatio: high ? Math.min(devicePixelRatio, DEFAULT_TUNING.pixelRatio) : 1 });
	}

	/**
	 * Cross-fades to real sunlight: inverse-square falloff under an exposure that adapts to the viewed body, black night sides, no drawn
	 * limbs, no corona outside an eclipse, steady stars. The clock slows to `REALISTIC_PACE`.
	 */
	setRealistic(realistic: boolean) {
		this.realistic = realistic;
		this.#realismGoal = realistic ? 1 : 0;
	}

	/** Shows the starship with the progress of each part, or hides it with `null`: a ship view on it goes back to the Earth. */
	setShip(parts: ShipParts | null) {
		this.#dock.set(parts);
		if (parts) this.#dock.place(this.#solar.earth.position);
		else this.leaveShip();
	}

	/** Shows only the first `share` of the ship's parts in build order, `setShip` shows them all again. */
	revealShip(share: number) {
		this.#dock.reveal(share);
	}

	/** Rings the deep-sky objects of the given sources, the ones whose forges are running. */
	setSiteRings(sites: readonly string[]) {
		this.#sky.rings.set(sites);
	}

	/** Tells the scene whether the shipyard sheet is open: on a wide screen the ship then moves to the free side of the screen. */
	setShipSheet(open: boolean) {
		this.#dock.sheet = open;
	}

	/** Whether the camera is on the ship, from the start of its flight until another focus ends it. */
	get shipView() {
		return this.#shipView;
	}

	/**
	 * Flares a guest star where the canvas is what the browser finds, since the Sky list, the object panel and the phone sheets cover
	 * different parts of it per screen. False while one is up, the view isn't a settled overview or no free point turned up (next try a second later).
	 */
	spawnGuestStar(): boolean {
		if (this.mode !== 'overview' || this.#flight.active || this.#flare.visible) return false;
		const { height, left, top, width } = this.#canvas.getBoundingClientRect();
		const spot = guestStarSpot(width, height, GUEST_MARGIN, (x, y) => document.elementFromPoint(left + x, top + y) === this.#canvas);
		if (!spot) return false;
		this.#flare.show(this.#flare.aim(spot.x, spot.y, width, height, this.stage.camera), prefersReducedMotion.current);
		this.guestStar = true;
		perfTracker.action('cosmos:guest-star');
		return true;
	}

	/** Gives up on the signal and flies back to the home view, the progress is lost. */
	stopObserving() {
		if (this.mode !== 'observe') return;
		this.#target = null;
		this.#hideSignal();
		this.mode = 'intro';
		this.#applyGlare();
		this.#flyTo(() => this.#solar.overviewPosition(), () => this.#solar.earth.position, 50, 2.4, () => this.#enterOverview());
	}

	tune(tuning: Partial<CosmosTuning>) {
		this.#tuning = { ...this.#tuning, ...tuning };
		if (this.#tuning.bloom) this.stage.bloom.setResolutionScale(this.#tuning.bloom);
		this.stage.renderer.setPixelRatio(this.#tuning.pixelRatio);
		this.#applyGlare();
		this.#fit();
	}

	/** The exposure follows the followed body's distance from the Sun (the camera's outside the overview), the glare the body and the Sun. */
	#adapt(ease: number) {
		const { camera } = this.stage;
		const viewed = this.#flight.active || this.#gaze || this.mode === 'intro' || this.mode === 'observe' ? camera.position : this.#rig.controls.target;
		const followed = (this.mode === 'overview' || this.mode === 'discovery') && !this.#flight.active && !this.#gaze && this.focused !== 'sun';
		this.#meter.adapt(viewed, ease, followed ? this.#solar.positionOf(this.focused)! : null, followed ? this.#solar.radiusOf(this.focused) : 0);
	}

	/** Bloom and the corona, off in low quality, the eyepiece drops the corona and dims the bloom. */
	#applyGlare() {
		const high = this.quality === 'high';
		const observing = this.mode === 'observe';
		this.#solar.sun.corona = high && !observing && realism.value < 1;
		this.stage.setBloom(high && this.#tuning.bloom > 0, observing ? OBSERVE_BLOOM_STRENGTH : BLOOM_STRENGTH);
	}

	/** Earliest sky clock within a year where the target is `MIN_ELONGATION` from the Sun, or 90% of an inner planet's widest angle (Mercury ~23°). */
	#clearOfSun(target: Target) {
		const inner = target instanceof Body && target.around === 'sun' && target.look.distance < EARTH_ORBIT;
		const widest = inner ? Math.asin(target.look.distance / EARTH_ORBIT) * 0.9 : Infinity;
		const needed = Math.min(MIN_ELONGATION, widest);
		const now = this.#simTime;
		let clear = now;
		for (let time = now; time < now + EARTH_YEAR; time += 2) {
			this.#solar.place(time);
			const earth = this.#solar.earth.position;
			if (toward(target, earth).angleTo(earth.clone().negate()) >= needed) {
				clear = time;
				break;
			}
		}
		this.#place();
		return clear;
	}

	/**
	 * Renders one frame with every hidden body drawn at a near-zero scale, plus the sky depth the limit doesn't reach yet, so a
	 * discovery or a wider aperture never stalls on compiling a shader.
	 */
	#compileHidden() {
		const flare = this.#flare.visible;
		const restoreShip = this.#dock.compileAll();
		const restoreSolar = this.#solar.showHidden();
		this.#flare.sprite.visible = true;
		this.#sky.showDepth(true);
		this.stage.draw();
		this.#flare.sprite.visible = flare;
		restoreShip();
		restoreSolar();
		this.#sky.showDepth();
	}

	#enterOverview() {
		this.#gaze = null;
		this.#orbit('earth');
		this.mode = 'overview';
	}

	#fit() {
		const { clientHeight, clientWidth } = this.#canvas;
		if (this.stage.resize(clientWidth, clientHeight)) this.#dock.fit(this.stage.camera, clientWidth, clientHeight);
	}

	/** The farther the discoveries reach from the Sun, the farther the view pulls back. */
	#fitZoomRange() {
		const reach = this.#solar.reach();
		this.#rig.controls.maxDistance = this.#reach = reach * 1.8;
		this.stage.camera.far = reach * 3.6 + SKY_DISTANCE;
		this.stage.camera.updateProjectionMatrix();
	}

	#flyTo(to: () => Vector3, look: () => Vector3, fov: number, duration: number, onEnd = () => {}) {
		this.#rig.release();
		this.#flight.start(this.stage.camera, to, look, fov, duration, onEnd, this.#pivot);
	}

	#frame = (now: number) => {
		const dt = this.stage.tick(now, this.#tuning.idleCap && this.mode === 'overview' && !this.#flight.active);
		if (dt === null) return;
		const start = performance.now();
		this.#simTime += dt * REALISTIC_PACE ** realism.value;
		this.#place();
		this.#sky.update(dt);

		const fadeGoal = this.orbits ? 1 : 0;
		if (orbitFade.value !== fadeGoal) {
			orbitFade.value = MathUtils.clamp(orbitFade.value + Math.sign(fadeGoal - orbitFade.value) * (dt / ORBIT_FADE), 0, 1);
			if (orbitFade.value === 0) this.#solar.showOrbits(false);
		}
		if (realism.value !== this.#realismGoal) {
			realism.value = MathUtils.clamp(realism.value + Math.sign(this.#realismGoal - realism.value) * dt * 2, 0, 1);
			this.#applyGlare();
		}

		if (this.#flight.active) this.#updateFlight(dt);
		else if (this.#gaze) this.#updateEyepiece(dt);
		else if (this.mode === 'overview' || this.mode === 'discovery') this.#updateOverview(dt);
		else if (this.mode === 'observe') this.#updateObserve(dt);
		this.#dock.shift(dt, this.#shipView, this.stage.camera, this.#canvas.clientWidth, this.#canvas.clientHeight);
		this.#adapt(1 - Math.exp(-dt * 3));
		if (this.#flare.visible && (this.mode !== 'overview' || !this.#flare.update(dt))) this.#hideFlare();
		if (this.#revealing.length) {
			for (const body of this.#revealing) body.updateReveal(dt);
			this.#revealing = this.#revealing.filter(body => body.revealTime >= 0);
		}

		this.#render();
		/** After the render, which brings the camera's matrices up to date for the projection. */
		this.charts.follow(dt, this.mode === 'overview' && !this.#flight.active);
		if (this.stage.measure(dt, this.mode !== 'intro') && this.quality === 'high') this.setQuality('low');
		perfTracker.track('canvas:cosmos', start);
	};

	/** Flies to the view of a nebula from beside the Earth, see `#lookAt`. */
	#gazeAt(nebula: Nebula) {
		/** Set before the flight, so `#observerPosition` already stands on the side of the Earth facing it. */
		this.#gaze = nebula;
		const look = () => this.#observerPosition().addScaledVector(nebula.direction, 10);
		this.#flyTo(() => this.#observerPosition(), look, nebula.fov, 2.4, () => this.#lookAt(nebula));
	}

	#hideFlare() {
		this.#flare.hide();
		this.guestStar = false;
	}

	#hideSignal() {
		this.#signal.visible = false;
		this.#eyepiece.hide();
		this.faint = false;
	}

	/** Holds the camera beside the Earth on a nebula, dragging looks around and zooming narrows the field like at the eyepiece. */
	#lookAt(nebula: Nebula) {
		this.#gaze = nebula;
		this.focused = nebula.object.id;
		this.#look.yaw = Math.atan2(nebula.direction.x, nebula.direction.z);
		this.#look.pitch = Math.asin(nebula.direction.y);
		this.#look.fovGoal = nebula.fov;
		this.#sharpen();
	}

	/**
	 * Just above the side of the Earth facing the target (the day side for Mercury and Venus), so the Earth never hides it while searching.
	 * It never stands under the Earth: for a target of the southern sky it stays over the equator and looks down, the globe is behind it
	 * either way, and the flight there never dives under the planet.
	 */
	#observerPosition() {
		const earth = this.#solar.earth.position;
		const aimed = this.#target ?? this.#gaze;
		const facing = aimed ? toward(aimed, earth, this.#observer) : this.#observer.crossVectors(UP, earth).normalize();
		if (facing.y < 0) facing.setY(0).normalize();
		return facing.multiplyScalar(EARTH_RADIUS * 1.7).addScaledVector(UP, 0.4).add(earth);
	}

	#onPointerDown = (event: PointerEvent) => {
		/** A touch pinch goes through OrbitControls, a pending wheel goal would fight it. */
		this.#rig.stopZoom();
		this.stage.input(event.timeStamp);
		this.charts.set(null);
		if (this.mode !== 'observe') this.#press = { x: event.clientX, y: event.clientY };
		if (this.mode === 'observe' || this.#gaze) this.#look.press(event);
		else if (event.pointerType === 'touch') this.#rig.touch(event);
	};

	#onPointerMove = (event: PointerEvent) => {
		if (event.buttons) this.stage.input(event.timeStamp);
		if (event.pointerType === 'mouse' && !event.buttons) {
			const pointing = this.mode === 'overview' && !this.#flight.active && event.target === this.#canvas;
			const rect = this.#canvas.getBoundingClientRect();
			const onShip = pointing && this.#dock.at(this.stage.camera, rect, event.clientX, event.clientY);
			const hovered = pointing && !onShip ? this.#solar.objectAt(rect, event.clientX, event.clientY) : null;
			if (hovered !== this.hovered) this.hovered = hovered;
			if (onShip !== this.shipHovered) this.shipHovered = onShip;
			if (pointing && !onShip && !hovered) this.charts.show(event.clientX, event.clientY, CHART_PICK_RADIUS.mouse, Infinity, rect);
			else this.charts.set(null);
		}
		const pulled = this.#rig.pinch(event);
		if (pulled !== null) this.#pullOut(pulled, event.timeStamp);
		if (this.mode === 'observe' || this.#gaze) this.#look.drag(event, this.stage.camera, this.#canvas.clientHeight, this.#gaze ? GAZE_FOV_RANGE : FOV_RANGE);
	};

	#onPointerUp = (event: PointerEvent) => {
		this.#look.lift(event.pointerId);
		this.#rig.lift(event.pointerId);
		const press = this.#press;
		this.#press = null;
		if (!press || this.#flight.active || this.mode !== 'overview' || Math.hypot(event.clientX - press.x, event.clientY - press.y) >= 6) return;
		const start = performance.now();
		const rect = this.#canvas.getBoundingClientRect();
		if (this.#flare.visible && this.#flare.at(this.stage.camera, rect, event.clientX, event.clientY)) {
			this.#hideFlare();
			this.#onGuestStar(event.clientX, event.clientY);
		} else if (this.#dock.at(this.stage.camera, rect, event.clientX, event.clientY)) this.#onShip();
		else {
			const id = this.#solar.objectAt(rect, event.clientX, event.clientY);
			/**
			 * The first tap flies to an object and opens its panel, taps on it once landed count as clicks instead of restarting the flight.
			 * In the ship view `focused` stays the Earth, so a tap on the Earth still flies back to it.
			 */
			if (id) {
				if (id !== this.focused || this.#shipView) this.focus(id);
				else if (this.selected !== id) this.selected = id;
				else if (CLICKABLE.has(id)) this.#onClick(id, event.clientX, event.clientY);
			} else if (event.pointerType !== 'mouse') this.charts.show(event.clientX, event.clientY, CHART_PICK_RADIUS.touch, CHART_LABEL_SECONDS, rect);
		}
		perfTracker.track('input:cosmos-tap', start);
	};

	#onVisibility = () => {
		if (!this.#held) this.stage.run(!document.hidden && !this.#paused && !this.#covered);
	};

	/** Registered on the capture phase so it stops OrbitControls' own wheel handler, which jumps a whole step per notch. */
	#onWheel = (event: WheelEvent) => {
		event.preventDefault();
		event.stopImmediatePropagation();
		this.stage.input(event.timeStamp);
		const factor = Math.exp(event.deltaY * 0.0008);
		if (this.mode === 'observe' || this.#gaze) this.#look.zoom(factor, this.#gaze ? GAZE_FOV_RANGE : FOV_RANGE);
		if (this.mode !== 'overview' || this.#gaze) return;
		this.#pullOut(this.#rig.wheel(factor), event.timeStamp);
	};

	/** Adds a zoom out past the widest view to the pull toward `onZoomOut`, anything else (a zoom in, a zoom within range) starts it over. */
	#pullOut(amount: number, time: number) {
		if (this.#paused || this.mode !== 'overview' || this.#gaze || this.#shipView || this.#flight.active) return;
		if (this.#rig.pull.add(amount, time)) this.#onZoomOut();
	}

	/** Hands the camera to the orbit controls around an object, which then follow it along its orbit. */
	#orbit(id: string) {
		const position = this.#solar.positionOf(id)!;
		this.focused = id;
		this.#shipView = false;
		this.#rig.hold(position, this.#solar.radiusOf(id) * 1.6, this.#reach);
		this.#sharpen();
	}

	#playIntro() {
		this.#gaze = null;
		const { earth } = this.#solar;
		const away = this.#solar.overviewPosition().sub(earth.position).normalize();
		this.stage.camera.position.copy(earth.position).addScaledVector(away, EARTH_RADIUS * 1.35);
		this.stage.camera.fov = 30;
		this.stage.camera.lookAt(earth.position);
		this.mode = 'intro';
		this.#flyTo(() => this.#solar.overviewPosition(), () => earth.position, 50, 4.5, () => this.#enterOverview());
	}

	/** The bodies and the ship at the sky clock. */
	#place() {
		this.#solar.place(this.#simTime);
		if (this.#dock.visible) this.#dock.place(this.#solar.earth.position);
	}

	#render() {
		/** After the camera moved, a frame behind they slid against the planets on every zoom step. */
		this.#sky.follow(this.stage.camera, this.#canvas.clientHeight, this.mode === 'observe');
		this.#solar.markers.update(this.stage.camera, this.#canvas.clientHeight, this.mode === 'observe');
		this.stage.camera.updateMatrixWorld();
		if (this.#flare.visible) this.#flare.fit(this.stage.camera, this.#canvas.clientHeight);
		this.stage.render(this.#solar.sun, this.#canvas.clientHeight, this.#tuning.bloomEvery);
	}

	/** In high quality the followed body gets its sharp map, the one followed before goes back to its base map. */
	#sharpen() {
		const id = this.quality === 'high' && BODY_LOOKS[this.focused]?.surface ? this.focused : null;
		const sharp = this.#sharp;
		if (sharp?.id === id) return;
		if (sharp) {
			this.#albedoMaps.get(sharp.id)!.value = sharp.base;
			sharp.map?.dispose();
		}
		this.#sharp = null;
		const node = id && this.#albedoMaps.get(id);
		if (!node) return;
		const next = { base: node.value, id, map: null as Texture | null };
		this.#sharp = next;
		/** A missing file (not baked yet) keeps the base map. */
		loadSurface(id + SHARP).then(
			map => {
				if (this.#sharp !== next) return map.dispose();
				next.map = node.value = map;
			},
			() => {},
		);
	}

	/** Puts back everything `#stage` and the benchmark's tuning change. */
	#snapshot() {
		const restoreSolar = this.#solar.snapshot();
		const { far, fov } = this.stage.camera;
		const position = this.stage.camera.position.clone();
		const quaternion = this.stage.camera.quaternion.clone();
		const [quality, simTime, tuning] = [this.quality, this.#simTime, this.#tuning];
		return () => {
			restoreSolar();
			Object.assign(this.stage.camera, { far, fov });
			this.stage.camera.position.copy(position);
			this.stage.camera.quaternion.copy(quaternion);
			this.stage.camera.updateProjectionMatrix();
			this.#simTime = simTime;
			this.#place();
			this.setQuality(quality);
			this.tune(tuning);
		};
	}

	/** Every body in the sky, the clock frozen and the camera on a fixed view, so each variant renders the exact same frame. */
	#stage(scenario: BenchScenario) {
		this.#solar.stageAll();
		this.#simTime = 100;
		this.#place();
		const solar = this.#solar;
		const views: Record<BenchScenario, () => [Vector3, Vector3]> = {
			home: () => [solar.overviewPosition(), solar.earth.position],
			jupiter: () => [solar.viewpoint('jupiter'), solar.positionOf('jupiter')!],
			saturn: () => [solar.viewpoint('saturn'), solar.positionOf('saturn')!],
			sky: () => [this.#observerPosition().clone(), this.#observerPosition().add(GALAXY_CORE)],
			sun: () => [solar.viewpoint('sun'), ORIGIN],
			system: () => [new Vector3(0, 1600, 2600), ORIGIN],
		};
		const [position, look] = views[scenario]();
		this.stage.camera.fov = 50;
		this.stage.camera.far = 4 * EARTH_ORBIT * 9.6 + SKY_DISTANCE;
		this.stage.camera.position.copy(position);
		this.stage.camera.lookAt(look);
		this.stage.camera.updateProjectionMatrix();
	}

	#startDiscovery(target: Target) {
		this.#hideSignal();
		this.#target = null;
		/** `#gaze` keeps the eyepiece on the star while its card is up, no flight and nothing condenses. */
		if (target instanceof ChartStar) {
			this.#gaze = target;
			this.revealed = target.star.id;
			this.mode = 'discovery';
			this.#applyGlare();
			this.#onChart(target.star.id);
			return;
		}
		const { id } = target.object;
		if (target instanceof Nebula) {
			target.startReveal();
			this.#revealing = [target];
			this.revealed = id;
			this.mode = 'discovery';
			this.#applyGlare();
			this.#onDiscover(id);
			this.#gazeAt(target);
			return;
		}
		const body = target;
		const companions = this.#solar.companionsOf(id);
		body.startReveal();
		body.showOrbit(orbitFade.value > 0);
		for (const companion of companions) companion.startReveal(false);
		this.#revealing = [body, ...companions];
		this.#fitZoomRange();
		this.revealed = id;
		this.mode = 'discovery';
		this.#applyGlare();
		this.#onDiscover(id);
		this.#flyTo(() => this.#solar.viewpoint(id), () => body.group.position, 50, 3.2, () => this.#orbit(id));
	}

	#updateFlight(dt: number) {
		const t = this.#flight.step(dt, this.stage.camera);
		if (!this.#warp) return;
		this.#simTime = this.#warp.from + (this.#warp.to - this.#warp.from) * t;
		if (t >= 1) this.#warp = null;
	}

	/** Camera just above the Earth, turned by the drag and zoomed by the field of view, at the eyepiece, on a nebula or on a measured star. */
	#updateEyepiece(dt: number) {
		this.#look.apply(this.stage.camera, this.#observerPosition(), dt);
	}

	#updateObserve(dt: number) {
		const target = this.#target;
		if (!target) return;
		this.#look.yaw -= SKY_DRIFT * dt;
		this.#updateEyepiece(dt);

		const signal = this.#signal;
		if (target instanceof Body) signal.position.copy(target.group.position);
		else signal.position.copy(this.stage.camera.position).addScaledVector(target.direction, DEEP_SKY_DISTANCE);
		const distance = signal.position.distanceTo(this.stage.camera.position);
		const viewHeight = 2 * distance * Math.tan(MathUtils.degToRad(this.stage.camera.fov) / 2);
		signal.scale.setScalar((viewHeight * SIGNAL_SIZE) / this.#canvas.clientHeight);

		const projected = signal.position.clone().project(this.stage.camera);
		const needsZoom = target instanceof ChartStar ? target.faint : target.object.era !== CosmosEras.NAKED_EYE;
		const faint = this.#eyepiece.update(dt, projected, this.#canvas.clientWidth, this.#canvas.clientHeight, this.stage.camera.fov, needsZoom);
		if (faint !== this.faint) this.faint = faint;
		if (this.#eyepiece.progress >= 1) this.#startDiscovery(target);
	}

	#updateOverview(dt: number) {
		const focus = this.#shipView ? this.#dock.centre : this.#solar.positionOf(this.focused)!;
		this.#rig.follow(focus, dt);
		if (this.#shipView) this.#dock.keepAboveEarth(this.stage.camera);
	}
}
