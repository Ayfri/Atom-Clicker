import { MathUtils, type Object3D, type PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { Body, BodyLook, BodyObject } from '../bodies.js';
import { TURN } from '../space.js';
import { glowSprite } from '../sprites.js';
import { Base, siteOf, Station } from './outpost.js';

const BASE_RANGE = 6;
const BASE_DOT = 10;
const BASE_VIEW = 2.4;
/** How far the camera over the base leans toward the star, in units of its distance. The camera looks at the world's center: 0.2 keeps the base within 8 degrees of the view axis, the frame of a portrait phone is 12 wide. */
const BASE_TILT = 0.2;
/** The station circles at this many radii of the colony world, and never nearer than `STATION_CLEARANCE` above it: a small moon's radii would put the 0.4 wide station inside the surface. */
const STATION_RADII = 1.6;
const STATION_CLEARANCE = 0.55;
const STATION_SECONDS = 90;

/** What a colony builds around its world: the station in orbit and the base on the surface, which only exist once a piece of the colony is paid. */
export class Outposts {
	readonly objects: readonly Object3D[];

	readonly #base = new Base();
	readonly #dot = glowSprite('#8ff5ff', 2, 1.6);
	readonly #look: BodyLook;
	readonly #station = new Station();
	readonly #view = { out: new Vector3(), toStar: new Vector3() };
	readonly #world: Body<BodyObject>;
	#fractions: readonly number[] | null = null;

	constructor(world: Body<BodyObject>, look: BodyLook, seed: number) {
		this.#look = look;
		this.#world = world;
		this.objects = [this.#station.group, this.#dot];
		this.#base.place(siteOf(seed), look.radius);
		world.mesh.add(this.#base.group);
	}

	/** Above the base, leaning toward the star for a view of its sides, looking down on the world. The vector only lives until the flight has read it. */
	overBase() {
		const { out, toStar } = this.#view;
		const center = this.#world.group.position;
		this.#base.group.getWorldPosition(out).sub(center).normalize();
		toStar.copy(center).negate().normalize();
		return out
			.addScaledVector(toStar, BASE_TILT)
			.normalize()
			.multiplyScalar(BASE_VIEW * this.#look.radius)
			.add(center);
	}

	/** The station circles the colony world. The base shows within `BASE_RANGE` radii, farther out a dot of constant screen size marks it. */
	place(simTime: number, camera: PerspectiveCamera, height: number) {
		const colony = this.#fractions !== null;
		this.#station.group.visible = colony;
		const center = this.#world.group.position;
		const radius = this.#look.radius;
		const distance = center.distanceTo(camera.position);
		const near = colony && distance < BASE_RANGE * radius;
		this.#base.group.visible = near;
		this.#dot.visible = colony && !near;
		if (!colony) return;
		const angle = (simTime / STATION_SECONDS) * TURN;
		const reach = Math.max(STATION_RADII * radius, radius + STATION_CLEARANCE);
		this.#station.group.position.set(Math.cos(angle) * reach, Math.sin(angle) * reach * 0.3, Math.sin(angle) * reach * 0.95).add(center);
		this.#station.rotor.rotation.x = angle * 8;
		if (near) return;
		/** Lifted off the surface so the world's own depth doesn't hide it. */
		const { position } = this.#dot;
		this.#base.group.getWorldPosition(position).sub(center).setLength(radius * 1.02).add(center);
		this.#dot.scale.setScalar((2 * Math.tan(MathUtils.degToRad(camera.fov) / 2) * position.distanceTo(camera.position) * BASE_DOT) / height);
	}

	scan(on: boolean) {
		this.#base.scan(on);
	}

	set(fractions: readonly number[] | null) {
		this.#fractions = fractions;
		if (!fractions) return;
		this.#station.set(fractions[0]);
		this.#base.set([fractions[1], fractions[2], fractions[3]]);
	}
}
