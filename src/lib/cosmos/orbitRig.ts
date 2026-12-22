import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MathUtils, type PerspectiveCamera, Vector3 } from 'three/webgpu';
import { ZoomPull } from '#helpers/zoomPull.js';

/** Rate of the exponential ease toward a wheel zoom goal, ~90% of the way in 0.25 s. */
export const ZOOM_EASE = 9;
/** Log of the distance factor asked past the widest view that opens the next wider one (~5 wheel notches). A pull idle for `ZOOM_OUT_RESET_MS` starts over. */
const ZOOM_OUT_PULL = 0.4;
const ZOOM_OUT_RESET_MS = 600;

/** The orbit controls of an overview: the camera follows what it orbits, the wheel eases toward a distance goal instead of jumping a step per notch, zooming past the widest view adds up in `pull`. */
export class OrbitRig {
	readonly controls: OrbitControls;
	readonly pull = new ZoomPull(ZOOM_OUT_PULL, ZOOM_OUT_RESET_MS);
	readonly #camera: PerspectiveCamera;
	readonly #delta = new Vector3();
	readonly #offset = new Vector3();
	/** OrbitControls pinches by itself, these only measure a pinch past the widest view. */
	readonly #touches = new Map<number, { x: number; y: number }>();

	#distanceGoal: number | null = null;
	#lastFocus = new Vector3();

	constructor(camera: PerspectiveCamera, canvas: HTMLCanvasElement) {
		this.#camera = camera;
		this.controls = new OrbitControls(camera, canvas);
		this.controls.enableDamping = true;
		this.controls.enablePan = false;
		this.controls.enabled = false;
	}

	dispose() {
		this.controls.dispose();
	}

	follow(focus: Vector3, dt: number) {
		const delta = this.#delta.copy(focus).sub(this.#lastFocus);
		this.#camera.position.add(delta);
		this.controls.target.add(delta);
		this.#lastFocus.copy(focus);
		if (this.#distanceGoal !== null) {
			const offset = this.#offset.copy(this.#camera.position).sub(this.controls.target);
			const distance = offset.length();
			const next = distance + (this.#distanceGoal - distance) * (1 - Math.exp(-dt * ZOOM_EASE));
			this.#camera.position.copy(this.controls.target).add(offset.setLength(next));
			if (Math.abs(this.#distanceGoal - next) < 1e-3) this.#distanceGoal = null;
		}
		this.controls.update();
	}

	hold(target: Vector3, minDistance: number, maxDistance: number) {
		this.#lastFocus.copy(target);
		this.controls.target.copy(target);
		this.controls.minDistance = minDistance;
		this.controls.maxDistance = maxDistance;
		this.controls.enabled = true;
		this.controls.update();
	}

	lift(pointerId: number) {
		this.#touches.delete(pointerId);
	}

	/** Returns the zoom out past the widest view a touch move asks for, to add to `pull` (0 within range, null when no pinch or no clear change: a trembling finger starts nothing over). */
	pinch(event: PointerEvent) {
		const touch = this.#touches.get(event.pointerId);
		if (!touch) return null;
		let amount: number | null = null;
		if (this.#touches.size === 2) {
			let other = touch;
			for (const [id, candidate] of this.#touches) if (id !== event.pointerId) other = candidate;
			const before = Math.hypot(touch.x - other.x, touch.y - other.y);
			const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
			const widest = this.#camera.position.distanceTo(this.controls.target) >= this.controls.maxDistance * 0.98;
			const step = Math.log(before / after);
			if (before > 0 && after > 0 && (!widest || step < -0.02 || step > 0)) amount = widest ? step : 0;
		}
		touch.x = event.clientX;
		touch.y = event.clientY;
		return amount;
	}

	release() {
		this.controls.enabled = false;
		this.stopZoom();
	}

	stopZoom() {
		this.#distanceGoal = null;
	}

	touch(event: PointerEvent) {
		this.#touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
	}

	/** Sets the distance goal and returns the log of how far past the zoom range the wheel asked. */
	wheel(factor: number) {
		const wanted = (this.#distanceGoal ?? this.#camera.position.distanceTo(this.controls.target)) * factor;
		this.#distanceGoal = MathUtils.clamp(wanted, this.controls.minDistance, this.controls.maxDistance);
		return Math.log(wanted / this.#distanceGoal);
	}
}
