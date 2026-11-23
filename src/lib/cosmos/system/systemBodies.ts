import { MathUtils, type PerspectiveCamera, type Scene, type Sprite, Vector3 } from 'three/webgpu';
import type { GeneratedBody, GeneratedSystem } from '#data/systems.js';
import { Body, type BodyLook, type BodyObject } from '../bodies.js';
import { DAY_MS, J2000 } from '../orbits.js';
import { hitSize, litSideView, PICK_RADIUS, type Rect } from '../picking.js';
import { centerOf } from '../shading.js';
import { ORIGIN, SKY_DISTANCE } from '../space.js';
import { signalSprite } from '../sprites.js';
import type { BakeQueue } from './bakeQueue.js';
import { lookOf } from './looks.js';
import { tintOf } from './palettes.js';

/** Size of a signal sprite in CSS px. */
export const SIGNAL_SIZE = 44;
/** Widest view around a body, in its radii, or in the reach of its moons' orbits: past it the camera pulls out to the whole system. */
const WIDEST_RADII = 40;
const WIDEST_MOONS = 3;

/** The bodies of a star system with their looks and signals: where they are, which one a screen point hits, how they grow in after a survey. */
export class SystemBodies {
	readonly bodies: Body<BodyObject>[] = [];
	/** Index of the colony world, where the ship waits before the first trip. */
	readonly colony: number;
	/** Far plane of the camera: the whole system and the sky around it. */
	readonly far: number;
	readonly generated: readonly GeneratedBody[];
	readonly looks: BodyLook[];
	readonly planets: Body<BodyObject>[];
	/** The farthest the orbit controls zoom out. */
	readonly reach: number;
	readonly signalSprites: Sprite[];
	readonly world: Body<BodyObject>;

	/** Bodies that show a signal. */
	signals: readonly number[];
	/** Bodies already surveyed. */
	surveyed: readonly number[];

	readonly #projected = new Vector3();
	readonly #starRadius: number;
	/** Scratch of `viewFrom`, whose result only lives until the flight has read it. */
	readonly #viewFrame = { fromStar: new Vector3(), view: new Vector3() };
	/** Bodies growing in after their survey. */
	#revealing: Body<BodyObject>[] = [];

	/** Draws every body into `scene`, hidden until `open` shows it. */
	constructor(scene: Scene, system: GeneratedSystem, bakes: BakeQueue, starRadius: number, signals: readonly number[], surveyed: readonly number[]) {
		this.colony = system.colony;
		this.generated = system.bodies;
		this.signals = signals;
		this.surveyed = surveyed;
		this.#starRadius = starRadius;
		/** Planets are generated before their moons, so every parent look exists when its moons come. */
		this.looks = system.bodies.map(body => lookOf(body, system));
		const sinceJ2000 = (Date.now() - J2000) / DAY_MS;
		for (const body of system.bodies) {
			const object: BodyObject = { color: tintOf(body), id: body.id, orbits: body.parent === null ? undefined : system.bodies[body.parent].id };
			const parent = body.parent === null ? undefined : this.looks[body.parent];
			const drawn = new Body(object, this.looks[body.index], parent, false, false, bakes.albedoNode(body.index).rgb, sinceJ2000);
			this.bodies.push(drawn);
			scene.add(drawn.group);
			if (drawn.orbit) scene.add(drawn.orbit);
		}
		this.world = this.bodies[this.colony];
		this.planets = this.bodies.filter(body => body.around === 'sun');
		const reach = Math.max(...this.planets.map(({ look }) => look.distance * (1 + (look.eccentricity ?? 0))));
		this.reach = reach * 1.8;
		this.far = reach * 3.6 + SKY_DISTANCE;
		this.signalSprites = system.bodies.map(() => signalSprite());
	}

	/** Takes a body that is no longer surveyed out of the view. */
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

	/** Shows a surveyed body once its texture is baked: grown in out of the survey's flash, or at once on a load. */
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

	/** Wide view from above the ecliptic, looking at the star. */
	overviewPosition() {
		return new Vector3(0, this.reach * 0.3, this.reach * 0.55);
	}

	/**
	 * A body, the signal of a body not drawn yet, or the star whose center is where a screen point is, the smallest one wins where they overlap.
	 * Undefined for none, null for the star.
	 */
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
		/** The reflection of the ship's paint reads the Earth's place, here the colony world. */
		centerOf('earth').value.copy(this.world.group.position);
	}

	/** A signal sits on each body worth a visit, and on a surveyed body until its texture is baked. It keeps its size on the screen. */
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

	/** Where the star is and where the bodies are, the star being the origin. */
	positionOf(index: number | null) {
		return index === null ? ORIGIN : this.bodies[index].group.position;
	}

	radiusOf(index: number | null) {
		return index === null ? this.#starRadius : this.looks[index].radius;
	}

	/** Advances the bodies growing in, and forgets the ones that are done. */
	reveal(dt: number) {
		if (!this.#revealing.length) return;
		for (const body of this.#revealing) body.updateReveal(dt);
		this.#revealing = this.#revealing.filter(body => body.revealTime >= 0);
	}

	/** Lines faded out are hidden too, so they cost no draw call. */
	showOrbitLines(lines: boolean) {
		for (const body of this.bodies) body.showOrbit(lines);
	}

	/** Lit-side close-up of a sphere of radius `size`, from the star's side. */
	viewFrom(position: Vector3, size: number) {
		const { fromStar, view } = this.#viewFrame;
		return litSideView(position, fromStar.copy(position).normalize(), size, view);
	}

	/** Lit-side close-up of a body. */
	viewpoint(index: number) {
		return this.viewFrom(this.bodies[index].group.position, this.looks[index].radius);
	}

	/** The widest view around a body, its planet and the orbits of that planet's moons, or around the star the whole system. Pulling out past it leaves for the next wider view. */
	widest(index: number | null) {
		if (index === null) return this.reach;
		const planet = this.generated[index].parent ?? index;
		const moons = this.generated.flatMap(body => (body.parent === planet ? [this.looks[body.index].distance + this.looks[body.index].radius] : []));
		return Math.min(this.reach, Math.max(this.looks[planet].radius * WIDEST_RADII, WIDEST_MOONS * Math.max(0, ...moons)));
	}
}
