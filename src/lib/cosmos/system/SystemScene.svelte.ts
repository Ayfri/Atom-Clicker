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
import { type GeneratedBody, generateSystem } from '#data/systems.js';
import { WORKSHOP } from '#helpers/cosmosFx.js';
import { perfTracker } from '#helpers/perf/perfTracker.js';
import type { GalaxyTrip } from '#lib/types/game.js';
import { Body, type BodyLook, type BodyObject } from '../bodies.js';
import { type ChartSpot, ChartStar, chartStarField, nearestChartStar } from '../chartStar.js';
import type { CosmosQuality } from '../CosmosScene.svelte.js';
import { loadSurface } from '../maps.js';
import { DAY_MS, J2000, orbitFade } from '../orbits.js';
import { centerOf, detail, exposure, glare, realism, releaseCenter } from '../shading.js';
import { Sky } from '../sky.js';
import { EARTH_ORBIT, ORIGIN, SKY_DISTANCE, STAR_DISTANCE, TURN, UP } from '../space.js';
import { glowSprite, PlanetMarkers, signalSprite } from '../sprites.js';
import { SHIP_LENGTH, Starship } from '../starship.js';
import { Sun } from '../sun.js';
import { lookOf, starLook } from './looks.js';
import { Base, siteOf, Station } from './outpost.js';
import { tintOf, worldParams } from './palettes.js';
import { WORLD_WIDTH, WorldBaker } from './worlds.js';

export type SystemMode = 'intro' | 'overview';

interface SystemOptions {
	onZoomOut: () => void;
	orbits: boolean;
	/** Build share of every colony piece, null while the star has no colony. */
	pieces: readonly number[] | null;
	quality?: CosmosQuality;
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
/** The station circles the colony world at this many of its radii. */
const STATION_RADII = 1.6;
const STATION_SECONDS = 90;
/** Widest view around a body, in its radii, or in the reach of its moons' orbits: past it the camera pulls out to the whole system. */
const WIDEST_RADII = 40;
const WIDEST_MOONS = 3;
const easeInOut = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/**
 * The view of a star system the ship is parked at: the star, the bodies the player surveyed drawn from textures baked on the GPU, a
 * signal on each body worth a visit, and the ship. It shares the shading, the sky and the body classes of the Solar System's scene, which
 * stays untouched.
 * @example const scene = await SystemScene.create(canvas, { onZoomOut, orbits: true, shipBody: 2, signals: [], star: 'tau_ceti', surveyed: [2], trip: null });
 */
export class SystemScene {
	backend = $state('');
	/** The star whose name is up, with its screen position in client px: hovered by a mouse or tapped on a touch screen. */
	chartLabel = $state<ChartSpot | null>(null);
	/** The body the camera orbits, null for the star. The ship's view keeps the body the ship is at. */
	focused = $state<number | null>(null);
	fps = $state(0);
	/** The pointer is over something a tap picks. */
	hovered = $state(false);
	mode = $state<SystemMode>('intro');
	orbits = $state(true);
	quality = $state<CosmosQuality>('high');
	/** Body index the player tapped, the HUD clears it to close its card. */
	selected = $state<number | null>(null);

	/** Signal labels of the HUD by body index: `#placeLabels` writes their transform after each render. */
	readonly labels = new Map<number, HTMLElement>();
	readonly star: string;

