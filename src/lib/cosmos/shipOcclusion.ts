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
 * Fetches the ship's occlusion volume once per page and hands it to the shader, the parts read "unoccluded" until it arrives and for good if
 * it fails (no `DecompressionStream`, network error, wrong header), which logs once. A volume baked from another model than the one in the
 * page is refused too, it would shade the wrong places: a tab of an older build can fetch the file of a newer ship, and in development
 * `bake:ship` has to run again after a change to the model.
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
