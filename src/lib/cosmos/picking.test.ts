import { expect, test } from 'bun:test';
import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { projectAhead, screenPoint } from './picking.js';

/** A camera at the origin looking down -z, with the depth range the scene's reversed depth buffer gives it. */
const cameraWith = (reversed: boolean) => {
	const camera = new PerspectiveCamera(50, 1, 0.05, 1e6);
	(camera as unknown as { _reversedDepth: boolean })._reversedDepth = reversed;
	camera.updateProjectionMatrix();
	camera.updateMatrixWorld();
	return camera;
};

test.each([false, true])('a point behind the camera is never projected, reversed depth %p', reversed => {
	const camera = cameraWith(reversed);
	const out = new Vector3();
	expect(projectAhead(new Vector3(1, 1, -10), camera, out)).toBe(true);
	expect(projectAhead(new Vector3(1, 1, 10), camera, out)).toBe(false);
	expect(screenPoint(new Vector3(0, 0, 10), camera, 400, 400, out)).toBeNull();
	expect(screenPoint(new Vector3(0, 0, -10), camera, 400, 400, out)).toEqual({ x: 200, y: 200 });
});
