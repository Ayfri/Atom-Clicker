import { prefersReducedMotion } from 'svelte/motion';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { pass, texture, vec3 } from 'three/tsl';
import {
	Line,
	type Material,
	MathUtils,
	Matrix4,
	Mesh,
	NeutralToneMapping,
	type Node,
	NodeUpdateType,
	type Object3D,
	PerspectiveCamera,
	Quaternion,
	RenderPipeline,
	Scene,
	Sprite,
	type Texture,
	type TextureNode,
	Vector3,
	WebGPURenderer,
} from 'three/webgpu';
import { CLICKABLE_OBJECTS, COSMOS_OBJECTS, CosmosEras } from '#data/cosmos.js';
import { guestStarSpot } from '#data/guestStars.js';
import { STARS_BY_ID } from '#data/stars.js';
import { PART_IDS, STAR_CHART_TARGETS } from '#data/starship.js';
import { perfTracker } from '#helpers/perf/perfTracker.js';
import { Body, BODY_LOOKS, simClock } from './bodies.js';
import { type ChartSpot, ChartStar, chartStarField, nearestChartStar } from './chartStar.js';
import type { BenchOptions, BenchScenario, CosmosTuning } from './CosmosBench.js';
import { Earth } from './earth.js';
import { GuestStarFlare } from './guestStar.js';
import { bakeSurfaces, liveSurface, loadSurface, loadSurfaces, SHARP } from './maps.js';
import { DAY_MS, J2000, OrbitLine, orbitFade } from './orbits.js';
import { stopLoop } from './renderLoop.js';
import { detail, exposure, glare, realism, REALISTIC_PACE } from './shading.js';
import { Nebula, Sky } from './sky.js';
import { DEEP_SKY_DISTANCE, EARTH_ORBIT, EARTH_RADIUS, EARTH_YEAR, GALAXY_CORE, ORIGIN, SKY_DISTANCE, STAR_DISTANCE, SUN_RADIUS, UP } from './space.js';
import { PlanetMarkers, signalSprite } from './sprites.js';
import { type ShipParts, Starship } from './starship.js';
import { Sun } from './sun.js';

type CosmosMode = 'discovery' | 'intro' | 'observe' | 'overview';
export type CosmosQuality = 'high' | 'low';
type Target = Body | ChartStar | Nebula;

interface CosmosHud {
	/** Chevron at the screen edge pointing at the signal while it is outside the reticle. */
	arrow: HTMLElement;
	/** Ring on the signal, filled through its `--progress` variable and written directly because it changes every frame. */
	progress: HTMLElement;
}

interface CosmosOptions {
	/** Ids of the objects already in the sky, the others stay hidden until discovered. */
	discovered: readonly string[];
	/** Object to start on, skipping the intro, so a reload lands back where the player was. */
	focus?: string;
	hud: CosmosHud;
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
	/** Called when the player keeps zooming out past the widest view of the overview, see `ZOOM_OUT_PULL`. */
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

interface Flight {
	/** The camera turns around the Earth instead of flying straight, `fromLook` and `fromPosition` are then offsets from the Earth. */
	aroundEarth: boolean;
	duration: number;
	elapsed: number;
	fromFov: number;
	fromLook: Vector3;
	fromPosition: Vector3;
	onEnd: () => void;
	toFov: number;
	/** Targets are read every frame, the planets keep orbiting during the flight. */
	toLook: () => Vector3;
	toPosition: () => Vector3;
}

const DEFAULT_TUNING: CosmosTuning = { bloom: 0.5, bloomEvery: 2, idleCap: true, pixelRatio: 1.5 };
const BLOOM_STRENGTH = 0.65;
/** At the eyepiece the bloom stays a soft halo, the Sun would dazzle the player hunting a faint signal. */
const OBSERVE_BLOOM_STRENGTH = 0.25;
/** Objects past the naked eye era only resolve below this field of view. */
const REFRACTOR_FOV = 25;
/** Smallest angle between a target and the Sun, closer ones are waited out so the player never observes into the glare. */
const MIN_ELONGATION = MathUtils.degToRad(35);
/** Observation zoom range, a wider view stretches the sky like a fisheye. */
const FOV_RANGE = [12, 55] as const;
/** Looking at a nebula zooms further, the Crab is a third of a degree wide. */
const GAZE_FOV_RANGE = [2, 55] as const;
/** Screen radius under which an object still counts as clicked, so far planets stay easy to pick. */
const PICK_RADIUS = 18;
/** Without a clock drive the sky slides out of the eyepiece as the Earth turns, real telescopes had the same problem. */
const SKY_DRIFT = 0.016;
const RETICLE_RADIUS = 56;
const SIGNAL_SIZE = 44;
/** Rate of the exponential ease toward a wheel zoom goal, ~90% of the way in 0.25 s. */
const ZOOM_EASE = 9;
/**
 * Zoom out asked past the widest view, as the natural log of the distance factor, that calls `onZoomOut`: about five wheel notches, or a
 * pinch closing by a third. One notch too many never leaves the system, and a pull stopped for `ZOOM_OUT_RESET_MS` starts over.
 */
const ZOOM_OUT_PULL = 0.4;
const ZOOM_OUT_RESET_MS = 600;
/** OrbitControls' damping keeps the view moving for about this long after the last input. */
const INPUT_SETTLE = 1500;
const ORBIT_FADE = 0.2;
const IDLE_FRAME = 1000 / 30;
/** Where the starship parks from the Earth's center: toward the Sun, along the Earth's orbit and above the ecliptic. */
const SHIP_SPOT = { above: 2.05, side: -1.1, sunward: 1.2 };
/** Opening camera of the ship view from the ship's center, same axes. The player's orbit starts from there. */
const SHIP_VIEW = { above: 0.17, side: 0.25, sunward: 2.85 };
/** Screen radius, in CSS px, around the ship's center that counts as a tap on the ship: a fingertip on a ship a few px wide. */
const SHIP_PICK_RADIUS = 28;
/** The ship view orbits no closer than this many radii of the ship's bounding sphere, so the camera never ends up inside a part. */
const SHIP_CLOSEST = 1.15;
/** The ship view zooms out to this many times its opening distance. */
const SHIP_ZOOM_OUT = 1.3;
/** The camera stays this many Earth radii from the Earth's center in the ship view, atmosphere included. */
const SHIP_EARTH_CLEARANCE = 1.12;
/**
 * What the shipyard sheet leaves free, in the same units as the screen: on a phone (under `breakpoint` px) the sheet fills the bottom
 * `phone` of the height and the HUD the top `hud`, on a wider screen it is a `column` px column on the left.
 */
const SHIP_SHEET = { breakpoint: 768, column: 400, hud: 0.15, phone: 0.5 };
/** Where the nose points, same axes: across that view, a little up and toward the camera, so the ship is seen three-quarter. */
const SHIP_HEADING = { above: 0.35, side: -0.8, sunward: 0.35 };
const CLICKABLE = new Set(CLICKABLE_OBJECTS.map(object => object.id));
/** Screen radius, in CSS px, around the guest star that still counts as a catch: a fingertip on a small flare. */
const GUEST_PICK_RADIUS = 40;
/** Screen size of the guest star's quad in CSS px, its spikes reach the edges. */
const GUEST_SIZE = 96;
/** Distance a guest star keeps from the side edges of the view, so its quad is never clipped. */
const GUEST_MARGIN = GUEST_SIZE / 2 + 8;
/** Screen radius, in CSS px, around a chart star that counts as pointing at it: a fingertip needs more room than a mouse pointer. */
const CHART_PICK_RADIUS = { mouse: 14, touch: 28 } as const;
/** Seconds the name of a tapped chart star stays up, a finger leaves no hover to end it. */
const CHART_LABEL_SECONDS = 3;
/**
 * A flight that starts and ends within this distance of the Earth turns around it: a straight line between two sides of the globe (the ship's
 * view and an eyepiece facing a star behind the Earth) cuts through it. It covers the home view, 16 away.
 */
const EARTH_NEIGHBOURHOOD = 24;
const easeInOut = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const direction = (yaw: number, pitch: number) => new Vector3().setFromSphericalCoords(1, Math.PI / 2 - pitch, yaw);

/**
 * The sky of the Cosmos realm around the Earth: an observation mode where the player keeps a signal inside the telescope reticle,
 * then the discovered object condenses out of it and stays in the system.
 * @example const scene = await CosmosScene.create(canvas, { discovered: ['moon'], hud: { arrow, progress }, onDiscover });
 */
export class CosmosScene {
	backend = $state('');
	/** The chart star whose name is up, with its screen position in client px: hovered by a mouse or tapped on a touch screen. */
	chartLabel = $state<ChartSpot | null>(null);
	/** The signal is in the reticle but needs a narrower field of view to resolve. */
	faint = $state(false);
	focused = $state('earth');
	fps = $state(0);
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

