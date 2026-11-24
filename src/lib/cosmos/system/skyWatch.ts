import { MathUtils, Vector3 } from 'three/webgpu';
import { MIN_ELONGATION } from '../eyepiece.js';
import { UP } from '../space.js';
import { SHIP_LENGTH } from '../starship.js';
import { parkingSpot } from './shipRoute.js';
import type { SystemBodies } from './systemBodies.js';

/** The camera hangs this far above the ship's parking spot, so the ship parked there stays in view beside it. */
const LIFT = SHIP_LENGTH;
/** Angle the Sun keeps from the limb of the colony world, so it never sits behind the world's edge. */
const WORLD_CLEARANCE = MathUtils.degToRad(10);
/** Instants tried over a period of the colony's planet when waiting for the Sun to be clear. */
const SAMPLES = 24;

/**
 * Where the colony's sky is watched from: the ship's parking spot by the colony world, a little above it. From there the colony's star is
 * about opposite the world, so the Sun is clear of both only within a band of angles from the star, which `clearAt` waits for.
 */
export class SkyWatch {
	/** Scratch of the clearance test, and the camera's spot that `spot` returns. */
	readonly #probe = { spot: new Vector3(), toStar: new Vector3(), toWorld: new Vector3() };
	readonly #spot = new Vector3();
	readonly #sun: Vector3;
	readonly #system: SystemBodies;

	/** `sun` is the direction of the Sun as seen from the colony's star, fixed for the visit. */
	constructor(system: SystemBodies, sun: Vector3) {
		this.#sun = sun;
		this.#system = system;
	}

	/** The sky clock at or after `now` when the Sun is at least `MIN_ELONGATION` from the star and clear of the world, `now` itself when it already is. */
	clearAt(now: number) {
		const { colony, generated, looks } = this.#system;
		const period = looks[generated[colony].parent ?? colony].period;
		let found = now;
		for (let step = 0; step < SAMPLES; step++) {
			const time = now + (period * step) / SAMPLES;
			this.#system.place(time);
			if (!this.#clear()) continue;
			found = time;
			break;
		}
		this.#system.place(now);
		return found;
	}

	/** Where the camera stands now, following the world along its orbit. The vector is reused by the next call. */
	spot(out = this.#spot) {
		const { colony, looks, world } = this.#system;
		return parkingSpot(world.group.position, looks[colony].radius, out).addScaledVector(UP, LIFT);
	}

	#clear() {
		const { spot, toStar, toWorld } = this.#probe;
		const { colony, looks, world } = this.#system;
		this.spot(spot);
		toWorld.copy(world.group.position).sub(spot);
		const limb = Math.asin(looks[colony].radius / toWorld.length());
		return this.#sun.angleTo(toStar.copy(spot).negate()) >= MIN_ELONGATION && this.#sun.angleTo(toWorld) >= limb + WORLD_CLEARANCE;
	}
}
