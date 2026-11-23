import { MathUtils, type Object3D, type PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { Body, BodyLook, BodyObject } from '../bodies.js';
import { TURN } from '../space.js';
import { glowSprite } from '../sprites.js';
import { Base, siteOf, Station } from './outpost.js';

/** The base shows within this many radii of the colony world, farther out one dot marks it. */
const BASE_RANGE = 6;
/** Size of the dot that marks the base, in CSS px. */
const BASE_DOT = 10;
/** Distance, in radii of the colony world, of the camera that looks down on the base. */
const BASE_VIEW = 2.4;
/** How far the camera over the base leans toward the star, in units of its distance from the world's center. It looks at the center, so the larger the lean the farther the base sits off the view axis: 0.2 keeps it within 8 degrees, on a portrait phone the frame is 12 wide. */
const BASE_TILT = 0.2;
/** The station circles the colony world at this many of its radii, and never nearer than `STATION_CLEARANCE` above it: the station is 0.4 across, a small moon's radii would put it inside the surface. */
const STATION_RADII = 1.6;
const STATION_CLEARANCE = 0.55;
const STATION_SECONDS = 90;

/** What a colony builds around its world: the station in orbit and the base on the surface, which only exist once a piece of the colony is paid. */
export class Outposts {
	/** The members the scene adds itself, the base is a child of the world's mesh. */
	readonly objects: readonly Object3D[];

	/** The surface base of the colony, a child of the colony world's mesh. */
	readonly #base = new Base();
	/** Marks the base from beyond `BASE_RANGE`. */
	readonly #dot = glowSprite('#8ff5ff', 2, 1.6);
	readonly #look: BodyLook;
	readonly #station = new Station();
	/** Scratch of `overBase`, whose result only lives until the flight has read it. */
	readonly #view = { out: new Vector3(), toStar: new Vector3() };
	readonly #world: Body<BodyObject>;
	/** Build share of every colony piece, null while there is no colony: the station and the base only exist with one. */
	#fractions: readonly number[] | null = null;

	constructor(world: Body<BodyObject>, look: BodyLook, seed: number) {
		this.#look = look;
		this.#world = world;
		this.objects = [this.#station.group, this.#dot];
		/** The base is a child of the world's mesh, so it turns with the surface. */
		this.#base.place(siteOf(seed), look.radius);
		world.mesh.add(this.#base.group);
	}

	/** Above the base, leaning toward the star by `BASE_TILT` for a view of its sides, looking down on the world. */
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

	/** The station circles the colony world. The base shows within `BASE_RANGE` radii, farther out a dot of constant size on the screen marks where it stands. */
	place(simTime: number, camera: PerspectiveCamera, height: number, looking: boolean) {
		/** Nothing of the colony shows from its own sky: the camera stands on its world, inside the station's orbit. */
		const colony = this.#fractions !== null && !looking;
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

	/** Shows the station and the base with the build share of each piece of the colony, or nothing for null. */
	set(fractions: readonly number[] | null) {
		this.#fractions = fractions;
		if (!fractions) return;
		this.#station.set(fractions[0]);
		this.#base.set([fractions[1], fractions[2], fractions[3]]);
	}
}