	/** Baked map reads by surface id, `#sharpen` swaps their texture. */
	readonly #albedoMaps = new Map<string, TextureNode>();
	/** Scratch of a flight around the Earth, `#updateFlight` only. */
	readonly #arc = { from: new Vector3(), look: new Vector3(), step: new Quaternion(), toward: new Vector3(), turn: new Quaternion() };
	readonly #bloom: ReturnType<typeof bloom>;
	readonly #bodies = new Map<string, Body>();
	readonly #camera = new PerspectiveCamera(50, 1, 0.05, 8000);
	readonly #canvas: HTMLCanvasElement;
	readonly #chartStars: ReadonlyMap<string, ChartStar>;
	readonly #controls: OrbitControls;
	readonly #earth: Earth;
	readonly #flare = new GuestStarFlare();
	/** Point the camera aims at during a flight, `#updateFlight` only. */
	readonly #flightLook = new Vector3();
	/** The view directions `#adaptToGlare` compares, it never calls anything that reads them. */
	readonly #glare = { away: new Vector3(), body: new Vector3(), forward: new Vector3(), sun: new Vector3() };
	readonly #hud: CosmosHud;
	readonly #markers: PlanetMarkers;
	/** What `#observerPosition` returns, so a caller uses it before asking again. */
	readonly #observer = new Vector3();
	readonly #onChart: (starId: string) => void;
	readonly #onClick: (id: string, x: number, y: number) => void;
	readonly #onDiscover: (id: string) => void;
	readonly #onGuestStar: (x: number, y: number) => void;
	readonly #onShip: () => void;
	readonly #onZoomOut: () => void;
	/** The follow step and the zoom offset of `#updateOverview`. */
	readonly #overview = { delta: new Vector3(), offset: new Vector3() };
	readonly #pipeline: RenderPipeline;
	readonly #pointers = new Map<number, { x: number; y: number }>();
	/** Screen projection of the object `#objectAt` is testing. */
	readonly #projected = new Vector3();
	/** Zoom out asked past the widest view so far and the time of its last step, see `ZOOM_OUT_PULL`. */
	readonly #pull = { amount: 0, at: 0 };
	readonly #renderer: WebGPURenderer;
	readonly #resize: ResizeObserver;
	readonly #scene = new Scene();
	/** Reused by every projection of the guest star, so picking and placing it never allocate. */
	readonly #scratch = new Vector3();
	/**
	 * The ship's frame against the Sun, written by `#placeShip`. The ship view's flight and orbit aim at `centre`, the middle of the ship's
	 * bounding box, and keep their own viewpoint in `view`. `height` is the distance of `centre` from the Earth's center along `zenith`.
	 */
	readonly #shipFrame = {
		back: new Vector3(),
		basis: new Matrix4(),
		centre: new Vector3(),
		fromSun: new Vector3(),
		height: 0,
		nose: new Vector3(),
		side: new Vector3(),
		up: new Vector3(),
		view: new Vector3(),
		zenith: new Vector3(),
	};
	readonly #signal = signalSprite();
	readonly #sky: Sky;
	readonly #sun: Sun;
	/** The touches of the overview: OrbitControls pinches and clamps the zoom by itself, these only measure a pinch past the widest view. */
	readonly #touches = new Map<number, { x: number; y: number }>();
	readonly #withBloom: Node;
	readonly #withoutBloom: Node;

	/** Where the pointer or finger is that raised `chartLabel`, how far the star may drift from it and the seconds left. Only read while the label is up. */
	#chartHold = { radius: 0, seconds: 0, x: 0, y: 0 };
	/** Wheel zoom eases toward these goals every frame instead of jumping a whole step per notch. */
	#distanceGoal: number | null = null;
	#flight: Flight | null = null;
	#fovGoal = 55;
	#fpsFrames = 0;
	#fpsTime = 0;
	/** Nebula looked at from beside the Earth, the camera can't orbit something that far. Also the chart star just measured, while its card is up. */
	#gaze: ChartStar | Nebula | null = null;
	/** The benchmark or a freeze owns the loop, a tab coming back to the foreground must not restart it. */
	#held = false;
	#lastFocus = new Vector3();
	#lastInput = 0;
	#lastRender = 0;
	#lastTime = 0;
	#paused = false;
	#pitch = 0;
	/** A dev viewer draws over the scene: apart from `#paused`, which the Cosmos view owns and resets on its own. */
	#covered = false;
	/** Where a pointer went down outside observation, a release close to it is a click. */
	#press: { x: number; y: number } | null = null;
	#progress = 0;
	#qualityProbe = { frames: 0, time: 0 };
	/** The farthest the orbit controls zoom out, which the ship view narrows to its framing. */
	#reach = 0;
	#realismGoal = 0;
	#renders = 0;
	/** The discovered object condensing, plus the companions growing in with it. */
	#revealing: (Body | Nebula)[] = [];
	/** The body drawn with its sharp map, `map` stays null while it loads. */
	#sharp: { base: Texture; id: string; map: Texture | null } | null = null;
	/** Built on the first `setShip`, hidden rather than dropped so its shaders stay compiled. */
	#ship: Starship | null = null;
	/**
	 * The camera follows the ship instead of `focused`, which then stays `earth`: the ship is no sky object, so no panel, label or
	 * look-up by id ever sees it. Every other focus, and `observe`, ends it.
	 */
	#shipView = $state(false);
	/** How far the picture is shifted clear of the shipyard sheet, 0 outside the ship view to 1 settled in it. */
	#shipShift = 0;
	/** The shipyard sheet is open, which on a wide screen is what moves the ship out of the screen's center. */
	#shipSheet = false;
	#simTime = 0;
	#target: Target | null = null;
	#tuning: CosmosTuning = { ...DEFAULT_TUNING, pixelRatio: Math.min(devicePixelRatio, DEFAULT_TUNING.pixelRatio) };
	/** Sky clock fast-forward played during a flight, it carries a target out of the Sun's glare. */
	#warp: { from: number; to: number } | null = null;
	#yaw = 0;

