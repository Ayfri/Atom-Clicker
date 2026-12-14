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
import { bearingAt } from '#data/systemLayout.js';
import { type GeneratedSystem, passOf } from '#data/systems.js';
import { TURN, wrap } from '#helpers/kepler.js';
import type { GalaxyScan } from '#lib/types/game.js';
import { fresnel } from '../shading.js';
import { scanBeam } from './scanBeam.js';
import { type Extent, extentAt, NEAREST, ScanTracks } from './scanTracks.js';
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
/** The beam's thickness across its middle on the screen, at least this many scene units and at most this share of its length. */
const BEAM_PIXELS = 7;
const MIN_THICKNESS = 0.08;
const THICKEST = 0.03;

type Float = ReturnType<typeof uniform<'float'>>;

interface Beam {
	angle: Float;
	mesh: Mesh;
	start: number;
	thickness: Float;
}

interface Ping {
	age: number;
	progress: Float;
	sprite: Sprite;
}

/**
 * The colony's scanner in a star system: from the ship's parking spot (pass 1) or the colony world (pass 2) a grid-lined sheet turns around
 * the vertical axis, a detected body shows as a bearing whose ends close in on it, a located body as a dark silhouette. Idle once
 * every body is surveyed.
 * @see GalaxyManager.signals
 */
export class Scanner {
	readonly group = new Group();
	/** Where the label of a detected body hangs, on its bearing: its place stays unknown until it is located. */
	readonly spots: Vector3[];

	detected: readonly number[] = [];
	/** Detections by the ship's pass since the scene opened, for the emitter's flare. */
	flares = 0;
	located: readonly number[] = [];

	#active = false;
	readonly #alpha: number[];
	readonly #bearings: number[];
	readonly #beams: Beam[];
	readonly #bodies: SystemBodies;
	readonly #direction = new Vector3();
	readonly #due: number[];
	readonly #extent: Extent = { from: 0, to: 0 };
	readonly #fades: Float[];
	readonly #glows: Float[];
	readonly #home = new Vector3();
	#nextPing = 0;
	readonly #origins = [new Vector3(), new Vector3()];
	readonly #passes: number[];
	readonly #pings: Ping[];
	readonly #radii: number[];
	readonly #silhouettes: Mesh[];
	readonly #since: number[];
	/** Reduced motion: a thin marker moved once per game tick, no pings. */
	readonly #still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
	readonly #system: GeneratedSystem;
	readonly #there = new Vector3();
	readonly #tracks: ScanTracks;

	constructor(system: GeneratedSystem, bodies: SystemBodies, scan: GalaxyScan) {
		this.#system = system;
		this.#bodies = bodies;
		const count = system.bodies.length;
		this.spots = system.bodies.map(() => new Vector3());
		this.#alpha = system.bodies.map(() => 0);
		this.#bearings = system.bodies.map(() => 0);
		this.#since = system.bodies.map(() => 0);
		this.#due = system.bodies.map(() => 0);
		this.#passes = system.bodies.map(body => passOf(body) - 1);
		const home = this.#apoapsis(system.colony);
		this.#radii = [0, 1].map(pass => {
			const farthest = Math.max(0, ...system.bodies.flatMap(({ index }) => (index !== system.colony && this.#passes[index] === pass ? [this.#apoapsis(index)] : [])));
			return Math.min(bodies.reach, (farthest + home) * REACH_MARGIN);
		});

		this.#beams = this.#radii.map(radius => ({ ...scanBeam(radius, this.#still), start: 0 }));
		this.#tracks = new ScanTracks(count);

		const sphere = new SphereGeometry(1, 20, 14);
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
			this.#bearings[index] = bearingAt(this.#system, index, start);
			this.#since[index] = firstCrossing(this.#system, index, start);
			this.#due[index] = nextCrossing(this.#system, index, start);
		}
		const [wasDetected, wasLocated] = [this.detected, this.located];
		this.detected = detected;
		this.located = located;
		this.#aim();
		for (const index of detected) this.#hang(index, ((1 + NEAREST) / 2) * this.#radii[this.#passes[index]]);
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

	update(clock: RouteClock, camera: PerspectiveCamera, height: number, looking: boolean) {
		this.group.visible = !looking;
		if (!this.#active || looking) return;
		const { dt, now } = clock;
		this.#aim();
		let busy = false;
		for (const [pass, beam] of this.#beams.entries()) {
			if (!beam.mesh.visible) continue;
			busy = true;
			if (!this.#still) beam.angle.value = beamAngle(beam.start, now);
			this.#thicken(beam, pass, camera, height);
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
		const viewHeight = 2 * Math.tan(MathUtils.degToRad(camera.fov) / 2);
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

	/** Pass 1 turns around the ship's parking spot by the colony world, pass 2 around the world, and both follow it as it orbits. */
	#aim() {
		const { colony } = this.#bodies;
		const world = this.#bodies.positionOf(colony);
		parkingSpot(world, this.#bodies.radiusOf(colony), this.#origins[0]);
		this.#origins[1].copy(world);
		this.#origins.forEach((origin, pass) => this.#beams[pass].mesh.position.copy(origin));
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

	/** Hangs the label of a detected body on its bearing, `distance` from the scan origin. */
	#hang(index: number, distance: number) {
		const bearing = this.#bearings[index];
		this.spots[index]
			.set(Math.cos(bearing), 0, -Math.sin(bearing))
			.multiplyScalar(distance)
			.add(this.#origins[this.#passes[index]]);
	}

	#ping(at: Vector3) {
		const ping = this.#pings[this.#nextPing++ % PING_COUNT];
		ping.age = 0;
		ping.sprite.position.copy(at);
		ping.sprite.visible = true;
	}

	/** Draws a detected body's bearing, which keeps its direction while its ends close in on where the body will be when it is located. */
	#track(index: number, { now, rate, scene }: RouteClock) {
		const pass = this.#passes[index];
		const [elapsed, left] = [now - this.#since[index], this.#due[index] - now];
		const at = scene + (left / 1000) * rate;
		const [home, there] = [this.#bodies.positionAt(this.#bodies.colony, at, this.#home), this.#bodies.positionAt(index, at, this.#there)];
		const radius = this.#radii[pass];
		const target = MathUtils.clamp(Math.hypot(there.x - home.x, there.z - home.z), NEAREST * radius, radius);
		const extent = extentAt(this.#extent, elapsed / (elapsed + left), radius, target);
		this.#direction.set(Math.cos(this.#bearings[index]), 0, -Math.sin(this.#bearings[index]));
		this.#tracks.add(this.#origins[pass], this.#direction, extent);
		this.#hang(index, (extent.from + extent.to) / 2);
	}

	/** A beam keeps about `BEAM_PIXELS` on the screen across its middle, from close to the ship or from the whole system. */
	#thicken(beam: Beam, pass: number, camera: PerspectiveCamera, height: number) {
		const radius = this.#radii[pass];
		const angle = beam.angle.value;
		const middle = this.#direction.set(Math.cos(angle), 0, -Math.sin(angle)).multiplyScalar(radius / 2).add(this.#origins[pass]);
		const scale = (2 * Math.tan(MathUtils.degToRad(camera.fov) / 2)) / height;
		beam.thickness.value = MathUtils.clamp(camera.position.distanceTo(middle) * scale * BEAM_PIXELS, MIN_THICKNESS, THICKEST * radius);
	}
}
