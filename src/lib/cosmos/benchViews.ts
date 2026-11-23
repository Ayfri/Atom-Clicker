import { type PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { BenchScenario } from './CosmosBench.js';
import type { SolarSystem } from './solarSystem.js';
import { EARTH_ORBIT, GALAXY_CORE, ORIGIN, SKY_DISTANCE } from './space.js';

/** The sky clock every benchmark view is drawn at, so each variant renders the exact same frame. */
export const BENCH_TIME = 100;

/** The camera's pose and range, and a function that puts them back. */
export function saveCamera(camera: PerspectiveCamera) {
	const { far, fov } = camera;
	const position = camera.position.clone();
	const quaternion = camera.quaternion.clone();
	return () => {
		Object.assign(camera, { far, fov });
		camera.position.copy(position);
		camera.quaternion.copy(quaternion);
		camera.updateProjectionMatrix();
	};
}

/** Puts the camera on a fixed view, the bodies must already be placed at `BENCH_TIME`. `observer` is the eyepiece's position beside the Earth. */
export function frameBenchView(scenario: BenchScenario, camera: PerspectiveCamera, solar: SolarSystem, observer: () => Vector3) {
	const views: Record<BenchScenario, () => [Vector3, Vector3]> = {
		home: () => [solar.overviewPosition(), solar.earth.position],
		jupiter: () => [solar.viewpoint('jupiter'), solar.positionOf('jupiter')!],
		saturn: () => [solar.viewpoint('saturn'), solar.positionOf('saturn')!],
		sky: () => [observer().clone(), observer().add(GALAXY_CORE)],
		sun: () => [solar.viewpoint('sun'), ORIGIN],
		system: () => [new Vector3(0, 1600, 2600), ORIGIN],
	};
	const [position, look] = views[scenario]();
	camera.fov = 50;
	camera.far = 4 * EARTH_ORBIT * 9.6 + SKY_DISTANCE;
	camera.position.copy(position);
	camera.lookAt(look);
	camera.updateProjectionMatrix();
}