	private constructor(
		canvas: HTMLCanvasElement,
		renderer: WebGPURenderer,
		{ discovered, focus, hud, limit, onChart, onClick, onDiscover, onGuestStar, onShip, onZoomOut, orbits, quality, realistic, ship }: CosmosOptions,
		maps: Map<string, Texture>,
	) {
		this.#canvas = canvas;
		this.#hud = hud;
		this.#onChart = onChart;
		this.#onClick = onClick;
		this.#onDiscover = onDiscover;
		this.#onGuestStar = onGuestStar;
		this.#onShip = onShip;
		this.#onZoomOut = onZoomOut;
		this.#renderer = renderer;
		this.backend = 'isWebGPUBackend' in renderer.backend ? 'WebGPU' : 'WebGL 2';
		const sinceJ2000 = (Date.now() - J2000) / DAY_MS;
		const albedo = (id: string) => {
			const map = maps.get(id);
			if (!map) return liveSurface(id);
			const node = texture(map);
			this.#albedoMaps.set(id, node);
			return node.rgb;
		};
		this.#earth = new Earth(albedo('earth'), albedo('earth_masks'), maps.get('clouds'), sinceJ2000);
		this.#sky = new Sky(albedo, limit, discovered);
		this.#chartStars = new Map(STAR_CHART_TARGETS.map(id => [id, new ChartStar(STARS_BY_ID[id])]));
		this.#sky.group.add(chartStarField([...this.#chartStars.values()]));
		this.#sun = new Sun(maps.get('sun') ?? null);
		this.#scene.add(this.#sun.group, this.#earth.orbit, this.#earth.group);
		/** In discovery order, so every parent is placed before the moons orbiting it. */
		for (const object of COSMOS_OBJECTS) {
			const look = BODY_LOOKS[object.id];
			if (!look) continue;
			const known = discovered.includes(object.id);
			const shown = known || (look.shownWith !== undefined && discovered.includes(look.shownWith));
			const body = new Body(object, look, BODY_LOOKS[object.orbits ?? 'sun'], known, shown, look.surface ? albedo(object.id) : vec3(0), sinceJ2000);
			this.#bodies.set(object.id, body);
			this.#scene.add(body.group);
			if (body.orbit) this.#scene.add(body.orbit);
		}
		this.orbits = orbits;
		orbitFade.value = orbits ? 1 : 0;
		this.#showOrbitLines(orbits);
		this.realistic = realistic;
		realism.value = this.#realismGoal = realistic ? 1 : 0;
		/** The uniform is shared with the star systems' scene, which may have left it low. */
		detail.value = quality === 'low' ? 0 : 1;
		this.#markers = new PlanetMarkers([...this.#bodies.values()].filter(body => body.around === 'sun' && body.orbit instanceof OrbitLine));
		this.#scene.add(this.#sky.group, this.#markers.sprite, this.#signal, this.#flare.sprite);

		const sceneColor = pass(this.#scene, this.#camera).getTextureNode('output');
		this.#bloom = bloom(sceneColor, BLOOM_STRENGTH, 0.3, 1);
		this.#withoutBloom = sceneColor;
		this.#withBloom = sceneColor.add(this.#bloom);
		this.#pipeline = new RenderPipeline(renderer, this.#withBloom);

		this.#controls = new OrbitControls(this.#camera, canvas);
		this.#controls.enableDamping = true;
		this.#controls.enablePan = false;
		this.#controls.minDistance = 3;
		this.#controls.enabled = false;
		this.#fitZoomRange();

		this.#placeBodies();
		if (ship) this.setShip(ship);
		this.#resize = new ResizeObserver(() => this.#fit());
		this.#fit();

		const nebula = focus ? this.#sky.nebulae.get(focus) : undefined;
		if (nebula?.discovered) {
			this.#lookAt(nebula);
			this.#camera.fov = nebula.fov;
			this.mode = 'overview';
		} else if (focus && this.#pickable().includes(focus)) {
			this.#camera.position.copy(this.#viewpoint(focus));
			this.#camera.lookAt(this.#positionOf(focus)!);
			this.#orbit(focus);
			this.mode = 'overview';
		} else this.#playIntro();
		this.#adaptExposure(1);
		this.#adaptToGlare(1);
		if (quality) this.setQuality(quality);
	}

	/**
	 * Startup phases land in the performance timeline as `cosmos:*` measures, the startup benchmark reads them. A build that throws frees
	 * what it holds before rethrowing, so a retry starts from nothing.
	 */
	static async create(canvas: HTMLCanvasElement, options: CosmosOptions) {
		const start = performance.now();
		/** Reversed float depth keeps its precision out to ~50 000 units (Pluto's orbit), the default one flickered the Sun's glow sprites through its disc. */
		const renderer = new WebGPURenderer({ antialias: true, canvas, reversedDepthBuffer: true, trackTimestamp: options.timestamps });
		let scene: CosmosScene | undefined;
		try {
			/** Neutral keeps the flat cartoon colors as picked, ACES shifted them toward brown and desaturated the highlights. */
			renderer.toneMapping = NeutralToneMapping;
			/** Opaque black space, cleared transparent the page's blue-black showed through wherever the Milky Way dome is off. */
			renderer.setClearColor(0x000000, 1);
			renderer.setPixelRatio(Math.min(devicePixelRatio, DEFAULT_TUNING.pixelRatio));
			const [maps] = await Promise.all([
				loadSurfaces(options.live ?? []).finally(() => performance.measure('cosmos:textures', { start })),
				renderer.init().finally(() => performance.measure('cosmos:device', { start })),
			]);
			const building = performance.now();
			const built = new CosmosScene(canvas, renderer, options, maps);
			scene = built;
			built.#listen();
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
			built.#start();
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
		return bakeSurfaces(this.#renderer);
	}

	/** Dev only: times every tuning variant on fixed views with the GPU's timestamps, see `CosmosBench.ts`. Needs `timestamps`. */
	async bench(options?: Partial<BenchOptions>) {
		if (this.mode !== 'overview') throw new Error('The benchmark starts from the overview.');
		const { runBench } = await import('./CosmosBench.js');
		const restore = this.#snapshot();
		this.setQuality('high');
		stopLoop(this.#renderer);
		this.#held = true;
		try {
			return await runBench(
				{
					defaults: DEFAULT_TUNING,
					loop: on => (on ? this.#start() : stopLoop(this.#renderer)),
					render: () => this.#render(),
					renderer: this.#renderer,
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
		const point = this.#guestStarPoint() ?? { x: left + width / 2, y: top + height / 2 };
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
			this.#flyTo(() => this.#overviewPosition(), () => this.#earth.position, 50, 2.4, () => this.#enterOverview());
		} else this.selected = this.revealed;
	}

	dispose() {
		this.#renderer.setAnimationLoop(null);
		this.#resize.disconnect();
		this.#controls.dispose();
		this.#canvas.removeEventListener('pointerdown', this.#onPointerDown);
		this.#canvas.removeEventListener('wheel', this.#onWheel, { capture: true });
		window.removeEventListener('pointermove', this.#onPointerMove);
		window.removeEventListener('pointerup', this.#onPointerUp);
		window.removeEventListener('pointercancel', this.#onPointerUp);
		document.removeEventListener('visibilitychange', this.#onVisibility);
		this.#scene.traverse(object => {
			if (!(object instanceof Mesh || object instanceof Sprite || object instanceof Line)) return;
			object.geometry.dispose();
			(object.material as Material).dispose();
		});
		this.#sharp?.map?.dispose();
		this.#sharp = null;
		this.#pipeline.dispose();
		this.#renderer.dispose();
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
		if (!this.#positionOf(id)) return;
		this.#gaze = null;
		this.#shipView = false;
		this.selected = id;
		this.#flyTo(() => this.#viewpoint(id), () => this.#positionOf(id)!, 50, 2.2, () => this.#orbit(id));
	}

	/**
	 * Flies to the starship parked by the Earth and follows it from there. Works from the overview whatever the camera is doing (orbiting an
	 * object, mid-flight, gazing at a nebula), and only while the ship is shown. Does nothing when the camera is already on the ship or on its way.
	 */
	focusShip() {
		if (this.mode !== 'overview' || this.#shipView || !this.#ship?.group.visible) return;
		perfTracker.action('cosmos:ship');
		const { centre, fromSun, side, view } = this.#shipFrame;
		this.#gaze = null;
		this.#shipView = true;
		this.focused = 'earth';
		this.selected = null;
		this.#sharpen();
		const viewpoint = () => view.copy(centre).addScaledVector(fromSun, -SHIP_VIEW.sunward).addScaledVector(side, SHIP_VIEW.side).addScaledVector(UP, SHIP_VIEW.above);
		this.#flyTo(viewpoint, () => centre, 50, 2.2, () => this.#orbitShip());
	}

	/** Dev only: stops on a benchmark view, so screenshots of two variants show the exact same frame. A reload resumes. */
	freeze(scenario: BenchScenario) {
		this.#held = true;
		this.#stage(scenario);
		this.#render();
		/** After the render, which restarts three's internal loop. */
		stopLoop(this.#renderer);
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
		const target = this.#bodies.get(id) ?? this.#sky.nebulae.get(id) ?? this.#chartStars.get(id);
		if (!target || target.discovered || this.mode !== 'overview' || !pay()) return false;
		this.mode = 'intro';
		this.selected = null;
		this.#gaze = null;
		this.#shipView = false;
		this.#target = target;
		this.#warp = { from: this.#simTime, to: this.#clearOfSun(target) };
		/** The starting view is aimed where the target will be once the warp ends, the flight lands looking past it. */
		const aim = () => {
			const toTarget = this.#toward(target, this.#observerPosition());
			return { pitch: Math.asin(toTarget.y) + 0.35, yaw: Math.atan2(toTarget.x, toTarget.z) + 1.1 };
		};
		const look = () => {
			const { pitch, yaw } = aim();
			return this.#observerPosition().add(direction(yaw, pitch));
		};
		this.#flyTo(() => this.#observerPosition(), look, 50, 2.4, () => {
			({ pitch: this.#pitch, yaw: this.#yaw } = aim());
			this.#progress = 0;
			this.#fovGoal = 50;
			this.#signal.visible = true;
			this.mode = 'observe';
			this.#applyGlare();
		});
		return true;
	}

	onScreen(): { id: string; x: number; y: number }[] {
		if (this.mode === 'observe' || this.mode === 'intro') return [];
		const { clientHeight, clientWidth } = this.#canvas;
		return this.#pickable().flatMap(id => {
			const projected = this.#positionOf(id)!.clone().project(this.#camera);
			if (projected.z > 1 || Math.abs(projected.x) > 0.95 || Math.abs(projected.y) > 0.95) return [];
			return [{ id, x: ((projected.x + 1) / 2) * clientWidth, y: ((1 - projected.y) / 2) * clientHeight }];
		});
	}

	setBuilding(building: boolean) {
		this.#earth.beacon.visible = building;
	}

	/** Eases the sky toward a limiting magnitude, the bright field and Milky Way first, then deep-sky objects and faint stars. */
	setLimit(limit: number) {
		this.#sky.limit = limit;
	}

	/** Fades the orbit lines in or out over `ORBIT_FADE`, the asteroid belt and the planet dots stay. */
	setOrbits(orbits: boolean) {
		this.orbits = orbits;
		if (orbits) this.#showOrbitLines(true);
	}

	/** Stops the render loop while something covers the view, like a modal. */
	setPaused(paused: boolean) {
		if (paused === this.#paused) return;
		this.#paused = paused;
		/** A view coming back from the star map is still at its widest: one more notch must not open the map again. */
		this.#pull.amount = 0;
		if (paused) this.#setChartLabel(null);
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
		this.#qualityProbe.frames = -1;
		this.quality = quality;
		detail.value = high ? 1 : 0;
		this.#earth.setQuality(high);
		this.#sky.setQuality(high);
		this.#scene.traverse(object => {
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
		if (!parts) {
			if (this.#ship) this.#ship.group.visible = false;
			this.leaveShip();
			return;
		}
		if (!this.#ship) {
			this.#ship = new Starship();
			this.#scene.add(this.#ship.group);
		}
		this.#ship.group.visible = true;
		this.#ship.reveal(1);
		for (const id of PART_IDS) this.#ship.parts[id].set(parts[id]);
		this.#placeShip();
	}

	/** Shows only the first `share` of the ship's parts in build order, `setShip` shows them all again. */
	revealShip(share: number) {
		this.#ship?.reveal(share);
	}

	/** Rings the deep-sky objects of the given sources, the ones whose forges are running. */
	setSiteRings(sites: readonly string[]) {
		this.#sky.rings.set(sites);
	}

	/** Tells the scene whether the shipyard sheet is open: on a wide screen the ship then moves to the free side of the screen. */
	setShipSheet(open: boolean) {
		this.#shipSheet = open;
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
		if (this.mode !== 'overview' || this.#flight || this.#flare.visible) return false;
		const { height, left, top, width } = this.#canvas.getBoundingClientRect();
		const spot = guestStarSpot(width, height, GUEST_MARGIN, (x, y) => document.elementFromPoint(left + x, top + y) === this.#canvas);
		if (!spot) return false;
		this.#camera.updateMatrixWorld();
		this.#scratch.set((spot.x / width) * 2 - 1, 1 - (spot.y / height) * 2, 0.5).unproject(this.#camera).sub(this.#camera.position).normalize();
		this.#flare.show(this.#scratch, prefersReducedMotion.current);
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
		this.#flyTo(() => this.#overviewPosition(), () => this.#earth.position, 50, 2.4, () => this.#enterOverview());
	}

	tune(tuning: Partial<CosmosTuning>) {
		this.#tuning = { ...this.#tuning, ...tuning };
		if (this.#tuning.bloom) this.#bloom.setResolutionScale(this.#tuning.bloom);
		this.#renderer.setPixelRatio(this.#tuning.pixelRatio);
		this.#applyGlare();
		this.#fit();
	}

	/**
	 * Eases the exposure toward the followed body's distance from the Sun (the camera's outside the overview), never under 3 solar radii.
	 * `ease` 1 jumps there.
	 */
	#adaptExposure(ease: number) {
		const viewed = this.#flight || this.#gaze || this.mode === 'intro' || this.mode === 'observe' ? this.#camera.position : this.#controls.target;
		const goal = Math.log(Math.max(viewed.length(), SUN_RADIUS * 3) ** 2);
		exposure.value = Math.exp(MathUtils.lerp(Math.log(exposure.value), goal, ease));
	}

	/**
	 * Eases `glare` toward how dazzled the view is, `ease` 1 jumps there: the Sun from just outside the frame unless the followed body hides
	 * it, and the followed body once it fills a good part of the frame. Its night side only dims the sky partly, so stars come back in its shadow.
	 * The Sun dazzles fully until it shrinks to ~half its size from the Earth at the widest field (0.14 of the half view), then fades out:
	 * pulling far back or looking at it from the outer planets shows the stars again, all around it too since the dimming is one value.
	 */
	#adaptToGlare(ease: number) {
		const camera = this.#camera;
		const { away, body: toBody, forward, sun: toSun } = this.#glare;
		camera.getWorldDirection(forward);
		toSun.copy(camera.position).negate();
		const halfView = Math.tan(MathUtils.degToRad(camera.fov) / 2);
		const halfDiagonal = Math.atan(halfView * Math.hypot(1, camera.aspect));
		const sunSize = SUN_RADIUS / (toSun.length() * halfView);
		let sun = (1 - MathUtils.smoothstep(forward.angleTo(toSun), halfDiagonal, halfDiagonal + 0.35)) * MathUtils.smoothstep(sunSize, 0.02, 0.07);
		let body = 0;
		if ((this.mode === 'overview' || this.mode === 'discovery') && !this.#flight && !this.#gaze && this.focused !== 'sun') {
			const position = this.#positionOf(this.focused)!;
			toBody.copy(position).sub(camera.position);
			const radius = this.#radiusOf(this.focused);
			if (toBody.length() < toSun.length()) {
				const size = Math.asin(Math.min(1, radius / toBody.length()));
				sun *= MathUtils.smoothstep(toBody.angleTo(toSun), size * 0.9, size * 1.1);
			}
			const coverage = radius / (toBody.length() * halfView);
			const litSide = (1 + Math.cos(toBody.negate().angleTo(away.copy(position).negate()))) / 2;
			body = MathUtils.smoothstep(coverage, 0.03, 0.3) * MathUtils.lerp(0.55, 1, MathUtils.smoothstep(litSide, 0.1, 0.5));
		}
		glare.value = MathUtils.lerp(glare.value, Math.max(sun, body), ease);
	}

	/** Bloom and the corona, off in low quality, the eyepiece drops the corona and dims the bloom. */
	#applyGlare() {
		const high = this.quality === 'high';
		const observing = this.mode === 'observe';
		this.#sun.corona = high && !observing && realism.value < 1;
		this.#bloom.strength.value = observing ? OBSERVE_BLOOM_STRENGTH : BLOOM_STRENGTH;
		const output = high && this.#tuning.bloom > 0 ? this.#withBloom : this.#withoutBloom;
		if (this.#pipeline.outputNode === output) return;
		this.#pipeline.outputNode = output;
		this.#pipeline.needsUpdate = true;
		/** The rebuild registers the bloom for frame updates only if its next render has it on, built on a skipped frame it froze on a stale glare. */
		this.#renders = -1;
	}

	/** Where a chart star is on the screen, null behind the camera or past the edge of the view. A star is a direction like a nebula, so it never moves with the camera. */
	#chartSpot({ direction, star }: ChartStar, rect: DOMRect): ChartSpot | null {
		const projected = this.#projected.copy(direction).multiplyScalar(STAR_DISTANCE).add(this.#camera.position).project(this.#camera);
		if (projected.z > 1 || Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1) return null;
		return { id: star.id, x: rect.left + ((1 + projected.x) * rect.width) / 2, y: rect.top + ((1 - projected.y) * rect.height) / 2 };
	}

	/** Earliest sky clock within a year where the target is `MIN_ELONGATION` from the Sun, or 90% of an inner planet's widest angle (Mercury ~23°). */
	#clearOfSun(target: Target) {
		const inner = target instanceof Body && target.around === 'sun' && target.look.distance < EARTH_ORBIT;
		const widest = inner ? Math.asin(target.look.distance / EARTH_ORBIT) * 0.9 : Infinity;
		const needed = Math.min(MIN_ELONGATION, widest);
		const now = this.#simTime;
		let clear = now;
		for (let time = now; time < now + EARTH_YEAR; time += 2) {
			this.#simTime = time;
			this.#placeBodies();
			const earth = this.#earth.position;
			if (this.#toward(target, earth).angleTo(earth.clone().negate()) >= needed) {
				clear = time;
				break;
			}
		}
		this.#simTime = now;
		this.#placeBodies();
		return clear;
	}

	/**
	 * Renders one frame with every hidden body drawn at a near-zero scale, plus the sky depth the limit doesn't reach yet, so a
	 * discovery or a wider aperture never stalls on compiling a shader.
	 */
	#compileHidden() {
		const hidden = [...this.#bodies.values()].filter(body => !body.group.visible);
		const orbits = [...this.#bodies.values()].flatMap(body => (body.orbit && !body.orbit.visible ? [body.orbit] : []));
		const beacon = this.#earth.beacon.visible;
		const flare = this.#flare.visible;
		/**
		 * A part of the ship drawn as wireframe only has its metal hidden, which would otherwise compile on its first build. Culling is
		 * off for this frame alone, so the ship compiles wherever the camera looks.
		 */
		const unseen: Object3D[] = [];
		this.#ship?.group.traverse(object => {
			if (!object.visible) unseen.push(object);
			object.visible = true;
			object.frustumCulled = false;
		});
		for (const object of [...hidden.map(body => body.group), ...orbits]) object.visible = true;
		this.#earth.beacon.visible = true;
		this.#flare.sprite.visible = true;
		this.#sky.showDepth(true);
		this.#pipeline.render();
		this.#flare.sprite.visible = flare;
		this.#ship?.group.traverse(object => (object.frustumCulled = true));
		for (const object of unseen) object.visible = false;
		for (const body of hidden) body.group.visible = false;
		for (const orbit of orbits) orbit.visible = false;
		this.#earth.beacon.visible = beacon;
		this.#sky.showDepth();
	}

	#enterOverview() {
		this.#gaze = null;
		this.#orbit('earth');
		this.mode = 'overview';
	}

	#fit() {
		const { clientHeight, clientWidth } = this.#canvas;
		if (!clientWidth || !clientHeight) return;
		this.#renderer.setSize(clientWidth, clientHeight, false);
		this.#camera.aspect = clientWidth / clientHeight;
		this.#applyShipShift();
	}

	/**
	 * Shifts the picture with the projection, not the aim, so the camera keeps orbiting the middle of the ship while the ship sits in the
	 * part of the screen the shipyard sheet leaves free (see `SHIP_SHEET`). Picking and the HUD projections read the same matrix.
	 */
	#applyShipShift() {
		const { clientHeight: height, clientWidth: width } = this.#canvas;
		const phone = innerWidth < SHIP_SHEET.breakpoint;
		const x = phone ? 0 : -SHIP_SHEET.column / 2;
		const y = phone ? height * (0.5 - (SHIP_SHEET.hud + SHIP_SHEET.phone) / 2) : 0;
		if (this.#shipShift) this.#camera.setViewOffset(width, height, x * this.#shipShift, y * this.#shipShift, width, height);
		else this.#camera.clearViewOffset();
		this.#camera.updateProjectionMatrix();
	}

	/** The farther the discoveries reach from the Sun, the farther the view pulls back. */
	#fitZoomRange() {
		const reach = Math.max(
			EARTH_ORBIT,
			...[...this.#bodies.values()].filter(body => body.discovered && body.around === 'sun').map(body => body.look.distance * (1 + (body.look.eccentricity ?? 0))),
		);
		this.#controls.maxDistance = this.#reach = reach * 1.8;
		this.#camera.far = reach * 3.6 + SKY_DISTANCE;
		this.#camera.updateProjectionMatrix();
	}

	#flyTo(to: () => Vector3, look: () => Vector3, fov: number, duration: number, onEnd = () => {}) {
		this.#controls.enabled = false;
		this.#distanceGoal = null;
		const earth = this.#earth.position;
		const fromPosition = this.#camera.position.clone();
		const fromLook = this.#camera.getWorldDirection(new Vector3()).multiplyScalar(10).add(fromPosition);
		const aroundEarth = fromPosition.distanceTo(earth) < EARTH_NEIGHBOURHOOD && to().distanceTo(earth) < EARTH_NEIGHBOURHOOD;
		if (aroundEarth) {
			fromLook.sub(earth);
			fromPosition.sub(earth);
		}
		this.#flight = { aroundEarth, duration, elapsed: 0, fromFov: this.#camera.fov, fromLook, fromPosition, onEnd, toFov: fov, toLook: look, toPosition: to };
	}

	/** Moves the name with its star while the view turns, and takes it down once the star leaves the pointer or finger, the view or the sky's overview. */
	#followChartLabel(dt: number) {
		const hold = this.#chartHold;
		hold.seconds -= dt;
		const star = this.#chartStars.get(this.chartLabel!.id)!;
		const spot = this.mode === 'overview' && !this.#flight && hold.seconds > 0 ? this.#chartSpot(star, this.#canvas.getBoundingClientRect()) : null;
		this.#setChartLabel(spot && Math.hypot(spot.x - hold.x, spot.y - hold.y) <= hold.radius ? spot : null);
	}

	#frame = (now: number) => {
		/** A few ms of slack so a 60 Hz display renders every other frame instead of drifting between one and two. */
		const idle = this.#tuning.idleCap && this.mode === 'overview' && !this.#flight && now - this.#lastInput > INPUT_SETTLE;
		/** Skipped before any scene work, and `#lastTime` stays put so the next frame's dt covers the skipped time. */
		if (idle && now - this.#lastRender < IDLE_FRAME - 4) return;
		const start = performance.now();
		const dt = this.#lastTime ? Math.min((now - this.#lastTime) / 1000, 0.1) : 0;
		this.#lastTime = now;
		this.#simTime += dt * REALISTIC_PACE ** realism.value;
		this.#placeBodies();
		this.#sky.update(dt);

		const fadeGoal = this.orbits ? 1 : 0;
		if (orbitFade.value !== fadeGoal) {
			orbitFade.value = MathUtils.clamp(orbitFade.value + Math.sign(fadeGoal - orbitFade.value) * (dt / ORBIT_FADE), 0, 1);
			if (orbitFade.value === 0) this.#showOrbitLines(false);
		}
		if (realism.value !== this.#realismGoal) {
			realism.value = MathUtils.clamp(realism.value + Math.sign(this.#realismGoal - realism.value) * dt * 2, 0, 1);
			this.#applyGlare();
		}

		if (this.#flight) this.#updateFlight(dt);
		else if (this.#gaze) this.#updateEyepiece(dt);
		else if (this.mode === 'overview' || this.mode === 'discovery') this.#updateOverview(dt);
		else if (this.mode === 'observe') this.#updateObserve(dt);
		this.#updateShipShift(dt);
		this.#adaptExposure(1 - Math.exp(-dt * 3));
		this.#adaptToGlare(1 - Math.exp(-dt * 3));
		if (this.#flare.visible && (this.mode !== 'overview' || !this.#flare.update(dt))) this.#hideFlare();
		if (this.#revealing.length) {
			for (const body of this.#revealing) body.updateReveal(dt);
			this.#revealing = this.#revealing.filter(body => body.revealTime >= 0);
		}

		this.#lastRender = now;
		this.#render();
		/** After the render, which brings the camera's matrices up to date for the projection. */
		if (this.chartLabel) this.#followChartLabel(dt);
		this.#fpsFrames++;
		this.#measure(dt, idle);
		perfTracker.track('canvas:cosmos', start);
	};

	/** Flies to the view of a nebula from beside the Earth, see `#lookAt`. */
	#gazeAt(nebula: Nebula) {
		/** Set before the flight, so `#observerPosition` already stands on the side of the Earth facing it. */
		this.#gaze = nebula;
		const look = () => this.#observerPosition().addScaledVector(nebula.direction, 10);
		this.#flyTo(() => this.#observerPosition(), look, nebula.fov, 2.4, () => this.#lookAt(nebula));
	}

	/** Whether a screen point is on the flare, it wins over any object behind it. */
	#guestStarAt(clientX: number, clientY: number): boolean {
		const point = this.#guestStarPoint();
		return point !== null && Math.hypot(clientX - point.x, clientY - point.y) <= GUEST_PICK_RADIUS;
	}

	/** Client position of the flare, null while it is behind the camera. */
	#guestStarPoint(): { x: number; y: number } | null {
		const rect = this.#canvas.getBoundingClientRect();
		this.#scratch.copy(this.#camera.position).addScaledVector(this.#flare.direction, DEEP_SKY_DISTANCE).project(this.#camera);
		if (this.#scratch.z > 1) return null;
		return { x: rect.left + ((1 + this.#scratch.x) * rect.width) / 2, y: rect.top + ((1 - this.#scratch.y) * rect.height) / 2 };
	}

	#hideFlare() {
		this.#flare.hide();
		this.guestStar = false;
	}

	#hideSignal() {
		this.#signal.visible = false;
		this.#hud.arrow.style.opacity = '0';
		this.#hud.progress.style.opacity = '0';
		this.faint = false;
	}

	/** Holds the camera beside the Earth on a nebula, dragging looks around and zooming narrows the field like at the eyepiece. */
	#lookAt(nebula: Nebula) {
		this.#gaze = nebula;
		this.focused = nebula.object.id;
		this.#yaw = Math.atan2(nebula.direction.x, nebula.direction.z);
		this.#pitch = Math.asin(nebula.direction.y);
		this.#fovGoal = nebula.fov;
		this.#sharpen();
	}

	/** Attached once the scene is built, so a build that throws leaves nothing registered for `dispose` to miss. */
	#listen() {
		this.#resize.observe(this.#canvas);
		this.#canvas.addEventListener('pointerdown', this.#onPointerDown);
		this.#canvas.addEventListener('wheel', this.#onWheel, { capture: true, passive: false });
		window.addEventListener('pointermove', this.#onPointerMove);
		window.addEventListener('pointerup', this.#onPointerUp);
		window.addEventListener('pointercancel', this.#onPointerUp);
		document.addEventListener('visibilitychange', this.#onVisibility);
	}

	/**
	 * Counts rendered frames for the FPS readout, and drops to low quality once if the first seconds after the intro run slow. Idle frames
	 * (capped at 30 Hz on purpose) never feed the probe. It reads the frame interval, not the CPU time of a frame: WebGPU queues the GPU
	 * work without waiting for it, so a GPU-bound phone would look fast. An iPhone in Low Power Mode (30 Hz rAF) drops to low too, which suits it.
	 */
	#measure(dt: number, idle: boolean) {
		this.#fpsTime += dt;
		if (this.#fpsTime >= 1) {
			this.fps = Math.round(this.#fpsFrames / this.#fpsTime);
			this.#fpsFrames = 0;
			this.#fpsTime = 0;
		}
		const probe = this.#qualityProbe;
		if (idle || this.mode === 'intro' || probe.frames < 0) return;
		probe.frames++;
		probe.time += dt;
		if (probe.frames < 90) return;
		if (probe.time / probe.frames > 1 / 40 && this.quality === 'high') this.setQuality('low');
		probe.frames = -1;
	}

	/**
	 * Whether a screen point is on the ship: within the ship's bounding sphere as drawn, or within `SHIP_PICK_RADIUS` px of its center
	 * when it is tiny, so a fingertip lands on it in the far overview while a point farther out still reaches the Earth.
	 */
	#shipAt(clientX: number, clientY: number) {
		const ship = this.#ship;
		if (!ship?.group.visible) return false;
		const rect = this.#canvas.getBoundingClientRect();
		const { centre } = this.#shipFrame;
		const projected = this.#projected.copy(centre).project(this.#camera);
		if (projected.z > 1) return false;
		const drawn = (ship.radius / (centre.distanceTo(this.#camera.position) * Math.tan(MathUtils.degToRad(this.#camera.fov) / 2))) * (rect.height / 2);
		const x = clientX - rect.left - rect.width / 2;
		const y = clientY - rect.top - rect.height / 2;
		return Math.hypot(x - (projected.x * rect.width) / 2, y + (projected.y * rect.height) / 2) <= Math.max(SHIP_PICK_RADIUS, drawn);
	}

	/** Visible object under the pointer, the smallest one wins where they overlap so a planet stays clickable over its rings. */
	#objectAt(clientX: number, clientY: number): string | null {
		const rect = this.#canvas.getBoundingClientRect();
		const x = clientX - rect.left - rect.width / 2;
		const y = clientY - rect.top - rect.height / 2;
		const halfView = Math.tan(MathUtils.degToRad(this.#camera.fov) / 2);
		let best: { id: string; size: number } | null = null;
		for (const id of this.#pickable()) {
			const position = this.#positionOf(id)!;
			const projected = this.#projected.copy(position).project(this.#camera);
			if (projected.z > 1) continue;
			const size = Math.max(PICK_RADIUS, (this.#radiusOf(id) / (position.distanceTo(this.#camera.position) * halfView)) * (rect.height / 2));
			const hit = Math.hypot(x - (projected.x * rect.width) / 2, y + (projected.y * rect.height) / 2) <= size;
			if (hit && (!best || size < best.size)) best = { id, size };
		}
		return best?.id ?? null;
	}

	/**
	 * Just above the side of the Earth facing the target (the day side for Mercury and Venus), so the Earth never hides it while searching.
	 * It never stands under the Earth: for a target of the southern sky it stays over the equator and looks down, the globe is behind it
	 * either way, and the flight there never dives under the planet.
	 */
	#observerPosition() {
		const earth = this.#earth.position;
		const aimed = this.#target ?? this.#gaze;
		const toward = aimed ? this.#toward(aimed, earth, this.#observer) : this.#observer.crossVectors(UP, earth).normalize();
		if (toward.y < 0) toward.setY(0).normalize();
		return toward.multiplyScalar(EARTH_RADIUS * 1.7).addScaledVector(UP, 0.4).add(earth);
	}

	#onPointerDown = (event: PointerEvent) => {
		/** A touch pinch goes through OrbitControls, a pending wheel goal would fight it. */
		this.#distanceGoal = null;
		this.#lastInput = event.timeStamp;
		this.#setChartLabel(null);
		if (this.mode !== 'observe') this.#press = { x: event.clientX, y: event.clientY };
		if (this.mode === 'observe' || this.#gaze) this.#pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
		else if (event.pointerType === 'touch') this.#touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
	};

	#onPointerMove = (event: PointerEvent) => {
		if (event.buttons) this.#lastInput = event.timeStamp;
		if (event.pointerType === 'mouse' && !event.buttons) {
			const pointing = this.mode === 'overview' && !this.#flight && event.target === this.#canvas;
			const onShip = pointing && this.#shipAt(event.clientX, event.clientY);
			const hovered = pointing && !onShip ? this.#objectAt(event.clientX, event.clientY) : null;
			if (hovered !== this.hovered) this.hovered = hovered;
			if (onShip !== this.shipHovered) this.shipHovered = onShip;
			if (pointing && !onShip && !hovered) this.#showChartLabel(event.clientX, event.clientY, CHART_PICK_RADIUS.mouse, Infinity);
			else this.#setChartLabel(null);
		}
		const touch = this.#touches.get(event.pointerId);
		if (touch) {
			if (this.#touches.size === 2) {
				let other = touch;
				for (const [id, candidate] of this.#touches) if (id !== event.pointerId) other = candidate;
				const before = Math.hypot(touch.x - other.x, touch.y - other.y);
				const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
				const widest = this.#camera.position.distanceTo(this.#controls.target) >= this.#controls.maxDistance * 0.98;
				/** A finger trembling a pixel apart is no zoom in: only a clear spread, or leaving the widest view, starts the pull over. */
				const step = Math.log(before / after);
				if (before > 0 && after > 0 && (!widest || step < -0.02 || step > 0)) this.#pullOut(widest ? step : 0, event.timeStamp);
			}
			touch.x = event.clientX;
			touch.y = event.clientY;
		}
		const previous = this.#pointers.get(event.pointerId);
		if (!previous || (this.mode !== 'observe' && !this.#gaze)) return;
		if (this.#pointers.size === 1) {
			const perPixel = MathUtils.degToRad(this.#camera.fov / this.#canvas.clientHeight);
			this.#yaw += (event.clientX - previous.x) * perPixel;
			this.#pitch = MathUtils.clamp(this.#pitch + (event.clientY - previous.y) * perPixel, -1.45, 1.45);
		} else {
			const other = [...this.#pointers].find(([id]) => id !== event.pointerId)?.[1];
			if (other) {
				const before = Math.hypot(previous.x - other.x, previous.y - other.y);
				const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
				if (before > 0) this.#zoom(before / after);
			}
		}
		this.#pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
	};

	#onPointerUp = (event: PointerEvent) => {
		this.#pointers.delete(event.pointerId);
		this.#touches.delete(event.pointerId);
		const press = this.#press;
		this.#press = null;
		if (!press || this.#flight || this.mode !== 'overview' || Math.hypot(event.clientX - press.x, event.clientY - press.y) >= 6) return;
		const start = performance.now();
		if (this.#flare.visible && this.#guestStarAt(event.clientX, event.clientY)) {
			this.#hideFlare();
			this.#onGuestStar(event.clientX, event.clientY);
		} else if (this.#shipAt(event.clientX, event.clientY)) this.#onShip();
		else {
			const id = this.#objectAt(event.clientX, event.clientY);
			/**
			 * The first tap flies to an object and opens its panel, taps on it once landed count as clicks instead of restarting the flight.
			 * In the ship view `focused` stays the Earth, so a tap on the Earth still flies back to it.
			 */
			if (id) {
				if (id !== this.focused || this.#shipView) this.focus(id);
				else if (this.selected !== id) this.selected = id;
				else if (CLICKABLE.has(id)) this.#onClick(id, event.clientX, event.clientY);
			} else if (event.pointerType !== 'mouse') this.#showChartLabel(event.clientX, event.clientY, CHART_PICK_RADIUS.touch, CHART_LABEL_SECONDS);
		}
		perfTracker.track('input:cosmos-tap', start);
	};

	#onVisibility = () => {
		if (this.#held) return;
		if (document.hidden || this.#paused || this.#covered) stopLoop(this.#renderer);
		else this.#start();
	};

	/** Registered on the capture phase so it stops OrbitControls' own wheel handler, which jumps a whole step per notch. */
	#onWheel = (event: WheelEvent) => {
		event.preventDefault();
		event.stopImmediatePropagation();
		this.#lastInput = event.timeStamp;
		const factor = Math.exp(event.deltaY * 0.0008);
		if (this.mode === 'observe' || this.#gaze) this.#zoom(factor);
		if (this.mode !== 'overview' || this.#gaze) return;
		const wanted = (this.#distanceGoal ?? this.#camera.position.distanceTo(this.#controls.target)) * factor;
		this.#distanceGoal = MathUtils.clamp(wanted, this.#controls.minDistance, this.#controls.maxDistance);
		this.#pullOut(Math.log(wanted / this.#distanceGoal), event.timeStamp);
	};

	/** Adds a zoom out past the widest view to the pull toward `onZoomOut`, anything else (a zoom in, a zoom within range) starts it over. */
	#pullOut(amount: number, time: number) {
		if (this.#paused || this.mode !== 'overview' || this.#gaze || this.#shipView || this.#flight) return;
		if (amount <= 0 || time - this.#pull.at > ZOOM_OUT_RESET_MS) this.#pull.amount = 0;
		this.#pull.at = time;
		this.#pull.amount += Math.max(0, amount);
		if (this.#pull.amount < ZOOM_OUT_PULL) return;
		this.#pull.amount = 0;
		this.#onZoomOut();
	}

	/** Hands the camera to the orbit controls around an object, which then follow it along its orbit. */
	#orbit(id: string) {
		const position = this.#positionOf(id)!;
		this.focused = id;
		this.#shipView = false;
		this.#lastFocus.copy(position);
		this.#controls.target.copy(position);
		this.#controls.minDistance = this.#radiusOf(id) * 1.6;
		this.#controls.maxDistance = this.#reach;
		this.#controls.enabled = true;
		this.#controls.update();
		this.#sharpen();
	}

	/**
	 * Hands the camera to the orbit controls around the middle of the ship, `#updateOverview` then moves it along with the ship and keeps
	 * it out of the Earth. The zoom goes from just outside the ship to a little past the opening distance, `#orbit` restores the Earth's range.
	 */
	#orbitShip() {
		const { centre } = this.#shipFrame;
		this.#lastFocus.copy(centre);
		this.#controls.target.copy(centre);
		this.#controls.minDistance = this.#ship!.radius * SHIP_CLOSEST;
		this.#controls.maxDistance = this.#camera.position.distanceTo(centre) * SHIP_ZOOM_OUT;
		this.#controls.enabled = true;
		this.#controls.update();
	}

	#overviewPosition() {
		const earth = this.#earth.position;
		const away = earth.clone().normalize();
		const along = new Vector3().crossVectors(UP, away).normalize();
		/** Looks back toward the Sun, which sits ~25° off center behind a lit crescent Earth. */
		return along.multiplyScalar(7).addScaledVector(away, 14).addScaledVector(UP, 3.5).add(earth);
	}

	/** Discovered objects done condensing, undiscovered rings drawn with Saturn stay out of reach. */
	#pickable() {
		const targets = [...this.#bodies.values(), ...this.#sky.nebulae.values()];
		return ['sun', 'earth', ...targets.filter(target => target.discovered && target.revealTime < 0).map(target => target.object.id)];
	}

	#playIntro() {
		this.#gaze = null;
		const away = this.#overviewPosition().sub(this.#earth.position).normalize();
		this.#camera.position.copy(this.#earth.position).addScaledVector(away, EARTH_RADIUS * 1.35);
		this.#camera.fov = 30;
		this.#camera.lookAt(this.#earth.position);
		this.mode = 'intro';
		this.#flyTo(() => this.#overviewPosition(), () => this.#earth.position, 50, 4.5, () => this.#enterOverview());
	}

	#placeBodies() {
		this.#earth.place(this.#simTime);
		if (this.#ship?.group.visible) this.#placeShip();
		for (const body of this.#bodies.values()) {
			const { around } = body;
			const parent = around === 'sun' ? ORIGIN : around === 'earth' ? this.#earth.position : this.#bodies.get(around)!.group.position;
			body.place(parent, this.#simTime);
		}
		simClock.value = this.#simTime;
	}

	/** Relative to the Sun's direction, not fixed in world space: the Earth goes around the Sun, so the ship keeps to its lit side. */
	#placeShip() {
		const frame = this.#shipFrame;
		const { back, basis, centre, fromSun, nose, side, up, zenith } = frame;
		const { position, quaternion } = this.#ship!.group;
		const earth = this.#earth.position;
		fromSun.copy(earth).normalize();
		side.crossVectors(UP, fromSun).normalize();
		position.copy(earth).addScaledVector(fromSun, -SHIP_SPOT.sunward).addScaledVector(side, SHIP_SPOT.side).addScaledVector(UP, SHIP_SPOT.above);
		nose.copy(fromSun).multiplyScalar(-SHIP_HEADING.sunward).addScaledVector(side, SHIP_HEADING.side).addScaledVector(UP, SHIP_HEADING.above).normalize();
		back.crossVectors(nose, UP).normalize();
		quaternion.setFromRotationMatrix(basis.makeBasis(nose, up.crossVectors(back, nose), back));
		centre.copy(this.#ship!.center).applyQuaternion(quaternion).add(position);
		zenith.copy(centre).sub(earth);
		frame.height = zenith.length();
		zenith.divideScalar(frame.height);
	}

	/** A nebula is where the sky draws it, centered on the camera. */
	#positionOf(id: string): Vector3 | null {
		if (id === 'sun') return ORIGIN;
		if (id === 'earth') return this.#earth.position;
		const nebula = this.#sky.nebulae.get(id);
		if (nebula) return this.#camera.position.clone().addScaledVector(nebula.direction, DEEP_SKY_DISTANCE);
		return this.#bodies.get(id)?.group.position ?? null;
	}

	#radiusOf(id: string) {
		if (id === 'sun') return SUN_RADIUS;
		return (this.#bodies.get(id)?.look ?? this.#sky.nebulae.get(id))?.radius ?? EARTH_RADIUS;
	}

	#render() {
		/** After the camera moved, a frame behind they slid against the planets on every zoom step. */
		this.#sky.follow(this.#camera, this.#canvas.clientHeight, this.mode === 'observe');
		this.#markers.update(this.#camera, this.#canvas.clientHeight, this.mode === 'observe');
		this.#camera.updateMatrixWorld();
		if (this.#flare.visible) {
			const { sprite } = this.#flare;
			const height = this.#canvas.clientHeight;
			sprite.position.copy(this.#camera.position).addScaledVector(this.#flare.direction, DEEP_SKY_DISTANCE);
			sprite.scale.setScalar((GUEST_SIZE * 2 * DEEP_SKY_DISTANCE * Math.tan(MathUtils.degToRad(this.#camera.fov) / 2)) / height);
		}
		const resized = this.#sun.fit(this.#camera, this.#canvas.clientHeight, this.#tuning.bloom > 0 && this.#pipeline.outputNode === this.#withBloom);
		this.#bloom.updateBeforeType = ++this.#renders % this.#tuning.bloomEvery && !resized ? NodeUpdateType.NONE : NodeUpdateType.FRAME;
		this.#pipeline.render();
	}

	/** Writes only a change, the label follows its star every frame and a pointer move repeats the same spot. */
	#setChartLabel(spot: ChartSpot | null) {
		const shown = this.chartLabel;
		if (spot ? shown?.id === spot.id && shown.x === spot.x && shown.y === spot.y : !shown) return;
		this.chartLabel = spot;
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

	/** Puts up the name of the chart star within `radius` px of a point for `seconds`, or takes it down when there is none. Costs nothing between events. */
	#showChartLabel(clientX: number, clientY: number, radius: number, seconds: number) {
		const rect = this.#canvas.getBoundingClientRect();
		const spots = [...this.#chartStars.values()].flatMap(star => this.#chartSpot(star, rect) ?? []);
		const spot = nearestChartStar(spots, clientX, clientY, radius);
		if (spot) Object.assign(this.#chartHold, { radius, seconds, x: clientX, y: clientY });
		this.#setChartLabel(spot);
	}

	/** Lines faded out are hidden too, so they cost no draw call. */
	#showOrbitLines(lines: boolean) {
		this.#earth.orbit.visible = lines;
		for (const body of this.#bodies.values()) body.showOrbit(lines);
	}

	/** Puts back everything `#stage` and the benchmark's tuning change. */
	#snapshot() {
		const bodies = [...this.#bodies.values()].map(body => ({ body, orbit: body.orbit?.visible ?? false, reveal: body.reveal.value, scale: body.mesh.scale.x, visible: body.group.visible }));
		const nebulae = [...this.#sky.nebulae.values()].map(nebula => [nebula, nebula.reveal.value] as const);
		const { far, fov } = this.#camera;
		const position = this.#camera.position.clone();
		const quaternion = this.#camera.quaternion.clone();
		const [quality, simTime, tuning] = [this.quality, this.#simTime, this.#tuning];
		return () => {
			for (const { body, orbit, reveal, scale, visible } of bodies) {
				body.group.visible = visible;
				body.mesh.scale.setScalar(scale);
				body.reveal.value = reveal;
				if (body.orbit) body.orbit.visible = orbit;
			}
			for (const [nebula, reveal] of nebulae) nebula.reveal.value = reveal;
			Object.assign(this.#camera, { far, fov });
			this.#camera.position.copy(position);
			this.#camera.quaternion.copy(quaternion);
			this.#camera.updateProjectionMatrix();
			this.#simTime = simTime;
			this.#placeBodies();
			this.setQuality(quality);
			this.tune(tuning);
		};
	}

	/** Every body in the sky, the clock frozen and the camera on a fixed view, so each variant renders the exact same frame. */
	#stage(scenario: BenchScenario) {
		for (const body of this.#bodies.values()) {
			body.group.visible = true;
			body.mesh.scale.setScalar(1);
			body.reveal.value = 1;
			if (body.orbit) body.orbit.visible = true;
		}
		for (const nebula of this.#sky.nebulae.values()) nebula.reveal.value = 1;
		this.#simTime = 100;
		this.#placeBodies();
		const views: Record<BenchScenario, () => [Vector3, Vector3]> = {
			home: () => [this.#overviewPosition(), this.#earth.position],
			jupiter: () => [this.#viewpoint('jupiter'), this.#positionOf('jupiter')!],
			saturn: () => [this.#viewpoint('saturn'), this.#positionOf('saturn')!],
			sky: () => [this.#observerPosition().clone(), this.#observerPosition().add(GALAXY_CORE)],
			sun: () => [this.#viewpoint('sun'), ORIGIN],
			system: () => [new Vector3(0, 1600, 2600), ORIGIN],
		};
		const [position, look] = views[scenario]();
		this.#camera.fov = 50;
		this.#camera.far = 4 * EARTH_ORBIT * 9.6 + SKY_DISTANCE;
		this.#camera.position.copy(position);
		this.#camera.lookAt(look);
		this.#camera.updateProjectionMatrix();
	}

	#start() {
		this.#lastTime = 0;
		void this.#renderer.setAnimationLoop(this.#frame);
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
		const companions = [...this.#bodies.values()].filter(other => other.look.shownWith === id && !other.group.visible);
		body.startReveal();
		body.showOrbit(orbitFade.value > 0);
		for (const companion of companions) companion.startReveal(false);
		this.#revealing = [body, ...companions];
		this.#fitZoomRange();
		this.revealed = id;
		this.mode = 'discovery';
		this.#applyGlare();
		this.#onDiscover(id);
		this.#flyTo(() => this.#viewpoint(id), () => body.group.position, 50, 3.2, () => this.#orbit(id));
	}

	#updateFlight(dt: number) {
		const flight = this.#flight!;
		flight.elapsed += dt;
		const t = easeInOut(Math.min(1, flight.elapsed / flight.duration));
		if (this.#warp) {
			this.#simTime = this.#warp.from + (this.#warp.to - this.#warp.from) * t;
			if (t >= 1) this.#warp = null;
		}
		const { from, look, step, toward, turn } = this.#arc;
		const earth = this.#earth.position;
		const to = flight.toPosition();
		if (flight.aroundEarth) {
			/**
			 * The direction from the Earth turns and the distance to it eases, so the path never comes closer to the globe than its nearer
			 * end. Offsets from the Earth carry the camera along while a warp moves the planet.
			 */
			toward.copy(to).sub(earth);
			const distance = MathUtils.lerp(flight.fromPosition.length(), toward.length(), t);
			turn.setFromUnitVectors(from.copy(flight.fromPosition).normalize(), toward.normalize());
			this.#camera.position.copy(from).applyQuaternion(step.identity().slerp(turn, t)).multiplyScalar(distance).add(earth);
		} else this.#camera.position.lerpVectors(flight.fromPosition, to, t);
		this.#camera.fov = flight.fromFov + (flight.toFov - flight.fromFov) * t;
		this.#camera.updateProjectionMatrix();
		this.#camera.lookAt(this.#flightLook.lerpVectors(flight.aroundEarth ? look.copy(flight.fromLook).add(earth) : flight.fromLook, flight.toLook(), t));
		if (flight.elapsed < flight.duration) return;
		this.#flight = null;
		flight.onEnd();
	}

	/**
	 * Eases the picture toward the free area of the screen in the ship view and back to the center once it is left. On a phone the free
	 * area is the upper part whatever covers the bottom (the sheet or the introduction's card), on a wide screen only the open sheet takes space.
	 */
	#updateShipShift(dt: number) {
		const goal = this.#shipView && (innerWidth < SHIP_SHEET.breakpoint || this.#shipSheet) ? 1 : 0;
		if (this.#shipShift === goal) return;
		this.#shipShift += (goal - this.#shipShift) * (1 - Math.exp(-dt * 3));
		if (Math.abs(goal - this.#shipShift) < 1e-3) this.#shipShift = goal;
		this.#applyShipShift();
	}

	/** Camera just above the Earth, turned by the drag and zoomed by the field of view, at the eyepiece, on a nebula or on a measured star. */
	#updateEyepiece(dt: number) {
		if (Math.abs(this.#fovGoal - this.#camera.fov) > 1e-3) {
			this.#camera.fov += (this.#fovGoal - this.#camera.fov) * (1 - Math.exp(-dt * ZOOM_EASE));
			this.#camera.updateProjectionMatrix();
		}
		const position = this.#observerPosition();
		this.#camera.position.copy(position);
		this.#camera.lookAt(position.add(direction(this.#yaw, this.#pitch)));
	}

	#updateObserve(dt: number) {
		const target = this.#target;
		if (!target) return;
		this.#yaw -= SKY_DRIFT * dt;
		this.#updateEyepiece(dt);

		const signal = this.#signal;
		if (target instanceof Body) signal.position.copy(target.group.position);
		else signal.position.copy(this.#camera.position).addScaledVector(target.direction, DEEP_SKY_DISTANCE);
		const distance = signal.position.distanceTo(this.#camera.position);
		const viewHeight = 2 * distance * Math.tan(MathUtils.degToRad(this.#camera.fov) / 2);
		signal.scale.setScalar((viewHeight * SIGNAL_SIZE) / this.#canvas.clientHeight);

		const projected = signal.position.clone().project(this.#camera);
		const behind = projected.z > 1;
		const x = (projected.x * this.#canvas.clientWidth) / 2;
		const y = (-projected.y * this.#canvas.clientHeight) / 2;
		const inside = !behind && Math.hypot(x, y) < RETICLE_RADIUS;
		const needsZoom = target instanceof ChartStar ? target.faint : target.object.era !== CosmosEras.NAKED_EYE;
		const faint = inside && needsZoom && this.#camera.fov > REFRACTOR_FOV;
		if (faint !== this.faint) this.faint = faint;
		/** Zooming in resolves faster but makes the drift carry the signal out of the reticle sooner. */
		const rate = 0.1 * (55 / this.#camera.fov);
		this.#progress = inside && !faint ? Math.min(1, this.#progress + dt * rate) : Math.max(0, this.#progress - dt * 0.06);
		const onScreen = !behind && Math.abs(projected.x) < 0.92 && Math.abs(projected.y) < 0.92;
		const ring = this.#hud.progress.style;
		ring.opacity = onScreen ? '1' : '0';
		ring.transform = `translate(${x}px, ${y}px)`;
		ring.setProperty('--progress', String(this.#progress));
		this.#hud.arrow.style.opacity = inside || onScreen ? '0' : '1';
		if (!onScreen) {
			const angle = Math.atan2(behind ? -y : y, behind ? -x : x);
			const radius = Math.min(this.#canvas.clientWidth, this.#canvas.clientHeight) / 2 - 36;
			this.#hud.arrow.style.transform = `translate(${Math.cos(angle) * radius}px, ${Math.sin(angle) * radius}px) rotate(${angle}rad)`;
		}
		if (this.#progress >= 1) this.#startDiscovery(target);
	}

	#updateOverview(dt: number) {
		const focus = this.#shipView ? this.#shipFrame.centre : this.#positionOf(this.focused)!;
		const { delta, offset } = this.#overview;
		delta.copy(focus).sub(this.#lastFocus);
		this.#camera.position.add(delta);
		this.#controls.target.add(delta);
		this.#lastFocus.copy(focus);
		if (this.#distanceGoal !== null) {
			offset.copy(this.#camera.position).sub(this.#controls.target);
			const distance = offset.length();
			const next = distance + (this.#distanceGoal - distance) * (1 - Math.exp(-dt * ZOOM_EASE));
			this.#camera.position.copy(this.#controls.target).add(offset.setLength(next));
			if (Math.abs(this.#distanceGoal - next) < 1e-3) this.#distanceGoal = null;
		}
		this.#controls.update();
		if (this.#shipView) this.#keepAboveEarth();
	}

	/**
	 * Keeps the ship view's camera over the horizon plane at `SHIP_EARTH_CLEARANCE` Earth radii, tangent to the Earth under the ship: the
	 * camera never ends up inside the Earth, nor on its far side with the globe hiding the ship. A camera below the plane slides along it at
	 * the same distance from the ship.
	 */
	#keepAboveEarth() {
		const { centre, height, zenith } = this.#shipFrame;
		const offset = this.#overview.offset.copy(this.#camera.position).sub(centre);
		const floor = EARTH_RADIUS * SHIP_EARTH_CLEARANCE - height;
		const along = offset.dot(zenith);
		const distance = offset.length();
		if (along >= floor || distance <= -floor) return;
		offset.addScaledVector(zenith, -along).setLength(Math.sqrt(distance * distance - floor * floor)).addScaledVector(zenith, floor);
		this.#camera.position.copy(centre).add(offset);
		this.#camera.lookAt(centre);
	}

	/** Lit-side close-up, the Earth keeps its home view and the Sun is framed from the Earth's side. */
	#viewpoint(id: string) {
		if (id === 'earth') return this.#overviewPosition();
		const position = this.#positionOf(id)!;
		const size = this.#radiusOf(id);
		const fromSun = id === 'sun' ? this.#earth.position.clone().normalize().negate() : position.clone().normalize();
		const along = new Vector3().crossVectors(UP, fromSun).normalize();
		return position.clone().addScaledVector(fromSun, -5.6 * size).addScaledVector(along, 2.8 * size).addScaledVector(UP, 1.4 * size);
	}

	/** Unit direction from `from` to a target (a nebula or a star lies the same way from anywhere), written into `out`. */
	#toward(target: Target, from: Vector3, out = new Vector3()) {
		return target instanceof Body ? out.copy(target.group.position).sub(from).normalize() : out.copy(target.direction);
	}

	#zoom(factor: number) {
		const [min, max] = this.#gaze ? GAZE_FOV_RANGE : FOV_RANGE;
		this.#fovGoal = MathUtils.clamp(this.#fovGoal * factor, min, max);
	}
}
