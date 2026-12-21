import { browser } from '$app/env';
import type { BufferGeometry } from 'three/webgpu';
import { useOcclusionVolume } from './buildable.js';
import { geometryHash, readVolume, VOLUME_FILE } from './volumeFormat.js';

let loading: Promise<void> | undefined;

const fetchVolume = async () => {
	const response = await fetch(VOLUME_FILE);
	if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
	/** The file is gzip itself: a plain `.bin` is not guaranteed to be compressed in transit. */
	const bytes = new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
	const volume = readVolume(bytes);
	if (!volume) throw new Error('not a volume of this version');
	return volume;
};

/**
 * Fetches the ship's occlusion volume once per page. The ship reads "unoccluded" until it loads,
 * or for good if it fails (logs once) or was baked from another model.
 */
export const loadShipOcclusion = (geometries: readonly BufferGeometry[]) => {
	if (!browser) return;
	loading ??= fetchVolume().then(
		volume => {
			if (volume.hash === geometryHash(geometries)) useOcclusionVolume(volume);
			else console.warn('The occlusion volume was baked from another ship model, the ship is drawn unoccluded: run `bun bake:ship`.');
		},
		(error: unknown) => console.warn(`The ship's occlusion volume did not load, the ship is drawn unoccluded: ${error instanceof Error ? error.message : String(error)}`),
	);
};
