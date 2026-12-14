import { attribute, color, cos, length, mix, oneMinus, positionLocal, pow, sin, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import {
	AdditiveBlending,
	BufferGeometry,
	DoubleSide,
	Float32BufferAttribute,
	Group,
	LineBasicNodeMaterial,
	LineSegments,
	MathUtils,
	Mesh,
	MeshBasicNodeMaterial,
	type PerspectiveCamera,
	SphereGeometry,
	Sprite,
	SpriteNodeMaterial,
	Vector3,
} from 'three/webgpu';
import { beamAngle } from '#data/starship.js';
import { bearingAt, type GeneratedSystem, passOf } from '#data/systems.js';
import type { GalaxyScan } from '#lib/types/game.js';
import { fresnel } from '../shading.js';
import type { SystemBodies } from './systemBodies.js';

const SIGNAL = '#4a90e2';
const RIM = '#8ff5ff';
const DARK = '#0a1626';
const TRAIL = MathUtils.degToRad(40);
const SEGMENTS = 24;
const FADE_IN = 0.4;
const FADE_OUT = 1.2;
const PING_COUNT = 6;
const PING_SECONDS = 0.6;
const PING_SIZE = 64;
const STREAK_FROM = 0.12;
const LABEL_AT = 0.6;

type Float = ReturnType<typeof uniform<'float'>>;

interface Beam {
	angle: Float;
	mesh: Mesh;
	start: number;
}

interface Ping {
	age: number;
	progress: Float;
	sprite: Sprite;
}

/** The beam's trail, fading toward its end. */
function wedge(radius: number) {
	const positions: number[] = [];
	const fades: number[] = [];
	const at = (slice: number) => {
		const angle = -TRAIL * (1 - slice / SEGMENTS);
		return [Math.cos(angle) * radius, 0, -Math.sin(angle) * radius] as const;
	};
	for (let slice = 0; slice < SEGMENTS; slice++) {
		positions.push(0, 0, 0, ...at(slice), ...at(slice + 1));
		fades.push((2 * slice + 1) / (2 * SEGMENTS), slice / SEGMENTS, (slice + 1) / SEGMENTS);
	}
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
	geometry.setAttribute('fade', new Float32BufferAttribute(fades, 1));
	return geometry;
}

/**
 * The colony's scanner in a star system: a beam per sweep, a streak along each detected bearing, a dark silhouette on each located body.
 * Idle once every body is surveyed.
 * @see GalaxyManager.signals
 */
export class Scanner {
	readonly group = new Group();
	/** Where the label of a detected body hangs, on its streak: its place stays unknown until it is located. */
	readonly spots: Vector3[];

	detected: readonly number[] = [];
	located: readonly number[] = [];

	#active = false;
	readonly #alpha: number[];
	readonly #beams: Beam[];
	readonly #bodies: SystemBodies;
	readonly #fades: Float[];
	#nextPing = 0;
	readonly #pings: Ping[];
	readonly #silhouettes: Mesh[];
	/** Reduced motion: a thin marker moved once per game tick, no pings. */
	readonly #still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
	readonly #streaks: LineSegments;
	readonly #system: GeneratedSystem;

	constructor(system: GeneratedSystem, bodies: SystemBodies, scan: GalaxyScan) {
		this.#system = system;
		this.#bodies = bodies;
		const radius = bodies.reach;
		this.spots = system.bodies.map(() => new Vector3());
		this.#alpha = system.bodies.map(() => 0);

		const motion = this.#still ? 0 : 1;
		this.#beams = [0, 1].map(() => {
			const angle = uniform(0);
			const [c, s] = [cos(angle), sin(angle)];
			const material = new MeshBasicNodeMaterial({ blending: AdditiveBlending, depthWrite: false, side: DoubleSide, transparent: true });
			material.positionNode = vec3(positionLocal.x.mul(c).add(positionLocal.z.mul(s)), positionLocal.y, positionLocal.z.mul(c).sub(positionLocal.x.mul(s)));
			material.colorNode = color(SIGNAL).mul(2);
			const fade = attribute('fade', 'float');
			material.opacityNode = mix(smoothstep(0.9, 1, fade), fade, motion).mul(0.35).mul(mix(0.3, 1, length(positionLocal.xz).div(radius)));
			const mesh = new Mesh(wedge(radius), material);
			mesh.frustumCulled = false;
			mesh.visible = false;
			return { angle, mesh, start: 0 };
		});

		const streakMaterial = new LineBasicNodeMaterial({ color: SIGNAL, depthWrite: false, opacity: 0.3, transparent: true });
		const streaks = new BufferGeometry();
		streaks.setAttribute('position', new Float32BufferAttribute(new Float32Array(system.bodies.length * 6), 3));
		this.#streaks = new LineSegments(streaks, streakMaterial);
		this.#streaks.frustumCulled = false;

		const sphere = new SphereGeometry(1, 20, 14);
		this.#fades = system.bodies.map(() => uniform(0));
		this.#silhouettes = system.bodies.map((_, index) => {
			const material = new MeshBasicNodeMaterial({ depthWrite: false, transparent: true });
			material.colorNode = mix(color(DARK), color(RIM), pow(fresnel, 2).mul(0.4));
			material.opacityNode = this.#fades[index];
			const mesh = new Mesh(sphere, material);
			mesh.scale.setScalar(bodies.looks[index].radius);
			mesh.visible = false;
			return mesh;
		});

		this.#pings = Array.from({ length: PING_COUNT }, (): Ping => {
			const progress = uniform(1);
			const ring = oneMinus(smoothstep(0, 0.1, length(uv().sub(0.5)).mul(2).sub(progress).abs())).mul(oneMinus(progress));
			const material = new SpriteNodeMaterial({ blending: AdditiveBlending, depthTest: false, depthWrite: false, transparent: true });
			material.colorNode = color(SIGNAL).mul(ring.mul(3));
			const sprite = new Sprite(material);
			sprite.renderOrder = 10;
			sprite.visible = false;
			return { age: PING_SECONDS, progress, sprite };
		});

		this.group.add(...this.#beams.map(({ mesh }) => mesh), this.#streaks, ...this.#silhouettes, ...this.#pings.map(({ sprite }) => sprite));
		this.set(scan, true);
	}

	/** A ping marks each body found since the last call, unless `quiet`. */
	set({ beams, detected, located, starts }: GalaxyScan, quiet = false) {
		const { bodies } = this.#system;
		const radius = this.#bodies.reach;
		this.#beams.forEach((beam, pass) => {
			const start = starts[pass];
			beam.start = start ?? 0;
			beam.mesh.visible = start !== null && beams.includes(start);
			if (this.#still && beam.mesh.visible) beam.angle.value = beamAngle(beam.start, Date.now());
		});
		const positions = this.#streaks.geometry.getAttribute('position');
		detected.forEach((index, slot) => {
			const bearing = bearingAt(this.#system, index, starts[passOf(bodies[index]) - 1]!);
			const [x, z] = [Math.cos(bearing), -Math.sin(bearing)];
			positions.setXYZ(2 * slot, x * radius * STREAK_FROM, 0, z * radius * STREAK_FROM);
			positions.setXYZ(2 * slot + 1, x * radius, 0, z * radius);
			this.spots[index].set(x * radius * LABEL_AT, 0, z * radius * LABEL_AT);
		});
		positions.needsUpdate = true;
		this.#streaks.geometry.setDrawRange(0, detected.length * 2);
		if (!quiet && !this.#still) {
			for (const index of detected) if (!this.detected.includes(index)) this.#ping(this.spots[index]);
			for (const index of located) if (!this.located.includes(index)) this.#ping(this.#bodies.positionOf(index));
		}
		this.detected = detected;
		this.located = located;
		this.#active = true;
	}

	/** Where the label of a found body hangs. */
	anchorOf(index: number) {
		return this.located.includes(index) ? this.#bodies.positionOf(index) : this.spots[index];
	}

	update(now: number, dt: number, camera: PerspectiveCamera, height: number, looking: boolean) {
		this.group.visible = !looking;
		if (!this.#active || looking) return;
		let busy = this.detected.length > 0;
		for (const beam of this.#beams) {
			if (!beam.mesh.visible) continue;
			busy = true;
			if (!this.#still) beam.angle.value = beamAngle(beam.start, now);
		}
		for (const [index, mesh] of this.#silhouettes.entries()) {
			const target = this.located.includes(index) ? 1 : 0;
			const alpha = target > this.#alpha[index] ? Math.min(target, this.#alpha[index] + dt / FADE_IN) : Math.max(target, this.#alpha[index] - dt / FADE_OUT);
			this.#alpha[index] = this.#fades[index].value = alpha;
			mesh.visible = alpha > 0;
			if (alpha === 0) continue;
			busy = true;
			mesh.position.copy(this.#bodies.positionOf(index));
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

	#ping(at: Vector3) {
		const ping = this.#pings[this.#nextPing++ % PING_COUNT];
		ping.age = 0;
		ping.sprite.position.copy(at);
		ping.sprite.visible = true;
	}
}