	/** The albedo reads of every body, a bake swaps their texture. */
	readonly #albedo = new Map<number, TextureNode>();
	readonly #baker: WorldBaker;
	/** The surface base of the colony, a child of the colony world's mesh. */
	readonly #base = new Base();
	/** Marks the base from beyond `BASE_RANGE`. */
	readonly #dot = glowSprite('#8ff5ff', 2, 1.6);
	readonly #site: Vector3;
	/** Bodies whose texture is baked. */
	readonly #baked = new Set<number>();
	readonly #blank = new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
	readonly #bloom: ReturnType<typeof bloom>;
	readonly #bodies: Body<BodyObject>[] = [];
	readonly #camera = new PerspectiveCamera(50, 1, 0.05, 8000);
	readonly #canvas: HTMLCanvasElement;
	/** The Sun and the chart targets as seen from this star, their directions fixed for the whole visit. */
	readonly #chartStars: readonly ChartStar[];
	/** Index of the colony world, where the ship waits before the first trip. */
	readonly #colony: number;
	readonly #controls: OrbitControls;
	/** Length of a dash and of a gap of the trip line, a sixtieth of it. */
	readonly #dash = uniform(1);
	readonly #generated: readonly GeneratedBody[];
	readonly #looks: BodyLook[];
	readonly #maps: Texture[];
	readonly #markers: PlanetMarkers;
	readonly #onZoomOut: () => void;
	/** The follow step, the zoom offset and the look point of a flight, `#updateOverview` and `#updateFlight` only. */
	readonly #overview = { delta: new Vector3(), look: new Vector3(), offset: new Vector3() };
	readonly #pipeline: RenderPipeline;
	readonly #projected = new Vector3();
	/** Zoom out asked past the widest view so far and the time of its last step, see `ZOOM_OUT_PULL`. */
	readonly #pull = { amount: 0, at: 0 };
	readonly #renderer: WebGPURenderer;
	readonly #resize: ResizeObserver;
	readonly #scene = new Scene();
	readonly #ship = new Starship();
	/** Scratch of `#placeShip`. */
	readonly #shipFrame = { back: new Vector3(), basis: new Matrix4(), from: new Vector3(), nose: new Vector3(), to: new Vector3(), toStar: new Vector3(), up: new Vector3() };
	readonly #signalSprites: Sprite[];
	readonly #sky: Sky;
	readonly #station = new Station();
	readonly #sun: Sun;
	readonly #targets = new Map<number, RenderTarget>();
	readonly #touches = new Map<number, { x: number; y: number }>();
	readonly #tripLine: Line<BufferGeometry, LineDashedNodeMaterial>;
	readonly #withBloom: Node;
	readonly #withoutBloom: Node;

	/** Where the pointer or finger is that raised `chartLabel`, how far the star may drift from it and the seconds left. Only read while the label is up. */
	#chartHold = { radius: 0, seconds: 0, x: 0, y: 0 };
	/** Whether the first bake of every archetype has compiled its shader, the queue waits for it. */
	#compiled = false;
	/** Wheel zoom eases toward this goal every frame instead of jumping a whole step per notch. */
	#distanceGoal: number | null = null;
	#flight: Flight | null = null;
	#fpsFrames = 0;
	#fpsTime = 0;
	/** Build share of every colony piece, null while there is no colony: the station and the base only exist with one. */
	#fractions: readonly number[] | null;
	#lastFocus = new Vector3();
	#lastInput = 0;
	#lastRender = 0;
	#lastTime = 0;
	#paused = false;
	/** A dev viewer draws over the scene: apart from `#paused`, which the Cosmos view owns and resets on its own. */
	#covered = false;
	/** Where a pointer went down, a release close to it is a tap. */
	#press: { x: number; y: number } | null = null;
	#qualityProbe = { frames: 0, time: 0 };
	/** Bodies to bake, the next one first. */
	#queue: number[] = [];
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
	#surveyed: readonly number[];
	#trip: GalaxyTrip | null;
	/** Surveyed bodies waiting for their bake, and whether they grow in once it lands. */
	#wanted = new Map<number, boolean>();

