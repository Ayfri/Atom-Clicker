import { MathUtils, type PerspectiveCamera, Vector3 } from 'three/webgpu';
import { ZOOM_EASE } from './orbitRig.js';

/** Highest the player can look up or down, a pitch of 90 degrees would flip the view. */
export const MAX_PITCH = 1.45;

export const direction = (yaw: number, pitch: number, out: Vector3) => out.setFromSphericalCoords(1, Math.PI / 2 - pitch, yaw);

/**
 * A camera that stands in one place and turns on the spot, at the eyepiece, on a nebula or in a colony's sky: a drag looks around like
 * grabbing the sky, a wheel or a pinch narrows the field of view, which eases toward `fovGoal`.
 */
export class LookAround {
	fovGoal: number;
	pitch = 0;
	yaw = 0;

	readonly #aim = new Vector3();
	/** The fingers and the mouse button held down, which turn the view or zoom it. */
	readonly #pointers = new Map<number, { x: number; y: number }>();

	constructor(fovGoal: number) {
		this.fovGoal = fovGoal;
	}

	/** Eases the field of view, then stands the camera on `position` looking along the yaw and pitch. */
	apply(camera: PerspectiveCamera, position: Vector3, dt: number) {
		if (Math.abs(this.fovGoal - camera.fov) > 1e-3) {
			camera.fov += (this.fovGoal - camera.fov) * (1 - Math.exp(-dt * ZOOM_EASE));
			camera.updateProjectionMatrix();
		}
		camera.position.copy(position);
		camera.lookAt(direction(this.yaw, this.pitch, this.#aim).add(position));
	}

	clear() {
		this.#pointers.clear();
	}

	/** One pointer drags the view, two zoom it by their distance. */
	drag(event: PointerEvent, camera: PerspectiveCamera, height: number, range: readonly [number, number]) {
		const previous = this.#pointers.get(event.pointerId);
		if (!previous) return;
		if (this.#pointers.size === 1) {
			const perPixel = MathUtils.degToRad(camera.fov / height);
			this.yaw += (event.clientX - previous.x) * perPixel;
			this.pitch = MathUtils.clamp(this.pitch + (event.clientY - previous.y) * perPixel, -MAX_PITCH, MAX_PITCH);
		} else {
			let other = previous;
			for (const [id, candidate] of this.#pointers) if (id !== event.pointerId) other = candidate;
			const before = Math.hypot(previous.x - other.x, previous.y - other.y);
			const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
			if (before > 0 && after > 0) this.zoom(before / after, range);
		}
		previous.x = event.clientX;
		previous.y = event.clientY;
	}

	lift(pointerId: number) {
		this.#pointers.delete(pointerId);
	}

	press(event: PointerEvent) {
		this.#pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
	}

	zoom(factor: number, range: readonly [number, number]) {
		this.fovGoal = MathUtils.clamp(this.fovGoal * factor, range[0], range[1]);
	}
}
