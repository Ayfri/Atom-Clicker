import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { pass, texture, uniform, vec3 } from 'three/tsl';
import {
	BufferGeometry,
	DataTexture,
	Float32BufferAttribute,
	Line,
	LineDashedNodeMaterial,
	type Material,
	MathUtils,
	Matrix4,
	Mesh,
	NeutralToneMapping,
	type Node,
	NodeUpdateType,
	type Object3D,
	PerspectiveCamera,
	RenderPipeline,
	type RenderTarget,
	Scene,
	Sprite,
	SRGBColorSpace,
	type Texture,
	type TextureNode,
	Vector3,
	WebGPURenderer,
} from 'three/webgpu';
import { SOL, STARS_BY_ID } from '#data/stars.js';
import { PART_IDS, STAR_CHART_TARGETS } from '#data/starship.js';
import { type GeneratedBody, generateSystem, luminosityOf } from '#data/systems.js';
import { WORKSHOP } from '#helpers/cosmosFx.js';
import { perfTracker } from '#helpers/perf/perfTracker.js';
import type { GalaxyTrip } from '#lib/types/game.js';
import { Body, type BodyLook, type BodyObject } from '../bodies.js';
import { type ChartSpot, ChartStar, chartStarField, nearestChartStar } from '../chartStar.js';
import type { CosmosQuality } from '../CosmosScene.svelte.js';
import { Eyepiece, type EyepieceHud, MIN_ELONGATION, SKY_DRIFT } from '../eyepiece.js';
import { loadSurface } from '../maps.js';
import { DAY_MS, J2000, orbitFade } from '../orbits.js';
import { stopLoop } from '../renderLoop.js';
import { centerOf, detail, exposure, glare, realism, REALISTIC_PACE, releaseCenter } from '../shading.js';
import { Sky } from '../sky.js';
import { EARTH_ORBIT, ORIGIN, SKY_DISTANCE, STAR_DISTANCE, TURN, UP } from '../space.js';
import { glowSprite, PlanetMarkers, signalSprite } from '../sprites.js';
import { SHIP_LENGTH, Starship } from '../starship.js';
import { Sun } from '../sun.js';
import { lookOf, starLook } from './looks.js';
import { Base, siteOf, Station } from './outpost.js';
import { tintOf, worldParams } from './palettes.js';
import { WORLD_WIDTH, WorldBaker } from './worlds.js';

/** `sky` is the view from the colony world with the reticle up, `sun` the same view once the Sun is found. */
export type SystemMode = 'intro' | 'overview' | 'sky' | 'sun';

interface SystemOptions {
	hud: EyepieceHud;
	/** Called once the Sun is held in the reticle until the ring fills. */
	onSun: () => void;
	onZoomOut: () => void;
	orbits: boolean;
	/** Build share of every colony piece, null while the star has no colony. */
	pieces: readonly number[] | null;
	quality?: CosmosQuality;
	realistic?: boolean;
	/** Index of the body the ship is at. */
	shipBody: number;
	/** The view opens on the ship and stays with it, until the colony has a piece paid. Otherwise it opens on the body the ship is at. */
	shipFocus: boolean;
	/** Bodies that show a signal. */
	signals: readonly number[];
	star: string;
	/** Bodies already surveyed, drawn without their reveal. */
	surveyed: readonly number[];
	trip: GalaxyTrip | null;
	/** Dev only: forces the WebGL 2 backend, which the browser's screenshots capture. */
	webgl?: boolean;
}

interface Flight {
	duration: number;
	elapsed: number;
	fromLook: Vector3;
	fromPosition: Vector3;
	onEnd: () => void;
	/** Targets are read every frame, the bodies keep orbiting during the flight. */
	toLook: () => Vector3;
	toPosition: () => Vector3;
}

const BLOOM_EVERY = 2;
const BLOOM_SCALE = 0.5;
const BLOOM_STRENGTH = 0.65;
/** From the colony's sky the bloom stays a soft halo, the star would dazzle the player hunting for the Sun. */
const SKY_BLOOM_STRENGTH = 0.25;
/** Zoom range of the colony's sky, a wider view stretches it like a fisheye. */
const FOV_RANGE = [12, 55] as const;
/** Field of view of the camera in the overview and in every flight, the sky leaves it back at this. */
const OVERVIEW_FOV = 50;
/** Highest the player can look up or down in the colony's sky, a pitch of 90 degrees would flip the view. */
const MAX_PITCH = 1.45;
/** The sky opens at this field of view, and the Sun card narrows it. */
const SKY_FOV = 50;
const SUN_FOV = 30;
/** The flight to the sky lands looking this far past the Sun, so the player has to find it. */
const SKY_AIM = { pitch: 0.35, yaw: 1.1 } as const;
const MAX_PIXEL_RATIO = 1.5;
/** Limiting magnitude of the sky seen from a star: the bright field and the Milky Way, no faint stars and no deep-sky objects. */
const SKY_LIMIT = 5;
/** Screen radius under which a body still counts as tapped, so a far planet stays easy to pick. */
const PICK_RADIUS = 18;
/** Screen radius around the ship's center that counts as a tap on it: a fingertip on a ship a few px wide. */
const SHIP_PICK_RADIUS = 28;
/** Screen radius, in CSS px, around a chart star that counts as pointing at it: a fingertip needs more room than a mouse pointer. */
const CHART_PICK_RADIUS = { mouse: 14, touch: 28 } as const;
/** Seconds the name of a tapped star stays up, a finger leaves no hover to end it. */
const CHART_LABEL_SECONDS = 3;
/** The camera stays this many radii of the ship's bounding sphere from its center, so it never ends up inside a part. */
const SHIP_CLOSEST = 1.15;
const SIGNAL_SIZE = 44;
/** Gap under a signal sprite where its label hangs, in CSS px. */
const LABEL_GAP = 28;
/** Box of a signal label in CSS px, a little wider than its longest text: placing the labels reads no layout. */
const LABEL_BOX = { height: 44, spacing: 4, width: 124 };
/**
 * Share of a change of the viewed distance the exposure follows, around the distance where the star's light equals the Earth's (`sqrt(L)` AU):
 * 1 would light every viewed world alike, as the Solar System's scene does, and the star's luminosity would never show. At one half a world at
 * a quarter of that distance gets twice the light and one at four times it half, outer worlds stay readable.
 */
const EXPOSURE_ADAPTATION = 0.5;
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
const INTRO_SECONDS = 2.5;
const FLY_SECONDS = 2.2;
/** On a phone (under `breakpoint` px) the followed body sits at `height` of the screen's height, clear of the cards on the bottom half. */
const FOCUS_SHIFT = { breakpoint: 768, height: 0.3 };
/** The base shows within this many radii of the colony world, farther out one dot marks it. */
const BASE_RANGE = 6;
/** Size of the dot that marks the base, in CSS px. */
const BASE_DOT = 10;
/** Closest the camera gets to the colony world, in its radii: the base stands on the surface. Other worlds keep `BODY_CLOSEST`. */
const COLONY_CLOSEST = 1.15;
const BODY_CLOSEST = 1.6;
/** Distance, in radii of the colony world, of the camera that looks down on the base. */
const BASE_VIEW = 2.4;
/** How far the camera over the base leans toward the star, in units of its distance from the world's center. It looks at the center, so the larger the lean the farther the base sits off the view axis: 0.2 keeps it within 8 degrees, on a portrait phone the frame is 12 wide. */
const BASE_TILT = 0.2;
/** The station circles the colony world at this many of its radii, and never nearer than `STATION_CLEARANCE` above it: the station is 0.4 across, a small moon's radii would put it inside the surface. */
const STATION_RADII = 1.6;
const STATION_CLEARANCE = 0.55;
const STATION_SECONDS = 90;
/** Widest view around a body, in its radii, or in the reach of its moons' orbits: past it the camera pulls out to the whole system. */
const WIDEST_RADII = 40;
const WIDEST_MOONS = 3;
const easeInOut = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const direction = (yaw: number, pitch: number, out: Vector3) => out.setFromSphericalCoords(1, Math.PI / 2 - pitch, yaw);

/**
 * The view of a star system the ship is parked at: the star, the bodies the player surveyed drawn from textures baked on the GPU, a
 * signal on each body worth a visit, and the ship. It shares the shading, the sky and the body classes of the Solar System's scene, which
 * stays untouched.
 * @example const scene = await SystemScene.create(canvas, { hud, onSun, onZoomOut, orbits: true, shipBody: 2, signals: [], star: 'tau_ceti', surveyed: [2], trip: null });
 */
