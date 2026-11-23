import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MathUtils, type PerspectiveCamera, Vector3 } from 'three/webgpu';
import { ZoomPull } from '#helpers/zoomPull.js';

/** Rate of the exponential ease toward a wheel zoom goal, ~90% of the way in 0.25 s. */
export const ZOOM_EASE = 9;
/**
 * Zoom out asked past the widest view, as the natural log of the distance factor, that calls for the next wider view: about five wheel
 * notches, or a pinch closing by a third. One notch too many never leaves the system, and a pull stopped for `ZOOM_OUT_RESET_MS` starts over.
 */
const ZOOM_OUT_PULL = 0.4;
const ZOOM_OUT_RESET_MS = 600;

/**
 * The orbit controls of a scene's overview and what goes with them: the camera follows what it orbits, the wheel eases toward a distance goal
 * instead of jumping a whole step per notch, and zooming out past the widest view or pinching it adds up in `pull`.
 */
export class OrbitRig {
	readonly controls: OrbitControls;
	readonly pull = new ZoomPull(ZOOM_OUT_PULL, ZOOM_OUT_RESET_MS);
	readonly #camera: PerspectiveCamera;
	/** The follow step and the zoom offset of `follow`. */
	readonly #delta = new Vector3();
	readonly #offset = new Vector3();
	/** The touches of the overview: OrbitControls pinches and clamps the zoom by itself, these only measure a pinch past the widest view. */
	readonly #touches = new Map<number, { x: number; y: number }>();

	/** Wheel zoom eases toward this goal every frame instead of jumping a whole step per notch. */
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

	/** Moves the camera and its orbit target along with what it orbits, then eases a pending wheel zoom and lets the controls damp. */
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

	/** Hands the camera to the controls around a point, within a zoom range. `follow` then moves it along with the point. */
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

	/**
	 * Reads a touch move and returns the zoom out past the widest view it asks for, as the amount to add to `pull`: 0 within the range, null
	 * when it is no pinch or no clear change. A finger trembling a pixel apart is no zoom in: only a clear spread, or leaving the widest view,
	 * starts the pull over.
	 */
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

	/** Stops the controls and any pending wheel goal, at the start of a flight that moves the camera by itself. */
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

	/** Sets the wheel goal a factor of the distance away, within the zoom range, and returns the natural log of how far past that range the wheel asked. */
	wheel(factor: number) {
		const wanted = (this.#distanceGoal ?? this.#camera.position.distanceTo(this.controls.target)) * factor;
		this.#distanceGoal = MathUtils.clamp(wanted, this.controls.minDistance, this.controls.maxDistance);
		return Math.log(wanted / this.#distanceGoal);
	}
}
