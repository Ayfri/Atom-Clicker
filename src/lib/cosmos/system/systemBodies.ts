import { MathUtils, type PerspectiveCamera, type Scene, type Sprite, Vector3 } from 'three/webgpu';
import type { GeneratedBody, GeneratedSystem } from '#data/systems.js';
import { Body, type BodyLook, type BodyObject } from '../bodies.js';
import { hitSize, litSideView, PICK_RADIUS, type Rect } from '../picking.js';
import { centerOf } from '../shading.js';
import { ORIGIN, SKY_DISTANCE } from '../space.js';
import { signalSprite } from '../sprites.js';
import type { BakeQueue } from './bakeQueue.js';
import { lookOf } from './looks.js';
import { tintOf } from './palettes.js';

const MINOR_DOT = 0.6;
export const SIGNAL_SIZE = 44;
export const OVERVIEW_FOV = 50;
const OVERVIEW_VIEW = new Vector3(0, 0.3, 0.55);
/** A zoom out lands this much farther than the view that just fits the body's planet, and never closer than `PULL_OUT_CLOSEST` star radii. */
const PULL_OUT_MARGIN = 1.25;
const PULL_OUT_CLOSEST = 3;
/**
 * Closest the camera gets to a body, in its radii. The colony world gets nearer, its base stands on the surface. A gas giant stays further:
 * its band edges are a few texels wide, and the sharp bake (`SHARP_WIDTH`) magnified 2.5 to 3 px per texel at 1.6 radii steps visibly, 1.2 at 2.2.
 */
const COLONY_CLOSEST = 1.15;
const BODY_CLOSEST = 1.6;
const GAS_CLOSEST = 2.2;
/** Widest view around a body, in its radii or in the reach of its moons' orbits: past it the camera pulls out to the whole system. */
const WIDEST_RADII = 40;
const WIDEST_MOONS = 3;

/** The bodies of a star system with their looks and signals: where they are, which one a screen point hits, how they grow in after a survey. */
export class SystemBodies {
	readonly bodies: Body<BodyObject>[] = [];
	readonly colony: number;
	readonly dots: number[];
	readonly far: number;
	readonly generated: readonly GeneratedBody[];
	readonly looks: BodyLook[];
	readonly planets: Body<BodyObject>[];
	readonly reach: number;
	readonly signalSprites: Sprite[];
	readonly world: Body<BodyObject>;

	signals: readonly number[];
	surveyed: readonly number[];

	readonly #planetAt = new Vector3();
	readonly #projected = new Vector3();
	readonly #starRadius: number;
	readonly #viewFrame = { fromStar: new Vector3(), view: new Vector3() };
	#revealing: Body<BodyObject>[] = [];

	constructor(scene: Scene, system: GeneratedSystem, bakes: BakeQueue, starRadius: number, signals: readonly number[], surveyed: readonly number[]) {
		this.colony = system.colony;
		this.dots = system.bodies.map(({ kind }) => (kind === 'planet' ? 1 : MINOR_DOT));
		this.generated = system.bodies;
		this.signals = signals;
		this.surveyed = surveyed;
		this.#starRadius = starRadius;
		/** Planets are generated before their moons, so every parent look exists when its moons come. */
		this.looks = system.bodies.map(body => lookOf(body, system));
		for (const body of system.bodies) {
			const object: BodyObject = { color: tintOf(body), id: body.id, orbits: body.parent === null ? undefined : system.bodies[body.parent].id };
			const parent = body.parent === null ? undefined : this.looks[body.parent];
			/** No days since J2000 (last argument): a body's place is its phase plus the scene clock, the wall clock (see `sceneTime`), so a rebuild never adds the date twice. */
			const drawn = new Body(object, this.looks[body.index], parent, false, false, bakes.albedoNode(body.index).rgb, 0);
			this.bodies.push(drawn);
			scene.add(drawn.group);
			if (drawn.orbit) scene.add(drawn.orbit);
		}
		this.world = this.bodies[this.colony];
		this.planets = this.bodies.filter((_, index) => system.bodies[index].kind === 'planet');
		const reach = Math.max(...this.planets.map(({ look }) => look.distance * (1 + (look.eccentricity ?? 0))));
		this.reach = reach * 1.8;
		this.far = reach * 3.6 + SKY_DISTANCE;
		this.signalSprites = system.bodies.map(() => signalSprite());
	}

	centerOf(from: number, to: number) {
		const planet = this.generated[from].parent ?? from;
		return planet === (this.generated[to].parent ?? to) ? planet : null;
	}

	closestOf(index: number | null) {
		const radii = index === this.colony ? COLONY_CLOSEST : index !== null && this.generated[index].archetype === 'gas' ? GAS_CLOSEST : BODY_CLOSEST;
		return this.radiusOf(index) * radii;
	}

	close(index: number) {
		const body = this.bodies[index];
		this.#revealing = this.#revealing.filter(other => other !== body);
		body.revealTime = -1;
		body.discovered = false;
		body.group.visible = false;
		body.flash.scale.setScalar(0);
		body.mesh.scale.setScalar(0.001);
		body.reveal.value = 0;
		body.showOrbit(false);
	}

