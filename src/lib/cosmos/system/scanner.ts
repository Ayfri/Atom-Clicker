import { color, length, mix, oneMinus, pow, smoothstep, uniform, uv } from 'three/tsl';
import {
	AdditiveBlending,
	Group,
	MathUtils,
	Mesh,
	MeshBasicNodeMaterial,
	type PerspectiveCamera,
	SphereGeometry,
	Sprite,
	SpriteNodeMaterial,
	Vector3,
} from 'three/webgpu';
import { beamAngle, firstCrossing, nextCrossing } from '#data/starship.js';
import { type GeneratedSystem, passOf } from '#data/systems.js';
import { TURN, wrap } from '#helpers/kepler.js';
import type { GalaxyScan } from '#lib/types/game.js';
import { fresnel } from '../shading.js';
import { type BeamStart, beamSpread, scanBeam } from './scanBeam.js';
import { type Extent, extentAt, ScanTracks } from './scanTracks.js';
import { parkingSpot, type RouteClock } from './shipRoute.js';
import type { SystemBodies } from './systemBodies.js';

const RIM = '#8ff5ff';
const SIGNAL = '#4a90e2';
const DARK = '#0a1626';
const FLICKER = MathUtils.degToRad(12);
const FADE_IN = 0.4;
const FADE_OUT = 1.2;
const PING_COUNT = 6;
const PING_SECONDS = 0.45;
const PING_SIZE = 48;
/** The beam reaches this much past the farthest body its pass hears. */
const REACH_MARGIN = 1.08;
/** The ship's beam leaves the dish this many ship radii wide, the world's starts this many world radii from its center. */
const SHIP_MOUTH = 0.06;
const WORLD_START = 1.3;

type Float = ReturnType<typeof uniform<'float'>>;

interface Beam {
	angle: Float;
	/** Where the beam starts, in shares of its radius. */
	from: Float;
	mesh: Mesh;
	spread: Float;
	start: number;
}

interface Ping {
	age: number;
	progress: Float;
	sprite: Sprite;
}

/**
 * The colony's scanner: a beam turns from the ship emitter (pass 1, while the ship is parked there) or the world, a detected body is a bearing, a located one a
 * silhouette. Idle once every body is surveyed.
 * @see GalaxyManager.signals
 */
export class Scanner {
	readonly group = new Group();
	/** Where the label of a detected body hangs: the place the body will be at when it is located. */
	readonly spots: Vector3[];

	detected: readonly number[] = [];
	/** Detections by the ship's pass since the scene opened, for the emitter's flare. */
	flares = 0;
	located: readonly number[] = [];

	#active = false;
	readonly #alpha: number[];
	readonly #clock: RouteClock;
	readonly #beams: Beam[];
	readonly #bodies: SystemBodies;
	readonly #direction = new Vector3();
	/** Where the ship's beam leaves the emitter's dish, null while the emitter is not shown. */
	#dish: Vector3 | null = null;
	readonly #due: number[];
	readonly #extent: Extent = { from: 0, to: 0 };
	readonly #fades: Float[];
	readonly #glows: Float[];
	#nextPing = 0;
	readonly #origins = [new Vector3(), new Vector3()];
	readonly #passes: number[];
	readonly #pings: Ping[];
	readonly #pixel = uniform(0);
	readonly #radii: number[];
	readonly #silhouettes: Mesh[];
	readonly #since: number[];
	/** Reduced motion: a thin marker moved once per game tick, no pings. */
	readonly #still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
	readonly #system: GeneratedSystem;
	readonly #tracks: ScanTracks;

