import type { WebGPURenderer } from 'three/webgpu';

/**
 * `setAnimationLoop(null)` only drops the callback: three's internal loop, started by any render, keeps requesting a frame every vsync
 * (checked on r187), which a scene paused behind a modal must not cost. Its `stop()` isn't typed, `setAnimationLoop(frame)` restarts it.
 */
export function stopLoop(renderer: WebGPURenderer) {
	void renderer.setAnimationLoop(null);
	(renderer as unknown as { _animation: { stop(): void } })._animation.stop();
}