	/** Shows a surveyed body once baked: grown in out of the survey's flash, or at once on a load. */
	open(index: number, reveal: boolean, orbitLine: boolean) {
		const body = this.bodies[index];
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
		body.showOrbit(orbitLine);
	}

	drawn(index: number) {
		return index === this.colony || this.surveyed.includes(index);
	}

	/**
	 * View from above the ecliptic, looking at the star: the whole system, or with `from` (the body a zoom out leaves) only so far that its
	 * planet stays in view at any place of its orbit, on the narrower side of the screen. Going straight to the whole system from a
	 * close-up zooms out by a factor of hundreds and the world is a dot.
	 */
	overviewPosition(from: number | null = null, aspect = 1) {
		const wide = OVERVIEW_VIEW.length() * this.reach;
		if (from === null) return OVERVIEW_VIEW.clone().setLength(wide);
		const planet = this.generated[from].parent ?? from;
		const half = Math.atan(Math.tan(MathUtils.degToRad(OVERVIEW_FOV) / 2) * Math.min(1, aspect));
		const fit = (this.positionOf(planet).length() / Math.sin(half)) * PULL_OUT_MARGIN;
		return OVERVIEW_VIEW.clone().setLength(MathUtils.clamp(fit, this.#starRadius * PULL_OUT_CLOSEST, wide));
	}

	/** The body, signal or star under a screen point, the smallest where they overlap. Undefined for none, null for the star. */
	pick(camera: PerspectiveCamera, rect: Rect, clientX: number, clientY: number): number | null | undefined {
		let best: { index: number | null; size: number } | undefined;
		for (const index of [null, ...this.bodies.flatMap((body, i) => (body.group.visible || this.signalSprites[i].visible ? [i] : []))]) {
			const size = hitSize(this.positionOf(index), this.radiusOf(index), PICK_RADIUS, camera, rect, clientX, clientY, this.#projected);
			if (size >= 0 && (!best || size < best.size)) best = { index, size };
		}
		return best?.index;
	}

	place(simTime: number) {
		for (const [index, body] of this.bodies.entries()) {
			const parent = this.generated[index].parent;
			body.place(parent === null ? ORIGIN : this.bodies[parent].group.position, simTime);
		}
		/** The ship's paint reflection reads the Earth's place, here the colony world. */
		centerOf('earth').value.copy(this.world.group.position);
	}

	/** A signal sits on each body worth a visit, and on a surveyed one until its texture is baked, at a constant size on the screen. */
	placeSignals(camera: PerspectiveCamera, height: number, looking: boolean) {
		const viewHeight = 2 * Math.tan(MathUtils.degToRad(camera.fov) / 2);
		for (const [index, sprite] of this.signalSprites.entries()) {
			const body = this.bodies[index];
			sprite.visible = !looking && !body.group.visible && (index === this.colony || this.signals.includes(index) || this.surveyed.includes(index));
			if (!sprite.visible) continue;
			sprite.position.copy(body.group.position);
			sprite.scale.setScalar((viewHeight * sprite.position.distanceTo(camera.position) * SIGNAL_SIZE) / height);
		}
	}

	positionAt(index: number, time: number, out: Vector3) {
		const parent = this.generated[index].parent;
		if (parent === null) return this.bodies[index].positionAt(ORIGIN, time, out);
		return this.bodies[index].positionAt(this.bodies[parent].positionAt(ORIGIN, time, this.#planetAt), time, out);
	}

	positionOf(index: number | null) {
		return index === null ? ORIGIN : this.bodies[index].group.position;
	}

	radiusOf(index: number | null) {
		return index === null ? this.#starRadius : this.looks[index].radius;
	}

	reveal(dt: number) {
		if (!this.#revealing.length) return;
		for (const body of this.#revealing) body.updateReveal(dt);
		this.#revealing = this.#revealing.filter(body => body.revealTime >= 0);
	}

	showOrbitLines(lines: boolean) {
		for (const body of this.bodies) body.showOrbit(lines);
	}

	viewFrom(position: Vector3, size: number) {
		const { fromStar, view } = this.#viewFrame;
		return litSideView(position, fromStar.copy(position).normalize(), size, view);
	}

	viewpoint(index: number) {
		return this.viewFrom(this.bodies[index].group.position, this.looks[index].radius);
	}

	/** The widest view around a body (its planet and its moons' orbits) or the star (the whole system): pulling out past it leaves for the next wider view. */
	widest(index: number | null) {
		if (index === null) return this.reach;
		const planet = this.generated[index].parent ?? index;
		const moons = this.generated.flatMap(body => (body.parent === planet ? [this.looks[body.index].distance + this.looks[body.index].radius] : []));
		return Math.min(this.reach, Math.max(this.looks[planet].radius * WIDEST_RADII, WIDEST_MOONS * Math.max(0, ...moons)));
	}
}
