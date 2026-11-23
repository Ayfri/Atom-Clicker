import { MathUtils, type PerspectiveCamera, Vector3 } from 'three/webgpu';
import { exposure, glare } from './shading.js';
import { SUN_RADIUS } from './space.js';

/** Eases the shared `exposure` and `glare` uniforms toward what the camera is looking at, from the Sun's glare to the followed body's lit side. */
export class GlareMeter {
	readonly #away = new Vector3();
	readonly #body = new Vector3();
	readonly #camera: PerspectiveCamera;
	readonly #forward = new Vector3();
	readonly #sun = new Vector3();

	constructor(camera: PerspectiveCamera) {
		this.#camera = camera;
	}

	/**
	 * `viewed` is the point the exposure follows. `body` is the followed body's position, null when the view isn't one, and `radius` its radius.
	 * `ease` 1 jumps to the goal.
	 */
	adapt(viewed: Vector3, ease: number, body: Vector3 | null, radius: number) {
		this.#adaptExposure(viewed, ease);
		this.#adaptGlare(body, radius, ease);
	}

	/** Eases the exposure toward the viewed point's distance from the Sun, never under 3 solar radii. */
	#adaptExposure(viewed: Vector3, ease: number) {
		const goal = Math.log(Math.max(viewed.length(), SUN_RADIUS * 3) ** 2);
		exposure.value = Math.exp(MathUtils.lerp(Math.log(exposure.value), goal, ease));
	}

	/**
	 * Eases `glare` toward how dazzled the view is: the Sun from just outside the frame unless the followed body hides it, and the
	 * followed body once it fills a good part of the frame. Its night side only dims the sky partly, so stars come back in its shadow.
	 * The Sun dazzles fully until it shrinks to ~half its size from the Earth at the widest field (0.14 of the half view), then fades out:
	 * pulling far back or looking at it from the outer planets shows the stars again, all around it too since the dimming is one value.
	 */
	#adaptGlare(position: Vector3 | null, radius: number, ease: number) {
		const camera = this.#camera;
		const toSun = this.#sun.copy(camera.position).negate();
		camera.getWorldDirection(this.#forward);
		const halfView = Math.tan(MathUtils.degToRad(camera.fov) / 2);
		const halfDiagonal = Math.atan(halfView * Math.hypot(1, camera.aspect));
		const sunSize = SUN_RADIUS / (toSun.length() * halfView);
		let sun = (1 - MathUtils.smoothstep(this.#forward.angleTo(toSun), halfDiagonal, halfDiagonal + 0.35)) * MathUtils.smoothstep(sunSize, 0.02, 0.07);
		let body = 0;
		if (position) {
			const toBody = this.#body.copy(position).sub(camera.position);
			if (toBody.length() < toSun.length()) {
				const size = Math.asin(Math.min(1, radius / toBody.length()));
				sun *= MathUtils.smoothstep(toBody.angleTo(toSun), size * 0.9, size * 1.1);
			}
			const coverage = radius / (toBody.length() * halfView);
			const litSide = (1 + Math.cos(toBody.negate().angleTo(this.#away.copy(position).negate()))) / 2;
			body = MathUtils.smoothstep(coverage, 0.03, 0.3) * MathUtils.lerp(0.55, 1, MathUtils.smoothstep(litSide, 0.1, 0.5));
		}
		glare.value = MathUtils.lerp(glare.value, Math.max(sun, body), ease);
	}
}
