import { MathUtils, type PerspectiveCamera, Vector3 } from 'three/webgpu';
import { UP } from './space.js';

/** The canvas's place on the page, in client px. */
export type Rect = Pick<DOMRect, 'height' | 'left' | 'top' | 'width'>;

/** Screen radius, in CSS px, under which a body still counts as tapped, so far planets stay easy to pick. */
export const PICK_RADIUS = 18;
/** Screen radius, in CSS px, around the ship's center that counts as a tap on the ship: a fingertip on a ship a few px wide. */
export const SHIP_PICK_RADIUS = 28;

const ALONG = new Vector3();

/**
 * Tested in view space because the reversed depth buffer (`sceneStage.svelte.ts`) maps a point behind the camera to a negative NDC z,
 * which a `z > 1` test lets through, mirrored on screen.
 */
export const behindCamera = (position: Vector3, camera: PerspectiveCamera, scratch: Vector3) => scratch.copy(position).applyMatrix4(camera.matrixWorldInverse).z >= 0;

/** `Vector3.project` into `out`, false for a point behind the camera. */
export function projectAhead(position: Vector3, camera: PerspectiveCamera, out: Vector3) {
	if (behindCamera(position, camera, out)) return false;
	out.applyMatrix4(camera.projectionMatrix);
	return true;
}

/** Drawn radius in CSS px of a sphere at a client point when it is hit (at least `minPx`), -1 on a miss or behind the camera. */
export function hitSize(position: Vector3, radius: number, minPx: number, camera: PerspectiveCamera, rect: Rect, x: number, y: number, scratch: Vector3) {
	if (!projectAhead(position, camera, scratch)) return -1;
	const projected = scratch;
	const drawn = (radius / (position.distanceTo(camera.position) * Math.tan(MathUtils.degToRad(camera.fov) / 2))) * (rect.height / 2);
	const size = Math.max(minPx, drawn);
	const dx = x - rect.left - rect.width / 2 - (projected.x * rect.width) / 2;
	const dy = y - rect.top - rect.height / 2 + (projected.y * rect.height) / 2;
	return Math.hypot(dx, dy) <= size ? size : -1;
}

/** Lit-side close-up of a sphere of radius `size`: from the star's side (`fromStar`, a unit vector), a little to the side and above. */
export function litSideView(position: Vector3, fromStar: Vector3, size: number, out: Vector3) {
	ALONG.crossVectors(UP, fromStar).normalize();
	return out.copy(position).addScaledVector(fromStar, -5.6 * size).addScaledVector(ALONG, 2.8 * size).addScaledVector(UP, 1.4 * size);
}

/** Canvas position of a point, null behind the camera or past 95% of the view's edge. */
export function screenPoint(position: Vector3, camera: PerspectiveCamera, width: number, height: number, scratch: Vector3) {
	if (!projectAhead(position, camera, scratch)) return null;
	const projected = scratch;
	if (Math.abs(projected.x) > 0.95 || Math.abs(projected.y) > 0.95) return null;
	return { x: ((projected.x + 1) / 2) * width, y: ((1 - projected.y) / 2) * height };
}
