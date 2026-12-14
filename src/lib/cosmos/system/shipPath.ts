import { MathUtils, Vector3 } from 'three/webgpu';
import { TURN } from '../space.js';

export const PATH_POINTS = 64;

/**
 * The transfer arc of a trip around the star or the planet two moons share. It sweeps from the departure spot to the arrival spot the way
 * the bodies orbit, its radius easing from one to the other. The ship is timed by Kepler's second law (equal areas in equal times), so it
 * is fast where it is close to the center.
 */
export class ShipPath {
	readonly points = Array.from({ length: PATH_POINTS }, () => new Vector3());

	/** Area swept up to each point: its share of the last is how far in time the ship is at the point. */
	readonly #areas = new Float64Array(PATH_POINTS);
	readonly #frame = { across: new Vector3(), along: new Vector3(), plane: new Vector3() };
	readonly #next = new Vector3();

	at(index: number, out: Vector3) {
		const whole = this.#whole(index);
		return out.lerpVectors(this.points[whole], this.points[whole + 1], MathUtils.clamp(index, 0, PATH_POINTS - 1) - whole);
	}

	/** The fractional index the ship has reached once `share` of the trip's time has passed, time being the area swept around the center. */
	indexAt(share: number) {
		const areas = this.#areas;
		const target = MathUtils.clamp(share, 0, 1) * areas[PATH_POINTS - 1];
		let index = 0;
		while (index < PATH_POINTS - 2 && areas[index + 1] < target) index++;
		return index + (target - areas[index]) / (areas[index + 1] - areas[index]);
	}

	/** Lays the arc around `center`, from `from` to `to` (relative to it) around `normal`, the axis the bodies orbit counterclockwise around. The sweep is 0 to a full turn. */
	lay(from: Vector3, to: Vector3, normal: Vector3, center: Vector3) {
		const { across, along, plane } = this.#frame;
		const fromHeight = normal.dot(from);
		const toHeight = normal.dot(to);
		const fromRadius = along.copy(from).addScaledVector(normal, -fromHeight).length();
		along.divideScalar(fromRadius);
		across.crossVectors(normal, along);
		plane.copy(to).addScaledVector(normal, -toHeight);
		const toRadius = plane.length();
		const sweep = MathUtils.euclideanModulo(Math.atan2(plane.dot(across), plane.dot(along)), TURN);
		let area = 0;
		let before = 0;
		for (let index = 0; index < PATH_POINTS; index++) {
			const share = index / (PATH_POINTS - 1);
			const radius = MathUtils.lerp(fromRadius, toRadius, MathUtils.smoothstep(share, 0, 1));
			const angle = sweep * share;
			this.points[index]
				.copy(along)
				.multiplyScalar(Math.cos(angle) * radius)
				.addScaledVector(across, Math.sin(angle) * radius)
				.addScaledVector(normal, MathUtils.lerp(fromHeight, toHeight, share))
				.add(center);
			if (index > 0) area += (before + radius ** 2) / 2;
			this.#areas[index] = area;
			before = radius ** 2;
		}
	}

	length() {
		let length = 0;
		for (let index = 1; index < PATH_POINTS; index++) length += this.points[index].distanceTo(this.points[index - 1]);
		return length;
	}

	/** Direction at a fractional `index`, blended between its neighbouring points: a single segment's direction made the ship turn in jerks of a few degrees. */
	tangentAt(index: number, out: Vector3) {
		const whole = this.#whole(index);
		this.#directionAt(whole, out);
		this.#directionAt(whole + 1, this.#next);
		return out.lerp(this.#next, MathUtils.clamp(index, 0, PATH_POINTS - 1) - whole).normalize();
	}

	/** From the point before to the one after, the end points use their only neighbour. */
	#directionAt(point: number, out: Vector3) {
		return out.subVectors(this.points[Math.min(point + 1, PATH_POINTS - 1)], this.points[Math.max(point - 1, 0)]).normalize();
	}

	#whole(index: number) {
		return Math.min(Math.floor(MathUtils.clamp(index, 0, PATH_POINTS - 1)), PATH_POINTS - 2);
	}
}
