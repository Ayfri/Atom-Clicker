import { MathUtils, type PerspectiveCamera, Vector3 } from 'three/webgpu';
import { projectAhead } from './picking.js';

/** Center and drawn radius of the followed body in CSS px of the canvas, a radius of 0 while it is behind the camera. */
type OnMove = (x: number, y: number, radius: number) => void;

/** A move under this many px writes nothing, so a still view costs no style work. */
const MIN_MOVE = 0.25;

/** Pins one HUD element to a body of the scene: the HUD says which body, the scene reports where it is drawn after each render. */
export class ScreenTrack<Id> {
	/** Null while nothing is pinned. */
	id: Id | null = null;

	#last = { radius: NaN, x: NaN, y: NaN };
	#onMove: OnMove | null = null;
	readonly #projected = new Vector3();

	/** Returns its release, which leaves alone an element that took over since. */
	follow(id: Id, onMove: OnMove) {
		this.id = id;
		this.#onMove = onMove;
		this.#last.radius = NaN;
		return () => {
			if (this.#onMove !== onMove) return;
			this.id = null;
			this.#onMove = null;
		};
	}

	update(position: Vector3, size: number, camera: PerspectiveCamera, width: number, height: number) {
		const last = this.#last;
		let { x, y } = last;
		let radius = 0;
		if (projectAhead(position, camera, this.#projected)) {
			x = ((this.#projected.x + 1) / 2) * width;
			y = ((1 - this.#projected.y) / 2) * height;
			radius = ((size / (position.distanceTo(camera.position) * Math.tan(MathUtils.degToRad(camera.fov) / 2))) * height) / 2;
		}
		if (Math.abs(x - last.x) < MIN_MOVE && Math.abs(y - last.y) < MIN_MOVE && Math.abs(radius - last.radius) < MIN_MOVE) return;
		if (radius === 0 && last.radius === 0) return;
		last.radius = radius;
		last.x = x;
		last.y = y;
		this.#onMove?.(x, y, radius);
	}
}