export class SystemScene {
	backend = $state('');
	/** The star whose name is up, with its screen position in client px: hovered by a mouse or tapped on a touch screen. */
	chartLabel = $state<ChartSpot | null>(null);
	/** The Sun is inside the reticle but too faint at this zoom. */
	faint = $state(false);
	/** The body the camera orbits, null for the star. The ship's view keeps the body the ship is at. */
	focused = $state<number | null>(null);
	/** The camera is in a flight, the Sky button only starts from a settled view. */
	flying = $state(false);
	fps = $state(0);
	/** The pointer is over something a tap picks. */
	hovered = $state(false);
	mode = $state<SystemMode>('intro');
	/** From the start of the flight to the colony's sky until it leaves: the HUD gives its cards and signal labels up for the reticle. */
	observing = $state(false);
	orbits = $state(true);
	quality = $state<CosmosQuality>('high');
	/** Real sunlight of the star in place of the drawn lighting, see `setRealistic`. */
	realistic = $state(false);
	/** Body index the player tapped, the HUD clears it to close its card. */
	selected = $state<number | null>(null);

	/** Signal labels of the HUD by body index: `#placeLabels` writes their transform after each render. */
	readonly labels = new Map<number, HTMLElement>();
	readonly star: string;

	/** Where the camera looks while it looks around: the look point of the flight to the sky, and the scratch of `#updateSky`. */
	readonly #aim = new Vector3();
	/** The albedo reads of every body, a bake swaps their texture. */
	readonly #albedo = new Map<number, TextureNode>();
	readonly #baker: WorldBaker;
	/** The surface base of the colony, a child of the colony world's mesh. */
	readonly #base = new Base();
	/** Scratch of `#overBase`, whose result only lives until the flight has read it. */
	readonly #baseView = { out: new Vector3(), toStar: new Vector3() };
	/** Marks the base from beyond `BASE_RANGE`. */
	readonly #dot = glowSprite('#8ff5ff', 2, 1.6);
	readonly #site: Vector3;
	/** Bodies whose texture is baked. */
	readonly #baked = new Set<number>();
	readonly #blank = new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
	readonly #bloom: ReturnType<typeof bloom>;
	readonly #bodies: Body<BodyObject>[] = [];
	readonly #camera = new PerspectiveCamera(OVERVIEW_FOV, 1, 0.05, 8000);
	readonly #canvas: HTMLCanvasElement;
	/** The Sun and the chart targets as seen from this star, their directions fixed for the whole visit. */
	readonly #chartStars: readonly ChartStar[];
	/** Index of the colony world, where the ship waits before the first trip. */
	readonly #colony: number;
	readonly #controls: OrbitControls;
	/** Length of a dash and of a gap of the trip line, a sixtieth of it. */
	readonly #dash = uniform(1);
	readonly #eyepiece: Eyepiece;
	readonly #generated: readonly GeneratedBody[];
	/** Scene distance at which the star lights a world like the Sun lights the Earth: `sqrt(L)` times the Earth's orbit. */
	readonly #habitable: number;
	/** Boxes of the labels placed so far this frame, the pool only grows to the number of signals. */
	readonly #labelBoxes: { top: number; x: number }[] = [];
	readonly #looks: BodyLook[];
	readonly #maps: Texture[];
	readonly #markers: PlanetMarkers;
	readonly #onSun: () => void;
	readonly #onZoomOut: () => void;
	/** The follow step, the zoom offset and the look point of a flight, `#updateOverview` and `#updateFlight` only. */
	readonly #overview = { delta: new Vector3(), look: new Vector3(), offset: new Vector3() };
	/** Scratch of `#placeLabels`. */
	readonly #parentSpot = new Vector3();
	readonly #pipeline: RenderPipeline;
	/** The fingers and the mouse button held down while looking around, which turn the view or zoom it. */
	readonly #pointers = new Map<number, { x: number; y: number }>();
	readonly #projected = new Vector3();
	/** Zoom out asked past the widest view so far and the time of its last step, see `ZOOM_OUT_PULL`. */
	readonly #pull = { amount: 0, at: 0 };
	readonly #renderer: WebGPURenderer;
	readonly #resize: ResizeObserver;
	readonly #scene = new Scene();
	readonly #ship = new Starship();
	/** Scratch of `#placeShip`. */
	readonly #shipFrame = { back: new Vector3(), basis: new Matrix4(), from: new Vector3(), nose: new Vector3(), to: new Vector3(), toStar: new Vector3(), up: new Vector3() };
	/** The signal on the Sun in the colony's sky. */
	readonly #signal = signalSprite();
	readonly #signalSprites: Sprite[];
	readonly #sky: Sky;
	/** The Sun as seen from this star, the target of the colony's sky. */
	readonly #sol: ChartStar;
	readonly #station = new Station();
	readonly #sun: Sun;
	readonly #targets = new Map<number, RenderTarget>();
	readonly #touches = new Map<number, { x: number; y: number }>();
	readonly #tripLine: Line<BufferGeometry, LineDashedNodeMaterial>;
	/** Scratch of `#viewFrom`, whose result only lives until the flight has read it. */
	readonly #viewFrame = { along: new Vector3(), fromStar: new Vector3(), view: new Vector3() };
	readonly #withBloom: Node;
	readonly #withoutBloom: Node;

	/**
	 * Where the pointer or finger is that raised `chartLabel`, how far the star may drift from it, the seconds left and the canvas's place when
	 * it was raised (a mounting transition moves the canvas, so it is read at the event and not cached from the resize). Only read while the label is up.
	 */
	#chartHold = { radius: 0, rect: { height: 0, left: 0, top: 0, width: 0 }, seconds: 0, x: 0, y: 0 };
	/** Whether the first bake of every archetype has compiled its shader, the queue waits for it. */
	#compiled = false;
	/** Wheel zoom eases toward this goal every frame instead of jumping a whole step per notch. */
	#distanceGoal: number | null = null;
	#flight: Flight | null = null;
	/** Field of view the colony's sky eases toward, zoomed by the wheel and a pinch. */
	#fovGoal = SKY_FOV;
	#fpsFrames = 0;
	#fpsTime = 0;
	/** Build share of every colony piece, null while there is no colony: the station and the base only exist with one. */
	#fractions: readonly number[] | null;
	#lastFocus = new Vector3();
	#lastInput = 0;
	#lastRender = 0;
	#lastTime = 0;
	#paused = false;
	#pitch = 0;
	/** Where a pointer went down, a release close to it is a tap. */
	#press: { x: number; y: number } | null = null;
	#qualityProbe = { frames: 0, time: 0 };
	/** Bodies to bake, the next one first. */
	#queue: number[] = [];
	/** What `realism` eases toward, 1 for the real sunlight. */
	#realismGoal = 0;
	/** The farthest the orbit controls zoom out. */
	#reach = 0;
	#renders = 0;
	/** Bodies growing in after their survey. */
	#revealing: Body<BodyObject>[] = [];
	#shipBody: number;
	/** The camera follows the ship instead of `focused`'s body. Any other focus ends it. */
	#shipView = false;
	#signals: readonly number[];
	#simTime = 0;
	/** The canvas size in CSS px, written by the resize handling so no frame reads the layout. */
	#size = { height: 0, width: 0 };
	#surveyed: readonly number[];
	#trip: GalaxyTrip | null;
	/** Surveyed bodies waiting for their bake, and whether they grow in once it lands. */
	#wanted = new Map<number, boolean>();
	/** Sky clock fast-forward played during the flight to the sky, it carries the colony's star out of the Sun's glare. */
	#warp: { from: number; to: number } | null = null;
	#yaw = 0;

