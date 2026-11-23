import { MathUtils, type PerspectiveCamera, Quaternion, Vector3 } from 'three/webgpu';

const easeInOut = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/**
 * A flight that starts and ends within `within` of `around` turns around it: a straight line between two sides of a globe cuts through it.
 * Both offsets are then taken from `around`, so a warp that moves it carries the camera along.
 */
export interface FlightPivot {
	around: Vector3;
	within: number;
}

/** The camera's flight between two views. The targets are read every frame, the bodies keep orbiting during the flight. */
export class CameraFlight {
	/** Scratch of a flight around a pivot. */
	readonly #arc = { from: new Vector3(), look: new Vector3(), step: new Quaternion(), toward: new Vector3(), turn: new Quaternion() };
	readonly #fromLook = new Vector3();
	readonly #fromPosition = new Vector3();
	/** Point the camera aims at, `step` only. */
	readonly #look = new Vector3();

	#active = false;
	#around: Vector3 | null = null;
	#duration = 0;
	#elapsed = 0;
	#ended = false;
	#fromFov = 0;
	#onEnd!: () => void;
	#toFov = 0;
	#toLook!: () => Vector3;
	#toPosition!: () => Vector3;

	get active() {
		return this.#active;
	}

	/** Replaces the flight in progress, its `onEnd` never runs. */
	start(camera: PerspectiveCamera, to: () => Vector3, look: () => Vector3, fov: number, duration: number, onEnd: () => void, pivot?: FlightPivot) {
		this.#active = true;
		this.#ended = false;
		this.#duration = duration;
		this.#elapsed = 0;
		this.#fromFov = camera.fov;
		this.#fromPosition.copy(camera.position);
		camera.getWorldDirection(this.#fromLook).multiplyScalar(10).add(this.#fromPosition);
		this.#onEnd = onEnd;
		this.#toFov = fov;
		this.#toLook = look;
		this.#toPosition = to;
		const around = pivot && this.#fromPosition.distanceTo(pivot.around) < pivot.within && to().distanceTo(pivot.around) < pivot.within ? pivot.around : null;
		this.#around = around;
		if (around) {
			this.#fromLook.sub(around);
			this.#fromPosition.sub(around);
		}
	}

	/**
	 * Runs `onEnd` once the last `step` is done. A separate call so the caller applies what depends on the final progress (the sky-clock warp)
	 * before `onEnd`, which may start a new flight or warp.
	 */
	finish() {
		if (!this.#ended) return;
		this.#ended = false;
		this.#onEnd();
	}

	/** Moves the camera along the flight and returns its eased progress, from 0 to 1. The last step turns `active` off and arms `finish`. */
	step(dt: number, camera: PerspectiveCamera) {
		this.#elapsed += dt;
		const t = easeInOut(Math.min(1, this.#elapsed / this.#duration));
		const around = this.#around;
		const to = this.#toPosition();
		if (around) {
			const { from, look, step, toward, turn } = this.#arc;
			/** The direction from the pivot turns and the distance to it eases, so the path never comes closer to it than its nearer end. */
			toward.copy(to).sub(around);
			const distance = MathUtils.lerp(this.#fromPosition.length(), toward.length(), t);
			turn.setFromUnitVectors(from.copy(this.#fromPosition).normalize(), toward.normalize());
			camera.position.copy(from).applyQuaternion(step.identity().slerp(turn, t)).multiplyScalar(distance).add(around);
			look.copy(this.#fromLook).add(around);
		} else camera.position.lerpVectors(this.#fromPosition, to, t);
		const fov = this.#fromFov + (this.#toFov - this.#fromFov) * t;
		if (fov !== camera.fov) {
			camera.fov = fov;
			camera.updateProjectionMatrix();
		}
		camera.lookAt(this.#look.lerpVectors(around ? this.#arc.look : this.#fromLook, this.#toLook(), t));
		if (this.#elapsed >= this.#duration) {
			this.#active = false;
			this.#ended = true;
		}
		return t;
	}
}
