import type { WebGPURenderer } from 'three/webgpu';

/**
 * `setAnimationLoop(null)` leaves three's internal loop requesting a frame every vsync (r187), so its private `stop()`
 * is called too. Revisit on a three upgrade.
 */
export function stopLoop(renderer: WebGPURenderer) {
	void renderer.setAnimationLoop(null);
	(renderer as unknown as { _animation: { stop(): void } })._animation.stop();
}