	/** The scene's clock, which it rewrites every frame: `set` reads it to hang the labels of new detections. */
	constructor(system: GeneratedSystem, bodies: SystemBodies, scan: GalaxyScan, shipRadius: number, clock: RouteClock) {
		this.#clock = clock;
		this.#system = system;
		this.#bodies = bodies;
		const count = system.bodies.length;
		this.spots = system.bodies.map(() => new Vector3());
		this.#alpha = system.bodies.map(() => 0);
		this.#since = system.bodies.map(() => 0);
		this.#due = system.bodies.map(() => 0);
		this.#passes = system.bodies.map(body => passOf(body) - 1);
		const home = this.#apoapsis(system.colony);
		this.#radii = [0, 1].map(pass => {
			const farthest = Math.max(0, ...system.bodies.flatMap(({ index }) => (index !== system.colony && this.#passes[index] === pass ? [this.#apoapsis(index)] : [])));
			return Math.min(bodies.reach, (farthest + home) * REACH_MARGIN);
		});

		const world = bodies.looks[system.colony].radius;
		const starts: BeamStart[] = [
			{ from: 0, mouth: SHIP_MOUTH * shipRadius },
			{ from: WORLD_START * world, mouth: 0 },
		];
		this.#beams = this.#radii.map((radius, pass) => ({ ...scanBeam(radius, this.#still, starts[pass], this.#pixel), start: 0 }));
		this.#tracks = new ScanTracks(count);

		const sphere = new SphereGeometry(1, 48, 32);
		this.#fades = system.bodies.map(() => uniform(0));
		this.#glows = system.bodies.map(() => uniform(0));
		this.#silhouettes = system.bodies.map((_, index) => {
			const material = new MeshBasicNodeMaterial({ depthWrite: false, transparent: true });
			material.colorNode = mix(color(DARK), color(RIM), pow(fresnel, 2).mul(0.4).add(this.#glows[index].mul(0.6)));
			material.opacityNode = this.#fades[index];
			const mesh = new Mesh(sphere, material);
			mesh.scale.setScalar(bodies.looks[index].radius);
			mesh.visible = false;
			return mesh;
		});

		this.#pings = Array.from({ length: PING_COUNT }, (): Ping => {
			const progress = uniform(1);
			const ring = oneMinus(smoothstep(0, 0.05, length(uv().sub(0.5)).mul(2).sub(progress).abs())).mul(oneMinus(progress));
			const material = new SpriteNodeMaterial({ blending: AdditiveBlending, depthTest: false, depthWrite: false, transparent: true });
			material.colorNode = mix(color(SIGNAL), color(RIM), 0.4).mul(ring.mul(3));
			const sprite = new Sprite(material);
			sprite.renderOrder = 10;
			sprite.visible = false;
			return { age: PING_SECONDS, progress, sprite };
		});

		this.group.add(...this.#beams.map(({ mesh }) => mesh), this.#tracks.mesh, ...this.#silhouettes, ...this.#pings.map(({ sprite }) => sprite));
		this.set(scan, true);
	}