	private constructor(
		canvas: HTMLCanvasElement,
		renderer: WebGPURenderer,
		{ hud, onSun, onZoomOut, orbits, pieces, quality, realistic = false, shipBody, shipFocus, signals, star, surveyed, trip }: SystemOptions,
		sunMasks: Texture | null,
		milkyWay: Texture | null,
	) {
		this.#canvas = canvas;
		this.#eyepiece = new Eyepiece(hud);
		this.#onSun = onSun;
		this.#onZoomOut = onZoomOut;
		this.#renderer = renderer;
		this.backend = 'isWebGPUBackend' in renderer.backend ? 'WebGPU' : 'WebGL 2';
		this.star = star;
		this.#shipBody = shipBody;
		this.#fractions = pieces;
		this.#signals = signals;
		this.#surveyed = surveyed;
		this.#trip = trip;
		this.#maps = [sunMasks, milkyWay].filter((map): map is Texture => map !== null);
		this.#blank.colorSpace = SRGBColorSpace;
		this.#blank.needsUpdate = true;
		/** The uniforms are shared with the Solar System's scene: its exposure, glare and detail must not leak in, `#adaptExposure` sets this star's below. */
		this.realistic = realistic;
		realism.value = this.#realismGoal = realistic ? 1 : 0;
		glare.value = 0;
		detail.value = quality === 'low' ? 0 : 1;

		const nearby = STARS_BY_ID[star];
		this.#habitable = Math.sqrt(luminosityOf(nearby)) * EARTH_ORBIT;
		const system = generateSystem(nearby);
		this.#colony = system.colony;
		this.#generated = system.bodies;
		this.#baker = new WorldBaker(renderer);
		/** Planets are generated before their moons, so every parent look exists when its moons come. */
		this.#looks = system.bodies.map(body => lookOf(body, system));
		const sinceJ2000 = (Date.now() - J2000) / DAY_MS;
		for (const body of system.bodies) {
			const node = texture(this.#blank);
			this.#albedo.set(body.index, node);
			const object: BodyObject = { color: tintOf(body), id: body.id, orbits: body.parent === null ? undefined : system.bodies[body.parent].id };
			const parent = body.parent === null ? undefined : this.#looks[body.parent];
			const drawn = new Body(object, this.#looks[body.index], parent, false, false, node.rgb, sinceJ2000);
			this.#bodies.push(drawn);
			this.#scene.add(drawn.group);
			if (drawn.orbit) this.#scene.add(drawn.orbit);
		}
		const planets = this.#bodies.filter(body => body.around === 'sun');
		const reach = Math.max(...planets.map(({ look }) => look.distance * (1 + (look.eccentricity ?? 0))));
		this.#reach = reach * 1.8;
		this.#camera.far = reach * 3.6 + SKY_DISTANCE;

		const { radius, tint } = starLook(nearby);
		this.#sun = new Sun(sunMasks, { radius, tint });
		this.#sky = new Sky(id => (id === 'sky' && milkyWay ? texture(milkyWay).rgb : vec3(0)), SKY_LIMIT, []);
		/** The nebulae stay where they are: the catalogue has no distance for them, and at kiloparsecs a dozen light-years would not move them. */
		this.#chartStars = [...STAR_CHART_TARGETS.map(id => STARS_BY_ID[id]), SOL].filter(other => other !== nearby).map(other => new ChartStar(other, nearby));
		this.#sol = this.#chartStars.find(({ star: other }) => other === SOL)!;
		this.#sky.group.add(chartStarField(this.#chartStars));
		this.#markers = new PlanetMarkers(planets);
		this.#signalSprites = system.bodies.map(() => signalSprite());
		this.#ship.reveal(1);
		for (const id of PART_IDS) this.#ship.parts[id].set(1);
		/** Two points and the distance along the line, rewritten each frame: `computeLineDistances` would allocate a new attribute every time. */
		const route = new BufferGeometry()
			.setAttribute('position', new Float32BufferAttribute(new Float32Array(6), 3))
			.setAttribute('lineDistance', new Float32BufferAttribute(new Float32Array(2), 1));
		const dashed = new LineDashedNodeMaterial({ color: WORKSHOP, depthWrite: false, opacity: 0.8, transparent: true });
		dashed.dashSizeNode = dashed.gapSizeNode = this.#dash;
		this.#tripLine = new Line(route, dashed);
		this.#tripLine.frustumCulled = false;
		this.#tripLine.visible = false;
		this.#scene.add(this.#sun.group, this.#sky.group, this.#markers.sprite, this.#ship.group, this.#station.group, this.#dot, this.#tripLine, this.#signal, ...this.#signalSprites);
		/** The base is a child of the world's mesh, so it turns with the surface. */
		this.#site = siteOf(system.bodies[system.colony].seed);
		this.#base.place(this.#site, this.#looks[system.colony].radius);
		this.#bodies[system.colony].mesh.add(this.#base.group);
		this.setPieces(pieces);

		const sceneColor = pass(this.#scene, this.#camera).getTextureNode('output');
		this.#bloom = bloom(sceneColor, BLOOM_STRENGTH, 0.3, 1);
		this.#bloom.setResolutionScale(BLOOM_SCALE);
		this.#withoutBloom = sceneColor;
		this.#withBloom = sceneColor.add(this.#bloom);
		this.#pipeline = new RenderPipeline(renderer, this.#withBloom);

		this.#controls = new OrbitControls(this.#camera, canvas);
		this.#controls.enableDamping = true;
		this.#controls.enablePan = false;
		this.#controls.enabled = false;

		this.orbits = orbits;
		orbitFade.value = orbits ? 1 : 0;
		this.#placeBodies();
		this.#placeShip();
		this.#resize = new ResizeObserver(() => this.#fit());
		this.#fit();

		/** The colony world is known from Earth, so it is drawn from the start, surveyed or not. Then the surveyed bodies, then the signals so a survey finds its texture ready. */
		const drawn = [...new Set([system.colony, ...surveyed])];
		for (const index of drawn) this.#wanted.set(index, false);
		this.#queue = [...new Set([...drawn, ...signals])];
		this.#playIntro(shipFocus);
		this.#adaptExposure(1);
		this.#applyGlare();
		if (quality) this.setQuality(quality);
	}

	/**
	 * The first bake of every archetype starts at once and is not awaited: it runs while the arrival run still covers the scene, and the
	 * bake queue waits for it. A cold compile takes about four seconds per system on a desktop. A build that throws frees what it holds
	 * before rethrowing, so a retry starts from nothing.
	 */
	static async create(canvas: HTMLCanvasElement, options: SystemOptions) {
		/** Reversed float depth, like the Solar System's scene, which needs it out to Pluto's orbit. */
		const renderer = new WebGPURenderer({ antialias: true, canvas, forceWebGL: options.webgl, reversedDepthBuffer: true });
		let scene: SystemScene | undefined;
		try {
			/** Neutral keeps the flat cartoon colors as picked. */
			renderer.toneMapping = NeutralToneMapping;
			renderer.setClearColor(0x000000, 1);
			renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
			const [sunMasks, milkyWay] = await Promise.all([loadSurface('sun').catch(() => null), loadSurface('sky').catch(() => null), renderer.init()]);
			const built = new SystemScene(canvas, renderer, options, sunMasks, milkyWay);
			scene = built;
			built.#listen();
			const archetypes = new Set(generateSystem(STARS_BY_ID[options.star]).bodies.map(body => body.archetype));
			/** A bake closed mid-way leaves the GPU call without its target, which is no error to report. */
			built.#baker.compile(archetypes).then(
				() => (built.#compiled = true),
				() => {},
			);
			/** The build and the first render are two tasks with a frame in between, the delay queues the render behind the timers that came due. */
			await new Promise<void>(resolve => setTimeout(resolve, 1));
			built.#compileHidden();
			built.#start();
			return built;
		} catch (error) {
			/** A renderer that never initialized has nothing to dispose and rejects. */
			if (scene) scene.dispose();
			else renderer.dispose().catch(() => {});
			throw error;
		}
	}

	dispose() {
		stopLoop(this.#renderer);
		this.#resize.disconnect();
		this.#canvas.removeEventListener('pointerdown', this.#onPointerDown);
		this.#canvas.removeEventListener('wheel', this.#onWheel, { capture: true });
		window.removeEventListener('pointermove', this.#onPointerMove);
		window.removeEventListener('pointerup', this.#onPointerUp);
		window.removeEventListener('pointercancel', this.#onPointerUp);
		document.removeEventListener('visibilitychange', this.#onVisibility);
		this.#controls.dispose();
		this.#scene.traverse(object => {
			if (!(object instanceof Mesh || object instanceof Sprite || object instanceof Line)) return;
			object.geometry.dispose();
			(object.material as Material).dispose();
		});
		for (const target of this.#targets.values()) target.dispose();
		this.#baker.dispose();
		this.#blank.dispose();
		for (const map of this.#maps) map.dispose();
		/** Only the ids of this system, the Earth's uniform belongs to the Solar System's shaders. */
		for (const { object } of this.#bodies) releaseCenter(object.id);
		this.#pipeline.dispose();
		this.#renderer.dispose();
	}

	/** Flies to the ship and follows it from then on, also along a trip. Does nothing when the camera is already on it. */
	focusShip() {
		if (this.#shipView && !this.#flight) return;
		this.#flyToShip(FLY_SECONDS);
	}

	/** Flies to the colony world and orbits it: down on its base once that is `onBase`, the lit-side view of the whole world otherwise. */
	focusColony(onBase = false) {
		const index = this.#colony;
		this.#flyTo(
			() => (onBase ? this.#overBase() : this.#viewpoint(index)),
			() => this.#bodies[index].group.position,
			FLY_SECONDS,
			() => this.#enterOverview(index),
		);
	}

	/** Flies to a body and orbits it from then on. */
	focus(index: number) {
		this.#flyTo(
			() => this.#viewpoint(index),
			() => this.#bodies[index].group.position,
			FLY_SECONDS,
			() => this.#enterOverview(index),
		);
	}

	/**
	 * Flies to the colony world and lands in its sky, where the Sun is the signal to keep in the reticle. It starts from the settled overview
	 * only, so a flight in progress refuses it. A Sun too close to the colony's star is waited out: the flight fast-forwards the clock by half
	 * a period of the colony's planet (the parent's for a moon), which turns the star to the other side of the sky.
	 */
	observeSun() {
		if (this.mode !== 'overview' || this.#flight) return false;
		this.mode = 'intro';
		this.selected = null;
		this.#setChartLabel(null);
		const world = this.#bodies[this.#colony];
		const sun = this.#sol.direction;
		const glared = sun.angleTo(this.#projected.copy(world.group.position).negate()) < MIN_ELONGATION;
		const planet = this.#bodies[this.#generated[this.#colony].parent ?? this.#colony];
		const aim = {
			pitch: MathUtils.clamp(Math.asin(sun.y) + SKY_AIM.pitch, -MAX_PITCH, MAX_PITCH),
			yaw: Math.atan2(sun.x, sun.z) + SKY_AIM.yaw,
		};
		const turn = direction(aim.yaw, aim.pitch, new Vector3());
		this.#flyTo(
			() => world.group.position,
			() => this.#aim.copy(world.group.position).add(turn),
			FLY_SECONDS,
			() => {
				({ pitch: this.#pitch, yaw: this.#yaw } = aim);
				this.#eyepiece.progress = 0;
				this.#fovGoal = SKY_FOV;
				this.#signal.visible = true;
				world.mesh.visible = false;
				this.#showOrbitLines(false);
				this.mode = 'sky';
				this.#applyGlare();
			},
		);
		/** Set after `#flyTo`, which clears the warp and leaves the sky of the previous flight. */
		this.#warp = glared ? { from: this.#simTime, to: this.#simTime + planet.look.period / 2 } : null;
		this.observing = true;
		/** The sky is centered, so the phone's view offset goes at the start of the flight instead of jumping at its end. */
		this.#fit();
		return true;
	}

	/** Screen position in canvas px of the star (`sun`) and of every surveyed body, the ones that are inside the view. */
	onScreen(): { id: string; x: number; y: number }[] {
		const { height, width } = this.#size;
		const drawn = [{ id: 'sun', position: ORIGIN }, ...this.#bodies.filter(body => body.group.visible).map(body => ({ id: body.object.id, position: body.group.position }))];
		return drawn.flatMap(({ id, position }) => {
			const projected = this.#projected.copy(position).project(this.#camera);
			if (projected.z > 1 || Math.abs(projected.x) > 0.95 || Math.abs(projected.y) > 0.95) return [];
			return [{ id, x: ((projected.x + 1) / 2) * width, y: ((1 - projected.y) / 2) * height }];
		});
	}

	/** Flies back to the wide view of the star and orbits it. */
	overview() {
		this.selected = null;
		this.#flyTo(
			() => this.#overviewPosition(),
			() => ORIGIN,
			FLY_SECONDS,
			() => this.#enterOverview(null),
		);
	}

	/**
	 * Which bodies show a signal and which are surveyed. A body surveyed since the last call grows in once its texture is baked, one that is
	 * no longer surveyed (a save loaded at the same star) goes away. The colony world is drawn either way, a survey adds nothing to its look.
	 */
	setBodies(signals: readonly number[], surveyed: readonly number[]) {
		const before = this.#surveyed;
		this.#signals = signals;
		this.#surveyed = surveyed;
		for (const index of before) if (index !== this.#colony && !surveyed.includes(index)) this.#close(index);
		for (const index of surveyed) {
			if (index === this.#colony || before.includes(index)) continue;
			if (this.#baked.has(index)) this.#open(index, true);
			else {
				this.#wanted.set(index, true);
				this.#queue = [index, ...this.#queue.filter(other => other !== index)];
			}
		}
		for (const index of signals) if (!this.#baked.has(index) && !this.#queue.includes(index)) this.#queue.push(index);
	}

	/** Shows the station and the base with the build share of each piece of the colony, or nothing for null. */
	setPieces(fractions: readonly number[] | null) {
		this.#fractions = fractions;
		if (!fractions) return;
		this.#station.set(fractions[0]);
		this.#base.set([fractions[1], fractions[2], fractions[3]]);
	}

	/** Fades the orbit lines in or out over `ORBIT_FADE`, the dots of the planets stay. */
	setOrbits(orbits: boolean) {
		this.orbits = orbits;
		if (orbits && !this.#looking) this.#showOrbitLines(true);
	}

	/** Stops the render loop while something covers the view, like a modal or the star map. */
	setPaused(paused: boolean) {
		if (paused === this.#paused) return;
		this.#paused = paused;
		/** A view coming back from the star map is still at its widest: one more notch must not open the map again. */
		this.#pull.amount = 0;
		if (paused) this.#setChartLabel(null);
		this.#onVisibility();
	}

	/**
	 * Low drops bloom, the corona, the hazes, the Milky Way and the quarter of the stars, bakes the worlds at half the width and draws at a
	 * pixel ratio of 1. Any set quality ends the slow-start probe, so it never overrides the player's pick.
	 */
	setQuality(quality: CosmosQuality) {
		const high = quality === 'high';
		this.#qualityProbe.frames = -1;
		this.quality = quality;
		detail.value = high ? 1 : 0;
		this.#sky.setQuality(high);
		this.#scene.traverse(object => {
			if (object.userData.highOnly) object.visible = high;
		});
		this.#applyGlare();
		this.#renderer.setPixelRatio(high ? Math.min(devicePixelRatio, MAX_PIXEL_RATIO) : 1);
		this.#fit();
		for (const index of this.#baked) if (!this.#queue.includes(index)) this.#queue.push(index);
	}

	/**
	 * Cross-fades to the star's real light: inverse-square falloff under an exposure that follows the star's luminosity and the viewed
	 * distance, black night sides, no drawn limbs, no corona, steady stars. The clock slows to `REALISTIC_PACE`.
	 */
	setRealistic(realistic: boolean) {
		this.realistic = realistic;
		this.#realismGoal = realistic ? 1 : 0;
	}

	/** Moves the ship to a body, or along a trip between two. A camera that follows it takes the zoom range of where the ship is. */
	setShip(body: number, trip: GalaxyTrip | null) {
		this.#shipBody = body;
		this.#trip = trip;
		this.#placeShip();
		if (!this.#shipView) return;
		this.focused = body;
		this.#controls.maxDistance = this.#shipWidest();
	}

	/** Leaves the colony's sky, the camera flies out to the lit side of the colony world. */
	stopObserving() {
		this.focusColony();
	}

	/** Eases the exposure toward the viewed point's distance from the star (the camera's during a flight), never under 3 star radii. `ease` 1 jumps there. */
	#adaptExposure(ease: number) {
		const viewed = this.#flight || this.mode !== 'overview' ? this.#camera.position : this.#controls.target;
		const distance = Math.max(viewed.length(), this.#sun.radius * 3);
		const goal = 2 * Math.log(this.#habitable) + EXPOSURE_ADAPTATION * 2 * Math.log(distance / this.#habitable);
		exposure.value = Math.exp(MathUtils.lerp(Math.log(exposure.value), goal, ease));
	}

	/** Bloom and the corona, off in low quality. */
	#applyGlare() {
		const high = this.quality === 'high';
		this.#sun.corona = high;
		this.#bloom.strength.value = this.#looking ? SKY_BLOOM_STRENGTH : BLOOM_STRENGTH;
		const output = high ? this.#withBloom : this.#withoutBloom;
		if (this.#pipeline.outputNode === output) return;
		this.#pipeline.outputNode = output;
		this.#pipeline.needsUpdate = true;
		/** The rebuild registers the bloom for frame updates only if its next render has it on, built on a skipped frame it froze on a stale glare. */
		this.#renders = -1;
	}

	/** Bakes the next body of the queue, once the shaders are compiled. A body surveyed meanwhile then shows, growing in or not. */
	#bakeNext() {
		if (!this.#compiled || this.#queue.length === 0) return;
		const index = this.#queue.shift()!;
		const { archetype, seed } = this.#generated[index];
		const target = this.#baker.bake(archetype, worldParams(archetype, seed), WORLD_WIDTH[this.quality]);
		this.#albedo.get(index)!.value = target.texture;
		this.#targets.get(index)?.dispose();
		this.#targets.set(index, target);
		this.#baked.add(index);
		const reveal = this.#wanted.get(index);
		if (reveal === undefined) return;
		this.#wanted.delete(index);
		this.#open(index, reveal);
	}

	/** Where a chart star is on the screen, null behind the camera or past the edge of the view. A star is a direction, so it never moves with the camera. */
	#chartSpot({ direction, star }: ChartStar, rect: Pick<DOMRect, 'height' | 'left' | 'top' | 'width'>): ChartSpot | null {
		const projected = this.#skyPoint(direction, this.#projected).project(this.#camera);
		if (projected.z > 1 || Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1) return null;
		return { id: star.id, x: rect.left + ((1 + projected.x) * rect.width) / 2, y: rect.top + ((1 - projected.y) * rect.height) / 2 };
	}

	/** Takes a body that is no longer surveyed out of the view. Its baked texture stays, a later survey shows it without baking again. */
	#close(index: number) {
		const body = this.#bodies[index];
		this.#wanted.delete(index);
		this.#revealing = this.#revealing.filter(other => other !== body);
		body.revealTime = -1;
		body.discovered = false;
		body.group.visible = false;
		body.flash.scale.setScalar(0);
		body.mesh.scale.setScalar(0.001);
		body.reveal.value = 0;
		body.showOrbit(false);
		if (this.selected === index) this.selected = null;
		if (this.focused === index && !this.#shipView) this.overview();
	}

	#enterOverview(index: number | null) {
		this.#orbit(index);
		this.mode = 'overview';
	}

	#fit() {
		const { clientHeight, clientWidth } = this.#canvas;
		if (!clientWidth || !clientHeight) return;
		this.#size.height = clientHeight;
		this.#size.width = clientWidth;
		this.#renderer.setSize(clientWidth, clientHeight, false);
		this.#camera.aspect = clientWidth / clientHeight;
		/** The colony's sky is centered: the reticle sits in the middle of the screen, so the hold zone must too. */
		if (!this.observing && innerWidth < FOCUS_SHIFT.breakpoint) this.#camera.setViewOffset(clientWidth, clientHeight, 0, clientHeight * (0.5 - FOCUS_SHIFT.height), clientWidth, clientHeight);
		else this.#camera.clearViewOffset();
		this.#camera.updateProjectionMatrix();
	}

	#flyToShip(duration: number) {
		const { group, radius } = this.#ship;
		this.#flyTo(
			() => this.#viewFrom(group.position, radius),
			() => group.position,
			duration,
			() => {
				this.#orbitShip();
				this.mode = 'overview';
			},
		);
	}

	/** Every flight but the one to the sky leaves the sky first, and ends the sky clock's warp, which belongs to the flight that asked for it. */
	#flyTo(to: () => Vector3, look: () => Vector3, duration: number, onEnd: () => void) {
		if (this.observing) this.#leaveSky();
		this.#warp = null;
		this.flying = true;
		this.#controls.enabled = false;
		this.#distanceGoal = null;
		const fromPosition = this.#camera.position.clone();
		const fromLook = this.#camera.getWorldDirection(new Vector3()).multiplyScalar(10).add(fromPosition);
		this.#flight = { duration, elapsed: 0, fromLook, fromPosition, onEnd, toLook: look, toPosition: to };
	}

	/** Moves the name with its star while the view turns, and takes it down once the star leaves the pointer or finger, the view or the settled overview. */
	#followChartLabel(dt: number) {
		const hold = this.#chartHold;
		hold.seconds -= dt;
		const star = this.#chartStars.find(({ star: { id } }) => id === this.chartLabel!.id)!;
		const spot = this.mode === 'overview' && !this.#flight && hold.seconds > 0 ? this.#chartSpot(star, hold.rect) : null;
		this.#setChartLabel(spot && Math.hypot(spot.x - hold.x, spot.y - hold.y) <= hold.radius ? spot : null);
	}

	#frame = (now: number) => {
		/** A few ms of slack so a 60 Hz display renders every other frame instead of drifting between one and two. */
		const idle = (this.mode === 'overview' || this.mode === 'sun') && !this.#flight && now - this.#lastInput > INPUT_SETTLE;
		/** Skipped before any scene work, and `#lastTime` stays put so the next frame's dt covers the skipped time. */
		if (idle && now - this.#lastRender < IDLE_FRAME - 4) return;
		const start = performance.now();
		const dt = this.#lastTime ? Math.min((now - this.#lastTime) / 1000, 0.1) : 0;
		this.#lastTime = now;
		this.#simTime += dt * REALISTIC_PACE ** realism.value;
		this.#placeBodies();
		this.#placeShip();
		this.#sky.update(dt);

		const fadeGoal = this.orbits ? 1 : 0;
		if (orbitFade.value !== fadeGoal) {
			orbitFade.value = MathUtils.clamp(orbitFade.value + Math.sign(fadeGoal - orbitFade.value) * (dt / ORBIT_FADE), 0, 1);
			if (orbitFade.value === 0) this.#showOrbitLines(false);
		}
		if (realism.value !== this.#realismGoal) realism.value = MathUtils.clamp(realism.value + Math.sign(this.#realismGoal - realism.value) * dt * 2, 0, 1);
		if (this.#flight) this.#updateFlight(dt);
		else if (this.#looking) this.#updateSky(dt);
		else this.#updateOverview(dt);
		this.#adaptExposure(1 - Math.exp(-dt * 3));
		if (this.#revealing.length) {
			for (const body of this.#revealing) body.updateReveal(dt);
			this.#revealing = this.#revealing.filter(body => body.revealTime >= 0);
		}
		this.#bakeNext();

		this.#lastRender = now;
		this.#placeOutposts();
		this.#placeSignals();
		this.#render();
		this.#placeLabels();
		if (this.chartLabel) this.#followChartLabel(dt);
		this.#measure(dt, idle);
		perfTracker.track('canvas:system', start);
	};

	/**
	 * Renders one frame with every hidden body, orbit line, signal and the trip line drawn and never culled, so a survey or a trip never
	 * stalls on compiling a shader. The bodies still carry the blank texture, a bake swaps it without a recompile.
	 */
	#compileHidden() {
		const hidden: Object3D[] = [...this.#bodies.flatMap(body => (body.orbit ? [body.group, body.orbit] : [body.group])), ...this.#signalSprites, this.#signal, this.#station.group, this.#dot, this.#tripLine];
		const states: [Object3D, boolean, boolean][] = [];
		/** The ship is fully built, so its wireframe stays out: it would compile a shader that is never drawn. */
		for (const root of [...hidden, this.#ship.group])
			root.traverse(object => {
				states.push([object, object.visible, object.frustumCulled]);
				if (hidden.includes(root)) object.visible = true;
				object.frustumCulled = false;
			});
		this.#render();
		for (const [object, visible, culled] of states) {
			object.visible = visible;
			object.frustumCulled = culled;
		}
	}

	/** Undoes the colony's sky for whatever flight leaves it: the world, the orbit lines, the field of view, the glare and the reticle. The ship, the trip line and the signals follow the mode. */
	#leaveSky() {
		this.observing = false;
		this.faint = false;
		this.#eyepiece.hide();
		this.#signal.visible = false;
		this.#pointers.clear();
		this.#bodies[this.#colony].mesh.visible = true;
		this.#showOrbitLines(this.orbits);
		this.#camera.fov = OVERVIEW_FOV;
		this.#fovGoal = SKY_FOV;
		this.mode = 'intro';
		this.#fit();
		this.#applyGlare();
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

	/** The camera stands on the colony world and the player turns it by hand, looking for the Sun or at it. */
	get #looking() {
		return this.mode === 'sky' || this.mode === 'sun';
	}

	/** One pointer drags the view like grabbing the sky, two zoom it by their distance. */
	#lookAround(event: PointerEvent) {
		const previous = this.#pointers.get(event.pointerId);
		if (!previous) return;
		if (this.#pointers.size === 1) {
			const perPixel = MathUtils.degToRad(this.#camera.fov / this.#size.height);
			this.#yaw += (event.clientX - previous.x) * perPixel;
			this.#pitch = MathUtils.clamp(this.#pitch + (event.clientY - previous.y) * perPixel, -MAX_PITCH, MAX_PITCH);
		} else {
			let other = previous;
			for (const [id, candidate] of this.#pointers) if (id !== event.pointerId) other = candidate;
			const before = Math.hypot(previous.x - other.x, previous.y - other.y);
			const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
			if (before > 0 && after > 0) this.#zoom(before / after);
		}
		previous.x = event.clientX;
		previous.y = event.clientY;
	}

	/**
	 * Counts rendered frames for the FPS readout, and drops to low quality once if the first seconds after the intro run slow. Idle frames
	 * (capped at 30 Hz on purpose) never feed the probe. It reads the frame interval, not the CPU time of a frame: WebGPU queues the GPU
	 * work without waiting for it, so a GPU-bound phone would look fast.
	 */
	#measure(dt: number, idle: boolean) {
		this.#fpsFrames++;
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

	#onPointerDown = (event: PointerEvent) => {
		/** A touch pinch goes through OrbitControls, a pending wheel goal would fight it. */
		this.#distanceGoal = null;
		this.#lastInput = event.timeStamp;
		this.#setChartLabel(null);
		this.#press = { x: event.clientX, y: event.clientY };
		if (this.#looking) this.#pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
		else if (event.pointerType === 'touch') this.#touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
	};

	#onPointerMove = (event: PointerEvent) => {
		if (event.buttons) this.#lastInput = event.timeStamp;
		if (this.#looking) return this.#lookAround(event);
		if (event.pointerType === 'mouse' && !event.buttons) {
			const pointing = this.mode === 'overview' && !this.#flight && event.target === this.#canvas;
			const hovered = pointing && (this.#shipAt(event.clientX, event.clientY) || this.#pick(event.clientX, event.clientY) !== undefined);
			if (hovered !== this.hovered) this.hovered = hovered;
			if (pointing && !hovered) this.#showChartLabel(event.clientX, event.clientY, CHART_PICK_RADIUS.mouse, Infinity);
			else this.#setChartLabel(null);
		}
		const touch = this.#touches.get(event.pointerId);
		if (!touch) return;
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
	};

	#onPointerUp = (event: PointerEvent) => {
		this.#pointers.delete(event.pointerId);
		this.#touches.delete(event.pointerId);
		const press = this.#press;
		this.#press = null;
		if (!press || this.#flight || this.mode !== 'overview' || Math.hypot(event.clientX - press.x, event.clientY - press.y) >= 6) return;
		const start = performance.now();
		const onShip = this.#shipAt(event.clientX, event.clientY);
		const target = onShip ? this.#shipBody : this.#pick(event.clientX, event.clientY);
		/** The first tap flies to a body or the ship, taps on it once landed only select it instead of restarting the flight. */
		if (target === null) this.overview();
		else if (target !== undefined) {
			if (onShip) this.focusShip();
			else if (target !== this.focused || this.#shipView) this.focus(target);
			this.selected = target;
		} else if (event.pointerType !== 'mouse') this.#showChartLabel(event.clientX, event.clientY, CHART_PICK_RADIUS.touch, CHART_LABEL_SECONDS);
		perfTracker.track('input:system-tap', start);
	};

	#onVisibility = () => {
		if (document.hidden || this.#paused) stopLoop(this.#renderer);
		else this.#start();
	};

	/** Registered on the capture phase so it stops OrbitControls' own wheel handler, which jumps a whole step per notch. */
	#onWheel = (event: WheelEvent) => {
		event.preventDefault();
		event.stopImmediatePropagation();
		this.#lastInput = event.timeStamp;
		const factor = Math.exp(event.deltaY * 0.0008);
		if (this.#looking) return this.#zoom(factor);
		if (this.mode !== 'overview' || this.#flight) return;
		const wanted = (this.#distanceGoal ?? this.#camera.position.distanceTo(this.#controls.target)) * factor;
		this.#distanceGoal = MathUtils.clamp(wanted, this.#controls.minDistance, this.#controls.maxDistance);
		this.#pullOut(Math.log(wanted / this.#distanceGoal), event.timeStamp);
	};

	/** Shows a surveyed body once its texture is baked: grown in out of the survey's flash, or at once on a load. */
	#open(index: number, reveal: boolean) {
		const body = this.#bodies[index];
		if (reveal) {
			body.startReveal();
			body.updateReveal(0);
			this.#revealing.push(body);
		} else {
			body.discovered = true;
			body.group.visible = true;
			body.mesh.scale.setScalar(1);
			body.reveal.value = 1;
		}
		body.showOrbit(this.orbits && !this.#looking);
	}

	/** Writes only a change, the label follows its star every frame and a pointer move repeats the same spot. */
	#setChartLabel(spot: ChartSpot | null) {
		const shown = this.chartLabel;
		if (spot ? shown?.id === spot.id && shown.x === spot.x && shown.y === spot.y : !shown) return;
		this.chartLabel = spot;
	}

	/** Puts up the name of the chart star within `radius` px of a point for `seconds`, or takes it down when there is none. Costs nothing between events. */
	#showChartLabel(clientX: number, clientY: number, radius: number, seconds: number) {
		const { height, left, top, width } = this.#canvas.getBoundingClientRect();
		const rect = { height, left, top, width };
		const spots = this.#chartStars.flatMap(star => this.#chartSpot(star, rect) ?? []);
		const spot = nearestChartStar(spots, clientX, clientY, radius);
		if (spot) Object.assign(this.#chartHold, { radius, rect, seconds, x: clientX, y: clientY });
		this.#setChartLabel(spot);
	}

	/** Hands the camera to the orbit controls around a body or the star, which then follow it along its orbit. */
	#orbit(index: number | null) {
		const position = this.#positionOf(index);
		this.#shipView = false;
		this.focused = index;
		this.#lastFocus.copy(position);
		this.#controls.target.copy(position);
		this.#controls.minDistance = this.#radiusOf(index) * (index === this.#colony ? COLONY_CLOSEST : BODY_CLOSEST);
		this.#controls.maxDistance = this.#widest(index);
		this.#controls.enabled = true;
		this.#controls.update();
	}

	/** Hands the camera to the orbit controls around the ship, `#updateOverview` then moves it along with the ship. */
	#orbitShip() {
		const { group, radius } = this.#ship;
		this.#shipView = true;
		this.focused = this.#shipBody;
		this.#lastFocus.copy(group.position);
		this.#controls.target.copy(group.position);
		this.#controls.minDistance = radius * SHIP_CLOSEST;
		this.#controls.maxDistance = this.#shipWidest();
		this.#controls.enabled = true;
		this.#controls.update();
	}

	/** Above the base, leaning toward the star by `BASE_TILT` for a view of its sides, looking down on the world. */
	#overBase() {
		const { out, toStar } = this.#baseView;
		const center = this.#bodies[this.#colony].group.position;
		this.#base.group.getWorldPosition(out).sub(center).normalize();
		toStar.copy(center).negate().normalize();
		return out
			.addScaledVector(toStar, BASE_TILT)
			.normalize()
			.multiplyScalar(BASE_VIEW * this.#looks[this.#colony].radius)
			.add(center);
	}

	/** Wide view from above the ecliptic, looking at the star. */
	#overviewPosition() {
		return new Vector3(0, this.#reach * 0.3, this.#reach * 0.55);
	}

	/**
	 * A body, the signal of a body not drawn yet, or the star whose center is where a screen point is, the smallest one wins where they overlap.
	 * Undefined for none, null for the star.
	 */
	#pick(clientX: number, clientY: number): number | null | undefined {
		const rect = this.#canvas.getBoundingClientRect();
		const x = clientX - rect.left - rect.width / 2;
		const y = clientY - rect.top - rect.height / 2;
		const halfView = Math.tan(MathUtils.degToRad(this.#camera.fov) / 2);
		let best: { index: number | null; size: number } | undefined;
		for (const index of [null, ...this.#bodies.flatMap((body, i) => (body.group.visible || this.#signalSprites[i].visible ? [i] : []))]) {
			const position = this.#positionOf(index);
			const projected = this.#projected.copy(position).project(this.#camera);
			if (projected.z > 1) continue;
			const size = Math.max(PICK_RADIUS, (this.#radiusOf(index) / (position.distanceTo(this.#camera.position) * halfView)) * (rect.height / 2));
			const hit = Math.hypot(x - (projected.x * rect.width) / 2, y + (projected.y * rect.height) / 2) <= size;
			if (hit && (!best || size < best.size)) best = { index, size };
		}
		return best?.index;
	}

	#placeBodies() {
		for (const [index, body] of this.#bodies.entries()) {
			const parent = this.#generated[index].parent;
			body.place(parent === null ? ORIGIN : this.#bodies[parent].group.position, this.#simTime);
		}
		/** The reflection of the ship's paint reads the Earth's place, here the colony world. */
		centerOf('earth').value.copy(this.#bodies[this.#colony].group.position);
	}

	/** The station circles the colony world. The base shows within `BASE_RANGE` radii, farther out a dot of constant size on the screen marks where it stands. */
	#placeOutposts() {
		/** Nothing of the colony shows from its own sky: the camera stands on its world, inside the station's orbit. */
		const colony = this.#fractions !== null && !this.#looking;
		this.#station.group.visible = colony;
		const center = this.#bodies[this.#colony].group.position;
		const radius = this.#looks[this.#colony].radius;
		const distance = center.distanceTo(this.#camera.position);
		const near = colony && distance < BASE_RANGE * radius;
		this.#base.group.visible = near;
		this.#dot.visible = colony && !near;
		if (!colony) return;
		const angle = (this.#simTime / STATION_SECONDS) * TURN;
		const reach = Math.max(STATION_RADII * radius, radius + STATION_CLEARANCE);
		this.#station.group.position.set(Math.cos(angle) * reach, Math.sin(angle) * reach * 0.3, Math.sin(angle) * reach * 0.95).add(center);
		this.#station.rotor.rotation.x = angle * 8;
		if (near) return;
		/** Lifted off the surface so the world's own depth doesn't hide it. */
		const { position } = this.#dot;
		this.#base.group.getWorldPosition(position).sub(center).setLength(radius * 1.02).add(center);
		this.#dot.scale.setScalar((2 * Math.tan(MathUtils.degToRad(this.#camera.fov) / 2) * position.distanceTo(this.#camera.position) * BASE_DOT) / this.#size.height);
	}

	/**
	 * Signal buttons follow their sprites, and take no input while their body is off screen. A label never covers another one: in index
	 * order, which keeps the stack stable as the view turns, it moves down below the labels already placed. A moon's label hangs on the side
	 * of the moon away from its planet and stays out of the planet's disc.
	 */
	#placeLabels() {
		const { height: canvasHeight, width: canvasWidth } = this.#size;
		const { height, spacing, width } = LABEL_BOX;
		const halfView = Math.tan(MathUtils.degToRad(this.#camera.fov) / 2);
		const placed = this.#labelBoxes;
		let count = 0;
		for (const [index, label] of this.labels) {
			const position = this.#bodies[index].group.position;
			const projected = this.#projected.copy(position).project(this.#camera);
			const shown = this.#signals.includes(index) && projected.z <= 1 && Math.abs(projected.x) < 0.95 && Math.abs(projected.y) < 0.95;
			/** Hidden labels also leave the tab order and the accessibility tree. */
			label.style.visibility = shown ? 'visible' : 'hidden';
			label.style.pointerEvents = shown ? 'auto' : 'none';
			if (!shown) continue;
			const x = ((projected.x + 1) / 2) * canvasWidth;
			const y = ((1 - projected.y) / 2) * canvasHeight;
			let top = y + LABEL_GAP;
			const parent = this.#generated[index].parent;
			if (parent !== null && this.#bodies[parent].group.visible) {
				const parentPosition = this.#bodies[parent].group.position;
				const spot = this.#parentSpot.copy(parentPosition).project(this.#camera);
				const parentX = ((spot.x + 1) / 2) * canvasWidth;
				const parentY = ((1 - spot.y) / 2) * canvasHeight;
				const radius = (this.#looks[parent].radius / (parentPosition.distanceTo(this.#camera.position) * halfView)) * (canvasHeight / 2);
				const above = y < parentY;
				if (above) top = y - LABEL_GAP - height;
				const nearestX = MathUtils.clamp(parentX, x - width / 2, x + width / 2);
				const nearestY = MathUtils.clamp(parentY, top, top + height);
				if (Math.hypot(parentX - nearestX, parentY - nearestY) < radius + spacing) top = above ? parentY - radius - spacing - height : parentY + radius + spacing;
			}
			for (let moved = true; moved; ) {
				moved = false;
				for (let i = 0; i < count; i++) {
					if (Math.abs(x - placed[i].x) >= width || Math.abs(top - placed[i].top) >= height) continue;
					top = placed[i].top + height + spacing;
					moved = true;
				}
			}
			const box = (placed[count++] ??= { top, x });
			box.top = top;
			box.x = x;
			label.style.transform = `translate(calc(${x}px - 50%), ${top}px)`;
		}
	}

	/** Parks the ship by its body on the side facing the star, or slides it along the trip with the dashed line behind it. */
	#placeShip() {
		const { back, basis, from, nose, to, up } = this.#shipFrame;
		const { position, quaternion } = this.#ship.group;
		const trip = this.#trip;
		if (trip) {
			const t = MathUtils.clamp((Date.now() - trip.departedAt) / Math.max(1, trip.arrivesAt - trip.departedAt), 0, 1);
			this.#parkedAt(trip.from, from);
			this.#parkedAt(trip.to, to);
			nose.copy(to).sub(from).normalize();
			position.lerpVectors(from, to, t);
			const distance = from.distanceTo(to);
			const route = this.#tripLine.geometry;
			route.getAttribute('position').setXYZ(0, from.x, from.y, from.z).setXYZ(1, to.x, to.y, to.z).needsUpdate = true;
			route.getAttribute('lineDistance').setX(1, distance).needsUpdate = true;
			this.#dash.value = distance / 60;
		} else {
			this.#parkedAt(this.#shipBody, position);
			nose.crossVectors(UP, position).normalize();
		}
		/** The ship waits by the colony world, which the sky looks out from: it would hang in front of the camera. */
		const looking = this.#looking;
		this.#ship.group.visible = !looking;
		this.#tripLine.visible = trip !== null && !looking;
		back.crossVectors(nose, UP).normalize();
		quaternion.setFromRotationMatrix(basis.makeBasis(nose, up.crossVectors(back, nose), back));
	}

	/** Where the ship waits by a body: toward the star, two radii out and a little above. */
	#parkedAt(index: number, out: Vector3) {
		const position = this.#bodies[index].group.position;
		const reach = Math.max(this.#looks[index].radius * 2, SHIP_LENGTH * 1.5);
		return out.copy(position).addScaledVector(this.#shipFrame.toStar.copy(position).negate().normalize(), reach).addScaledVector(UP, reach * 0.35);
	}

	/** Where the star is and where the bodies are, the star being the origin. */
	#positionOf(index: number | null) {
		return index === null ? ORIGIN : this.#bodies[index].group.position;
	}

	#radiusOf(index: number | null) {
		return index === null ? this.#sun.radius : this.#looks[index].radius;
	}

	/** Where the zoom out of the ship ends: around the body it is at, the whole system during a trip. */
	#shipWidest() {
		return this.#trip ? this.#reach : this.#widest(this.#shipBody);
	}

	/** Intro: from a wide shot of the star to the ship, or to the body it is at. */
	#playIntro(shipFocus: boolean) {
		this.#camera.position.copy(this.#overviewPosition());
		this.#camera.lookAt(ORIGIN);
		this.mode = 'intro';
		if (shipFocus) return this.#flyToShip(INTRO_SECONDS);
		const index = this.#shipBody;
		this.#flyTo(
			() => this.#viewpoint(index),
			() => this.#bodies[index].group.position,
			INTRO_SECONDS,
			() => this.#enterOverview(index),
		);
	}

	/** Adds a zoom out past the widest view to the pull toward `onZoomOut`, anything else (a zoom in, a zoom within range) starts it over. */
	#pullOut(amount: number, time: number) {
		if (this.#paused || this.mode !== 'overview' || this.#flight) return;
		if (amount <= 0 || time - this.#pull.at > ZOOM_OUT_RESET_MS) this.#pull.amount = 0;
		this.#pull.at = time;
		this.#pull.amount += Math.max(0, amount);
		if (this.#pull.amount < ZOOM_OUT_PULL) return;
		this.#pull.amount = 0;
		/** Each pull leaves for the next wider view: a body's or the ship's for the whole system, the system's for the star map. */
		if (this.focused === null && !this.#shipView) this.#onZoomOut();
		else this.overview();
	}

	#render() {
		/** The sky and the markers follow after the camera moved: a frame behind, they slide against the bodies on every zoom step. */
		const looking = this.#looking;
		this.#sky.follow(this.#camera, this.#size.height, looking);
		this.#markers.update(this.#camera, this.#size.height, looking);
		this.#camera.updateMatrixWorld();
		const resized = this.#sun.fit(this.#camera, this.#size.height, this.#pipeline.outputNode === this.#withBloom);
		this.#bloom.updateBeforeType = ++this.#renders % BLOOM_EVERY && !resized ? NodeUpdateType.NONE : NodeUpdateType.FRAME;
		this.#pipeline.render();
	}

	/** A signal sits on each body worth a visit, and on a surveyed body until its texture is baked. It keeps its size on the screen. */
	#placeSignals() {
		const viewHeight = 2 * Math.tan(MathUtils.degToRad(this.#camera.fov) / 2);
		const looking = this.#looking;
		for (const [index, sprite] of this.#signalSprites.entries()) {
			const body = this.#bodies[index];
			sprite.visible = !looking && !body.group.visible && (index === this.#colony || this.#signals.includes(index) || this.#surveyed.includes(index));
			if (!sprite.visible) continue;
			sprite.position.copy(body.group.position);
			sprite.scale.setScalar((viewHeight * sprite.position.distanceTo(this.#camera.position) * SIGNAL_SIZE) / this.#size.height);
		}
	}

	/** Whether a screen point is on the ship: within its bounding sphere as drawn, or within `SHIP_PICK_RADIUS` px of its center when it is tiny. */
	#shipAt(clientX: number, clientY: number) {
		const rect = this.#canvas.getBoundingClientRect();
		const { position } = this.#ship.group;
		const projected = this.#projected.copy(position).project(this.#camera);
		if (projected.z > 1) return false;
		const drawn = (this.#ship.radius / (position.distanceTo(this.#camera.position) * Math.tan(MathUtils.degToRad(this.#camera.fov) / 2))) * (rect.height / 2);
		const x = clientX - rect.left - rect.width / 2;
		const y = clientY - rect.top - rect.height / 2;
		return Math.hypot(x - (projected.x * rect.width) / 2, y + (projected.y * rect.height) / 2) <= Math.max(SHIP_PICK_RADIUS, drawn);
	}

	/** Where the sky draws a chart star: the sky group follows the camera, so a star is `STAR_DISTANCE` from it along its direction. */
	#skyPoint(direction: Vector3, out: Vector3) {
		return out.copy(direction).multiplyScalar(STAR_DISTANCE).add(this.#camera.position);
	}

	/** Lines faded out are hidden too, so they cost no draw call. */
	#showOrbitLines(lines: boolean) {
		for (const body of this.#bodies) body.showOrbit(lines);
	}

	#start() {
		this.#lastTime = 0;
		void this.#renderer.setAnimationLoop(this.#frame);
	}

	#updateFlight(dt: number) {
		const flight = this.#flight!;
		flight.elapsed += dt;
		const t = easeInOut(Math.min(1, flight.elapsed / flight.duration));
		if (this.#warp) {
			this.#simTime = this.#warp.from + (this.#warp.to - this.#warp.from) * t;
			if (t >= 1) this.#warp = null;
		}
		this.#camera.position.lerpVectors(flight.fromPosition, flight.toPosition(), t);
		this.#camera.lookAt(this.#overview.look.lerpVectors(flight.fromLook, flight.toLook(), t));
		if (flight.elapsed < flight.duration) return;
		this.#flight = null;
		this.flying = false;
		flight.onEnd();
	}

	/**
	 * The camera stands on the colony world and looks along `#yaw` and `#pitch`. While the Sun is still to find the sky drifts as the world
	 * turns and the signal is placed on the Sun's direction, held inside the reticle it fills the ring and the view settles on the Sun.
	 */
	#updateSky(dt: number) {
		if (Math.abs(this.#fovGoal - this.#camera.fov) > 1e-3) {
			this.#camera.fov += (this.#fovGoal - this.#camera.fov) * (1 - Math.exp(-dt * ZOOM_EASE));
			this.#camera.updateProjectionMatrix();
		}
		const searching = this.mode === 'sky';
		if (searching) this.#yaw -= SKY_DRIFT * dt;
		const { position } = this.#bodies[this.#colony].group;
		this.#camera.position.copy(position);
		this.#camera.lookAt(direction(this.#yaw, this.#pitch, this.#aim).add(position));
		if (!searching) return;

		const signal = this.#signal;
		const { direction: sun, faint } = this.#sol;
		this.#skyPoint(sun, signal.position);
		signal.scale.setScalar((2 * Math.tan(MathUtils.degToRad(this.#camera.fov) / 2) * STAR_DISTANCE * SIGNAL_SIZE) / this.#size.height);
		const projected = this.#projected.copy(signal.position).project(this.#camera);
		const tooFaint = this.#eyepiece.update(dt, projected, this.#size.width, this.#size.height, this.#camera.fov, faint);
		if (tooFaint !== this.faint) this.faint = tooFaint;
		if (this.#eyepiece.progress < 1) return;
		this.#eyepiece.hide();
		signal.visible = false;
		/** Aimed at the Sun as drawn, so the view settles centered on its dot. */
		const toSun = this.#aim.copy(signal.position).sub(this.#camera.position).normalize();
		this.#pitch = MathUtils.clamp(Math.asin(toSun.y), -MAX_PITCH, MAX_PITCH);
		this.#yaw = Math.atan2(toSun.x, toSun.z);
		this.#fovGoal = SUN_FOV;
		this.mode = 'sun';
		this.#onSun();
	}

	#updateOverview(dt: number) {
		const focus = this.#shipView ? this.#ship.group.position : this.#positionOf(this.focused);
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
	}

	/** The widest view around a body, its planet and the orbits of that planet's moons, or around the star the whole system. Pulling out past it leaves for the next wider view. */
	#widest(index: number | null) {
		if (index === null) return this.#reach;
		const planet = this.#generated[index].parent ?? index;
		const moons = this.#generated.flatMap(body => (body.parent === planet ? [this.#looks[body.index].distance + this.#looks[body.index].radius] : []));
		return Math.min(this.#reach, Math.max(this.#looks[planet].radius * WIDEST_RADII, WIDEST_MOONS * Math.max(0, ...moons)));
	}

	#zoom(factor: number) {
		this.#fovGoal = MathUtils.clamp(this.#fovGoal * factor, FOV_RANGE[0], FOV_RANGE[1]);
	}

	/** Lit-side close-up of a body. */
	#viewpoint(index: number) {
		return this.#viewFrom(this.#bodies[index].group.position, this.#looks[index].radius);
	}

	/** Lit-side close-up of a sphere of radius `size`: from the star's side, a little to the side and above. */
	#viewFrom(position: Vector3, size: number) {
		const { along, fromStar, view } = this.#viewFrame;
		fromStar.copy(position).normalize();
		along.crossVectors(UP, fromStar).normalize();
		return view.copy(position).addScaledVector(fromStar, -5.6 * size).addScaledVector(along, 2.8 * size).addScaledVector(UP, 1.4 * size);
	}
}
