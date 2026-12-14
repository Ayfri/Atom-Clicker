import { type BufferGeometry, Data3DTexture, LinearFilter } from 'three/webgpu';

export const VOLUME_FILE = '/cosmos/ship_occlusion.bin';
export const HEADER_BYTES = 40;
/** `SHAO` read as a little endian integer. */
export const MAGIC = 0x4f414853;
export const VERSION = 1;
/** A byte of the vector part `c` is `128 + 254 * c`: 128 is exactly 0, the ends are -0.5 and 0.5. */
export const C_ZERO = 128;
export const C_SPAN = 254;

export interface ShipVolume {
	dims: readonly [x: number, y: number, z: number];
	/** `geometryHash` of the baked model. */
	hash: number;
	/** Grid corner, in ship space. */
	min: readonly [x: number, y: number, z: number];
	voxel: number;
	/** Per voxel, x varying fastest then y then z: `c` in R, G, B and `c0` in A, so the occlusion facing `n` is `c0 + dot(c, n)`. */
	voxels: Uint8Array<ArrayBuffer>;
}

/**
 * Reads an inflated `ship_occlusion.bin`, null when it is not a volume of this version. Header, little endian: magic (u32), version (u16),
 * 2 spare bytes, the three dimensions (u32), the corner `min` (3 x f32), the voxel edge (f32), the model hash (u32), then the voxels.
 */
export const readVolume = (bytes: Uint8Array<ArrayBuffer>): ShipVolume | null => {
	if (bytes.byteLength < HEADER_BYTES) return null;
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (view.getUint32(0, true) !== MAGIC || view.getUint16(4, true) !== VERSION) return null;
	const dims = [view.getUint32(8, true), view.getUint32(12, true), view.getUint32(16, true)] as const;
	if (bytes.byteLength !== HEADER_BYTES + 4 * dims[0] * dims[1] * dims[2]) return null;
	return {
		dims,
		hash: view.getUint32(36, true),
		min: [view.getFloat32(20, true), view.getFloat32(24, true), view.getFloat32(28, true)],
		voxel: view.getFloat32(32, true),
		voxels: bytes.subarray(HEADER_BYTES),
	};
};

/** Linear filtering, on the placeholder too: the sampler must stay the same when the volume replaces it. */
export const volumeTexture = (voxels: Uint8Array<ArrayBuffer>, [x, y, z]: readonly [number, number, number]) => {
	const texture = new Data3DTexture(voxels, x, y, z);
	texture.magFilter = texture.minFilter = LinearFilter;
	texture.needsUpdate = true;
	return texture;
};

/** Hash of the positions, rounded to 1e-5 so engines that differ in the last bit of a `sin` agree. */
export const geometryHash = (geometries: readonly BufferGeometry[]) => {
	let hash = 0x811c9dc5;
	for (const { attributes } of geometries) {
		const { array } = attributes.position;
		for (let i = 0; i < array.length; i++) hash = Math.imul(hash ^ Math.round(array[i] * 1e5), 0x01000193);
	}
	return hash >>> 0;
};