	set({ beams, detected, located, starts }: GalaxyScan, quiet = false) {
		this.#beams.forEach((beam, pass) => {
			const start = starts[pass];
			beam.start = start ?? 0;
			beam.mesh.visible = start !== null && beams.includes(start);
			if (this.#still && beam.mesh.visible) beam.angle.value = beamAngle(beam.start, Date.now());
		});
		for (const index of detected) {
			const start = starts[this.#passes[index]]!;
			this.#since[index] = firstCrossing(this.#system, index, start);
			this.#due[index] = nextCrossing(this.#system, index, start);
			this.#locate(index, this.#clock);
		}
		const [wasDetected, wasLocated] = [this.detected, this.located];
		this.detected = detected;
		this.located = located;
		this.#aim();
		if (!quiet && !this.#still) {
			for (const index of detected) {
				if (wasDetected.includes(index)) continue;
				this.#ping(this.spots[index]);
				if (this.#passes[index] === 0) this.flares++;
			}
			for (const index of located) if (!wasLocated.includes(index)) this.#ping(this.#bodies.positionOf(index));
		}
		this.#active = true;
	}

	/** Azimuth of a pass's beam. */
	azimuth(pass: number) {
		return this.#beams[pass].angle.value;
	}

	/** Whether a pass's beam is turning. */
	turning(pass: number) {
		return this.#beams[pass].mesh.visible;
	}

	anchorOf(index: number) {
		return this.located.includes(index) ? this.#bodies.positionOf(index) : this.spots[index];
	}

	/** `dish` is where the ship's beam leaves the emitter, null while the emitter is not shown. */
	update(clock: RouteClock, camera: PerspectiveCamera, height: number, looking: boolean, dish: Vector3 | null) {
		this.group.visible = !looking;
		if (!this.#active || looking) return;
		const { dt, now } = clock;
		this.#dish = dish;
		this.#aim();
		const viewHeight = 2 * Math.tan(MathUtils.degToRad(camera.fov) / 2);
		this.#pixel.value = viewHeight / height;
		let busy = false;
		for (const [pass, beam] of this.#beams.entries()) {
			if (!beam.mesh.visible) continue;
			busy = true;
			if (!this.#still) beam.angle.value = beamAngle(beam.start, now);
			beam.spread.value = beamSpread(beam.mesh.position, beam.angle.value, this.#radii[pass], camera.position, this.#pixel.value);
		}
		this.#tracks.begin(camera, height);
		for (const index of this.detected) {
			busy = true;
			this.#track(index, clock);
		}
		this.#tracks.end();
		for (const [index, mesh] of this.#silhouettes.entries()) {
			const target = this.located.includes(index) ? 1 : 0;
			const alpha = target > this.#alpha[index] ? Math.min(target, this.#alpha[index] + dt / FADE_IN) : Math.max(target, this.#alpha[index] - dt / FADE_OUT);
			this.#alpha[index] = this.#fades[index].value = alpha;
			mesh.visible = alpha > 0;
			if (alpha === 0) continue;
			busy = true;
			mesh.position.copy(this.#bodies.positionOf(index));
			this.#glows[index].value = this.#flicker(index, now);
		}
		for (const ping of this.#pings) {
			if (ping.age >= PING_SECONDS) continue;
			busy = true;
			ping.age += dt;
			ping.progress.value = Math.min(1, ping.age / PING_SECONDS);
			ping.sprite.visible = ping.age < PING_SECONDS;
			ping.sprite.scale.setScalar((viewHeight * ping.sprite.position.distanceTo(camera.position) * PING_SIZE) / height);
		}
		this.#active = busy;
	}

	/**
	 * Both passes follow the colony world as it orbits. Pass 1 leaves the dish of the parked ship and the world once the ship is gone: from the
	 * ship's new place the beam would no longer cross the bodies when they are detected.
	 */
	#aim() {
		const { colony } = this.#bodies;
		const world = this.#bodies.positionOf(colony);
		if (this.#dish) parkingSpot(world, this.#bodies.radiusOf(colony), this.#origins[0]);
		else this.#origins[0].copy(world);
		this.#origins[1].copy(world);
		this.#beams[0].mesh.position.copy(this.#dish ?? this.#origins[0]);
		this.#beams[0].from.value = this.#dish ? 0 : (WORLD_START * this.#bodies.looks[colony].radius) / this.#radii[0];
		this.#beams[1].mesh.position.copy(world);
	}

	/** Farthest the body gets from its star in the scene, a moon's orbit around its giant's included. */
	#apoapsis(index: number): number {
		const { distance, eccentricity = 0 } = this.#bodies.looks[index];
		const parent = this.#system.bodies[index].parent;
		return distance * (1 + eccentricity) + (parent === null ? 0 : this.#apoapsis(parent));
	}

	/** Brightness of a located body for the moment after its pass's beam has crossed it, 0 to 1. */
	#flicker(index: number, now: number) {
		const beam = this.#beams[this.#passes[index]];
		if (this.#still || !beam.mesh.visible) return 0;
		const [origin, body] = [this.#origins[this.#passes[index]], this.#bodies.positionOf(index)];
		const behind = wrap(beamAngle(beam.start, now) - Math.atan2(origin.z - body.z, body.x - origin.x), TURN);
		return behind < FLICKER ? 1 - behind / FLICKER : 0;
	}

	/** Where a detected body will be when it is located: a fixed point while the scene clock keeps its pace. */
	#locate(index: number, { now, rate, scene }: RouteClock) {
		return this.#bodies.positionAt(index, scene + ((this.#due[index] - now) / 1000) * rate, this.spots[index]);
	}

	#ping(at: Vector3) {
		const ping = this.#pings[this.#nextPing++ % PING_COUNT];
		ping.age = 0;
		ping.sprite.position.copy(at);
		ping.sprite.visible = true;
	}

	/** Draws the line toward the located spot, the label hangs fixed on that spot so it never slides. */
	#track(index: number, clock: RouteClock) {
		const pass = this.#passes[index];
		const origin = this.#origins[pass];
		const [elapsed, left] = [clock.now - this.#since[index], this.#due[index] - clock.now];
		const aim = this.#direction.copy(this.#locate(index, clock)).sub(origin);
		const extent = extentAt(this.#extent, elapsed / (elapsed + left), this.#radii[pass], aim.length());
		this.#tracks.add(origin, aim.normalize(), extent);
	}
}