	private constructor(
		canvas: HTMLCanvasElement,
		renderer: WebGPURenderer,
		{ onZoomOut, orbits, pieces, quality, shipBody, shipFocus, signals, star, surveyed, trip }: SystemOptions,
		sunMasks: Texture | null,
		milkyWay: Texture | null,
	) {
		this.#canvas = canvas;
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
		/** Shaders already built keep their uniform: the sunlight of the Solar System's scene must not leak in, nor its lighting switch. */
		realism.value = 0;
		exposure.value = EARTH_ORBIT ** 2;
		glare.value = 0;

		const nearby = STARS_BY_ID[star];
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
		this.#scene.add(this.#sun.group, this.#sky.group, this.#markers.sprite, this.#ship.group, this.#station.group, this.#dot, this.#tripLine, ...this.#signalSprites);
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
		this.#resize.observe(canvas);
		this.#fit();

		canvas.addEventListener('pointerdown', this.#onPointerDown);
		canvas.addEventListener('wheel', this.#onWheel, { capture: true, passive: false });
		window.addEventListener('pointermove', this.#onPointerMove);
		window.addEventListener('pointerup', this.#onPointerUp);
		window.addEventListener('pointercancel', this.#onPointerUp);
		document.addEventListener('visibilitychange', this.#onVisibility);

		/** The colony world is known from Earth, so it is drawn from the start, surveyed or not. Then the surveyed bodies, then the signals so a survey finds its texture ready. */
		const drawn = [...new Set([system.colony, ...surveyed])];
		for (const index of drawn) this.#wanted.set(index, false);
		this.#queue = [...new Set([...drawn, ...signals])];
		this.#playIntro(shipFocus);
		this.#applyGlare();
		if (quality) this.setQuality(quality);
	}

	/**
	 * The first bake of every archetype starts at once and is not awaited: it runs while the arrival run still covers the scene, and the
	 * bake queue waits for it. A cold compile takes about four seconds per system on a desktop.
	 */
	static async create(canvas: HTMLCanvasElement, options: SystemOptions) {
		/** Reversed float depth, like the Solar System's scene, which needs it out to Pluto's orbit. */
		const renderer = new WebGPURenderer({ antialias: true, canvas, forceWebGL: options.webgl, reversedDepthBuffer: true });
		/** Neutral keeps the flat cartoon colors as picked. */
		renderer.toneMapping = NeutralToneMapping;
		renderer.setClearColor(0x000000, 1);
		renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
		const [sunMasks, milkyWay] = await Promise.all([loadSurface('sun').catch(() => null), loadSurface('sky').catch(() => null), renderer.init()]);
		const scene = new SystemScene(canvas, renderer, options, sunMasks, milkyWay);
		const archetypes = new Set(generateSystem(STARS_BY_ID[options.star]).bodies.map(body => body.archetype));
		/** A bake closed mid-way leaves the GPU call without its target, which is no error to report. */
		scene.#baker.compile(archetypes).then(
			() => (scene.#compiled = true),
			() => {},
		);
		/** The build and the first render are two tasks with a frame in between, the delay queues the render behind the timers that came due. */
		await new Promise<void>(resolve => setTimeout(resolve, 1));
		scene.#compileHidden();
		scene.#start();
		return scene;
	}

	dispose() {
		this.#stop();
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
		if (!this.#bodies[index]) return;
		this.#flyTo(
			() => this.#viewpoint(index),
			() => this.#bodies[index].group.position,
			FLY_SECONDS,
			() => this.#enterOverview(index),
		);
	}

	/** Stops the render loop while a dev viewer covers the scene, independent of `setPaused`. */
	hold(on: boolean) {
		this.#covered = on;
		this.#onVisibility();
	}

	/** Screen position in canvas px of the star (`sun`) and of every surveyed body, the ones that are inside the view. */
	onScreen(): { id: string; x: number; y: number }[] {
		const { clientHeight, clientWidth } = this.#canvas;
		const drawn = [{ id: 'sun', position: ORIGIN }, ...this.#bodies.filter(body => body.group.visible).map(body => ({ id: body.object.id, position: body.group.position }))];
		return drawn.flatMap(({ id, position }) => {
			const projected = this.#projected.copy(position).project(this.#camera);
			if (projected.z > 1 || Math.abs(projected.x) > 0.95 || Math.abs(projected.y) > 0.95) return [];
			return [{ id, x: ((projected.x + 1) / 2) * clientWidth, y: ((1 - projected.y) / 2) * clientHeight }];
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
		if (orbits) this.#showOrbitLines(true);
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

	/** Moves the ship to a body, or along a trip between two. A camera that follows it takes the zoom range of where the ship is. */
	setShip(body: number, trip: GalaxyTrip | null) {
		this.#shipBody = body;
		this.#trip = trip;
		this.#placeShip();
		if (!this.#shipView) return;
		this.focused = body;
		this.#controls.maxDistance = this.#shipWidest();
	}

	/** Bloom and the corona, off in low quality. */
	#applyGlare() {
		const high = this.quality === 'high';
		this.#sun.corona = high;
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
	#chartSpot({ direction, star }: ChartStar, rect: DOMRect): ChartSpot | null {
		const projected = this.#projected.copy(direction).multiplyScalar(STAR_DISTANCE).add(this.#camera.position).project(this.#camera);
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
		this.#renderer.setSize(clientWidth, clientHeight, false);
		this.#camera.aspect = clientWidth / clientHeight;
		if (innerWidth < FOCUS_SHIFT.breakpoint) this.#camera.setViewOffset(clientWidth, clientHeight, 0, clientHeight * (0.5 - FOCUS_SHIFT.height), clientWidth, clientHeight);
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

	#flyTo(to: () => Vector3, look: () => Vector3, duration: number, onEnd: () => void) {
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
		const spot = this.mode === 'overview' && !this.#flight && hold.seconds > 0 ? this.#chartSpot(star, this.#canvas.getBoundingClientRect()) : null;
		this.#setChartLabel(spot && Math.hypot(spot.x - hold.x, spot.y - hold.y) <= hold.radius ? spot : null);
	}

	#frame = (now: number) => {
		/** A few ms of slack so a 60 Hz display renders every other frame instead of drifting between one and two. */
		const idle = this.mode === 'overview' && !this.#flight && now - this.#lastInput > INPUT_SETTLE;
		/** Skipped before any scene work, and `#lastTime` stays put so the next frame's dt covers the skipped time. */
		if (idle && now - this.#lastRender < IDLE_FRAME - 4) return;
		const start = performance.now();
		const dt = this.#lastTime ? Math.min((now - this.#lastTime) / 1000, 0.1) : 0;
		this.#lastTime = now;
		this.#simTime += dt;
		this.#placeBodies();
		this.#placeShip();
		this.#sky.update(dt);

		const fadeGoal = this.orbits ? 1 : 0;
		if (orbitFade.value !== fadeGoal) {
			orbitFade.value = MathUtils.clamp(orbitFade.value + Math.sign(fadeGoal - orbitFade.value) * (dt / ORBIT_FADE), 0, 1);
			if (orbitFade.value === 0) this.#showOrbitLines(false);
		}
		if (this.#flight) this.#updateFlight(dt);
		else this.#updateOverview(dt);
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
		const hidden: Object3D[] = [...this.#bodies.flatMap(body => (body.orbit ? [body.group, body.orbit] : [body.group])), ...this.#signalSprites, this.#station.group, this.#dot, this.#tripLine];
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
		if (event.pointerType === 'touch') this.#touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
	};

	#onPointerMove = (event: PointerEvent) => {
		if (event.buttons) this.#lastInput = event.timeStamp;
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
		if (document.hidden || this.#paused || this.#covered) this.#stop();
		else this.#start();
	};

	/** Registered on the capture phase so it stops OrbitControls' own wheel handler, which jumps a whole step per notch. */
	#onWheel = (event: WheelEvent) => {
		event.preventDefault();
		event.stopImmediatePropagation();
		this.#lastInput = event.timeStamp;
		if (this.mode !== 'overview' || this.#flight) return;
		const factor = Math.exp(event.deltaY * 0.0008);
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
		body.showOrbit(this.orbits);
	}

	/** Writes only a change, the label follows its star every frame and a pointer move repeats the same spot. */
	#setChartLabel(spot: ChartSpot | null) {
		const shown = this.chartLabel;
		if (spot ? shown?.id === spot.id && shown.x === spot.x && shown.y === spot.y : !shown) return;
		this.chartLabel = spot;
	}

	/** Puts up the name of the chart star within `radius` px of a point for `seconds`, or takes it down when there is none. Costs nothing between events. */
	#showChartLabel(clientX: number, clientY: number, radius: number, seconds: number) {
		const rect = this.#canvas.getBoundingClientRect();
		const spots = this.#chartStars.flatMap(star => this.#chartSpot(star, rect) ?? []);
		const spot = nearestChartStar(spots, clientX, clientY, radius);
		if (spot) Object.assign(this.#chartHold, { radius, seconds, x: clientX, y: clientY });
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

	/** Above the base, tilted toward the star so the base is lit, looking down on the world. */
	#overBase() {
		const center = this.#bodies[this.#colony].group.position;
		const out = this.#base.group.getWorldPosition(new Vector3()).sub(center).normalize();
		return out
			.addScaledVector(center.clone().negate().normalize(), 0.5)
			.normalize()
			.multiplyScalar(BASE_VIEW * this.#looks[this.#colony].radius)
			.add(center);
	}

	/** Wide view from above the ecliptic, looking at the star. */
	#overviewPosition() {
		return new Vector3(0, this.#reach * 0.3, this.#reach * 0.55);
	}

	/** A body or the star whose center is where a screen point is, the smallest one wins where they overlap. Undefined for none, null for the star. */
	#pick(clientX: number, clientY: number): number | null | undefined {
		const rect = this.#canvas.getBoundingClientRect();
		const x = clientX - rect.left - rect.width / 2;
		const y = clientY - rect.top - rect.height / 2;
		const halfView = Math.tan(MathUtils.degToRad(this.#camera.fov) / 2);
		let best: { index: number | null; size: number } | undefined;
		for (const index of [null, ...this.#bodies.flatMap((body, i) => (body.group.visible ? [i] : []))]) {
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
		const colony = this.#fractions !== null;
		this.#station.group.visible = colony;
		const center = this.#bodies[this.#colony].group.position;
		const radius = this.#looks[this.#colony].radius;
		const distance = center.distanceTo(this.#camera.position);
		const near = colony && distance < BASE_RANGE * radius;
		this.#base.group.visible = near;
		this.#dot.visible = colony && !near;
		if (!colony) return;
		const angle = (this.#simTime / STATION_SECONDS) * TURN;
		const reach = STATION_RADII * radius;
		this.#station.group.position.set(Math.cos(angle) * reach, Math.sin(angle) * reach * 0.3, Math.sin(angle) * reach * 0.95).add(center);
		this.#station.group.rotation.x = angle * 8;
		if (near) return;
		/** Lifted off the surface so the world's own depth doesn't hide it. */
		const { position } = this.#dot;
		this.#base.group.getWorldPosition(position).sub(center).setLength(radius * 1.02).add(center);
		this.#dot.scale.setScalar((2 * Math.tan(MathUtils.degToRad(this.#camera.fov) / 2) * position.distanceTo(this.#camera.position) * BASE_DOT) / this.#canvas.clientHeight);
	}

	/** Signal buttons follow their sprites, and take no input while their body is off screen. */
	#placeLabels() {
		const { clientHeight, clientWidth } = this.#canvas;
		for (const [index, label] of this.labels) {
			const projected = this.#projected.copy(this.#bodies[index].group.position).project(this.#camera);
			const shown = this.#signals.includes(index) && projected.z <= 1 && Math.abs(projected.x) < 0.95 && Math.abs(projected.y) < 0.95;
			label.style.opacity = shown ? '1' : '0';
			label.style.pointerEvents = shown ? 'auto' : 'none';
			if (shown) label.style.transform = `translate(calc(${((projected.x + 1) / 2) * clientWidth}px - 50%), ${((1 - projected.y) / 2) * clientHeight + LABEL_GAP}px)`;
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
		this.#tripLine.visible = trip !== null;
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
		/** After the camera moved, a frame behind they slid against the bodies on every zoom step. */
		this.#sky.follow(this.#camera, this.#canvas.clientHeight, false);
		this.#markers.update(this.#camera, this.#canvas.clientHeight, false);
		this.#camera.updateMatrixWorld();
		const resized = this.#sun.fit(this.#camera, this.#canvas.clientHeight, this.#pipeline.outputNode === this.#withBloom);
		this.#bloom.updateBeforeType = ++this.#renders % BLOOM_EVERY && !resized ? NodeUpdateType.NONE : NodeUpdateType.FRAME;
		this.#pipeline.render();
	}

	/** A signal sits on each body worth a visit, and on a surveyed body until its texture is baked. It keeps its size on the screen. */
	#placeSignals() {
		const viewHeight = 2 * Math.tan(MathUtils.degToRad(this.#camera.fov) / 2);
		for (const [index, sprite] of this.#signalSprites.entries()) {
			const body = this.#bodies[index];
			sprite.visible = !body.group.visible && (index === this.#colony || this.#signals.includes(index) || this.#surveyed.includes(index));
			if (!sprite.visible) continue;
			sprite.position.copy(body.group.position);
			sprite.scale.setScalar((viewHeight * sprite.position.distanceTo(this.#camera.position) * SIGNAL_SIZE) / this.#canvas.clientHeight);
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

	/** Lines faded out are hidden too, so they cost no draw call. */
	#showOrbitLines(lines: boolean) {
		for (const body of this.#bodies) body.showOrbit(lines);
	}

	#start() {
		this.#lastTime = 0;
		void this.#renderer.setAnimationLoop(this.#frame);
	}

	/**
	 * `setAnimationLoop(null)` only drops the callback: three's internal loop, started by any render, keeps requesting a frame every vsync
	 * (checked on r187), which a scene paused behind a modal must not cost. Its `stop()` isn't typed, `#start` restarts it.
	 */
	#stop() {
		void this.#renderer.setAnimationLoop(null);
		(this.#renderer as unknown as { _animation: { stop(): void } })._animation.stop();
	}

	#updateFlight(dt: number) {
		const flight = this.#flight!;
		flight.elapsed += dt;
		const t = easeInOut(Math.min(1, flight.elapsed / flight.duration));
		this.#camera.position.lerpVectors(flight.fromPosition, flight.toPosition(), t);
		this.#camera.lookAt(this.#overview.look.lerpVectors(flight.fromLook, flight.toLook(), t));
		if (flight.elapsed < flight.duration) return;
		this.#flight = null;
		flight.onEnd();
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

	/** Lit-side close-up of a body. */
	#viewpoint(index: number) {
		return this.#viewFrom(this.#bodies[index].group.position, this.#looks[index].radius);
	}

	/** Lit-side close-up of a sphere of radius `size`: from the star's side, a little to the side and above. */
	#viewFrom(position: Vector3, size: number) {
		const fromStar = position.clone().normalize();
		const along = new Vector3().crossVectors(UP, fromStar).normalize();
		return position.clone().addScaledVector(fromStar, -5.6 * size).addScaledVector(along, 2.8 * size).addScaledVector(UP, 1.4 * size);
	}
}
