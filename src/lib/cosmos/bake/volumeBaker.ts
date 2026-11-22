import { type BufferGeometry, Triangle, Vector3 } from 'three/webgpu';
import { C_SPAN, C_ZERO, HEADER_BYTES, MAGIC, type ShipVolume, VERSION } from '../volumeFormat.js';
import { Bvh, type Hit } from './Bvh.js';

export interface BakeOptions {
	/** Reach of the broad shading, in ship lengths: surfaces farther than this never darken a voxel. */
	broad: number;
	/** Reach of the contact shading. */
	contact: number;
	/** Share of the darkening a surface at distance 0 gets from the contact term, the broad term gets the rest. */
	contactShare: number;
	/** Rays per voxel. */
	directions: number;
	/** Empty voxels around the model. */
	margin: number;
	/** Distance to a surface, in voxels, up to which a voxel is computed: the shader reads a voxel and its neighbours around a point one voxel off the surface. */
	near: number;
	/** Edge of a voxel, in ship lengths. */
	voxel: number;
}

export const DEFAULT_OPTIONS: BakeOptions = { broad: 0.45, contact: 0.06, contactShare: 0.5, directions: 128, margin: 4, near: 2.5, voxel: 0.02 };

/** A voxel is solid when more than this share of its rays leave through the back of a triangle. */
const SOLID_SHARE = 0.5;
/** What a voxel is while baking: not computed (far from every surface), computed, inside a solid, inside a solid and filled from its neighbours. */
const [UNSET, COMPUTED, SOLID, FILLED] = [0, 1, 2, 3];

/** The triangles of indexed geometries, 9 numbers each. */
export const trianglesOf = (geometries: readonly BufferGeometry[]) => {
	const triangles: number[] = [];
	for (const { attributes, index } of geometries) {
		for (let i = 0; i < index!.count; i++) {
			const vertex = index!.getX(i);
			triangles.push(attributes.position.getX(vertex), attributes.position.getY(vertex), attributes.position.getZ(vertex));
		}
	}
	return Float64Array.from(triangles);
};

/** `count` directions spread evenly over the whole sphere, the same for every voxel so neighbours never differ by noise. */
const fibonacci = (count: number) =>
	Float64Array.from(
		Array.from({ length: count }, (_, i) => {
			const z = 1 - (2 * i + 1) / count;
			const ring = Math.sqrt(1 - z * z);
			const angle = i * Math.PI * (3 - Math.sqrt(5));
			return [ring * Math.cos(angle), ring * Math.sin(angle), z];
		}).flat(),
	);

/**
 * Bakes the ambient occlusion of a rigid model into a regular grid. Each voxel casts the same fixed set of rays against the triangles and
 * stores two numbers for the visibility `V` of the sphere around it: `c0`, its mean, and the vector `c = 2 * mean(V * direction)`. Then
 * `c0 + dot(c, n)` is the visibility seen from a surface facing `n`, convolved with the cosine lobe (the first two spherical harmonics), so two
 * faces of different normals in the same voxel each get their own value. A ray that hits a surface at distance `d` removes
 * `contactShare * (1 - d / contact)^2 + (1 - contactShare) * (1 - d / broad)` of its visibility (the tight term is squared, the broad one fades
 * linearly: squared, it is too faint to read as shading across a crowded area), so the contact darkening is tight and the broad one reaches far.
 *
 * Only the voxels within `near` voxels of a triangle are computed, every other one holds "unoccluded". A voxel inside a solid part sees only
 * back faces and would bleed black onto the surface through the filtering, so its value comes from the voxels around it, repeated until it is filled.
 */
export const bakeVolume = (triangles: Float64Array, options: BakeOptions = DEFAULT_OPTIONS, log: (message: string) => void = () => {}): Omit<ShipVolume, 'hash'> => {
	const { broad, contact, contactShare, directions, margin, near, voxel } = options;
	const [low, high] = [new Vector3(Infinity, Infinity, Infinity), new Vector3(-Infinity, -Infinity, -Infinity)];
	for (let i = 0; i < triangles.length; i += 3) {
		low.min(new Vector3(triangles[i], triangles[i + 1], triangles[i + 2]));
		high.max(new Vector3(triangles[i], triangles[i + 1], triangles[i + 2]));
	}
	const min = low.clone().subScalar(margin * voxel);
	const dims = [high.x - min.x, high.y - min.y, high.z - min.z].map(extent => Math.ceil(extent / voxel) + margin) as [number, number, number];
	const [nx, ny, nz] = dims;
	const total = nx * ny * nz;

	const state = new Uint8Array(total).fill(UNSET);
	const triangle = new Triangle();
	const [closest, center] = [new Vector3(), new Vector3()];
	const clamp = (value: number, size: number) => Math.min(size - 1, Math.max(0, value));
	for (let t = 0; t < triangles.length; t += 9) {
		triangle.a.fromArray(triangles, t);
		triangle.b.fromArray(triangles, t + 3);
		triangle.c.fromArray(triangles, t + 6);
		const [from, to] = [[0, 0, 0], [0, 0, 0]];
		for (let k = 0; k < 3; k++) {
			const values = [triangles[t + k], triangles[t + 3 + k], triangles[t + 6 + k]];
			from[k] = Math.floor((Math.min(...values) - near * voxel - min.getComponent(k)) / voxel);
			to[k] = Math.ceil((Math.max(...values) + near * voxel - min.getComponent(k)) / voxel);
		}
		for (let z = clamp(from[2], nz); z <= clamp(to[2], nz); z++)
			for (let y = clamp(from[1], ny); y <= clamp(to[1], ny); y++)
				for (let x = clamp(from[0], nx); x <= clamp(to[0], nx); x++) {
					const index = x + nx * (y + ny * z);
					if (state[index] === COMPUTED) continue;
					center.set(min.x + (x + 0.5) * voxel, min.y + (y + 0.5) * voxel, min.z + (z + 0.5) * voxel);
					if (triangle.closestPointToPoint(center, closest).distanceTo(center) <= near * voxel) state[index] = COMPUTED;
				}
	}

	const bvh = new Bvh(triangles);
	const rays = fibonacci(directions);
	const [c0s, cs] = [new Float32Array(total), new Float32Array(3 * total)];
	const hit: Hit = { back: false, distance: Infinity };
	const started = performance.now();
	let computed = 0;
	for (let z = 0; z < nz; z++)
		for (let y = 0; y < ny; y++)
			for (let x = 0; x < nx; x++) {
				const index = x + nx * (y + ny * z);
				if (state[index] !== COMPUTED) continue;
				const [ox, oy, oz] = [min.x + (x + 0.5) * voxel, min.y + (y + 0.5) * voxel, min.z + (z + 0.5) * voxel];
				let [sum, sx, sy, sz, backs] = [0, 0, 0, 0, 0];
				for (let r = 0; r < rays.length; r += 3) {
					bvh.trace(ox, oy, oz, rays[r], rays[r + 1], rays[r + 2], broad, hit);
					const covered = hit.distance === Infinity ? 0 : contactShare * Math.max(0, 1 - hit.distance / contact) ** 2 + (1 - contactShare) * (1 - hit.distance / broad);
					const visible = 1 - covered;
					sum += visible;
					sx += visible * rays[r];
					sy += visible * rays[r + 1];
					sz += visible * rays[r + 2];
					if (hit.back) backs++;
				}
				c0s[index] = sum / directions;
				cs.set([(2 * sx) / directions, (2 * sy) / directions, (2 * sz) / directions], 3 * index);
				if (backs > SOLID_SHARE * directions) state[index] = SOLID;
				computed++;
			}
	log(`${computed} of ${total} voxels computed in ${((performance.now() - started) / 1000).toFixed(1)} s`);

	for (let pass = 1; ; pass++) {
		const filled: number[] = [];
		for (let z = 0; z < nz; z++)
			for (let y = 0; y < ny; y++)
				for (let x = 0; x < nx; x++) {
					const index = x + nx * (y + ny * z);
					if (state[index] !== SOLID) continue;
					let [weight, c0, cx, cy, cz] = [0, 0, 0, 0, 0];
					for (let dz = -1; dz <= 1; dz++)
						for (let dy = -1; dy <= 1; dy++)
							for (let dx = -1; dx <= 1; dx++) {
								const [px, py, pz] = [x + dx, y + dy, z + dz];
								if (px < 0 || py < 0 || pz < 0 || px >= nx || py >= ny || pz >= nz) continue;
								const neighbour = px + nx * (py + ny * pz);
								if (state[neighbour] !== COMPUTED && state[neighbour] !== FILLED) continue;
								const share = 1 / Math.hypot(dx, dy, dz);
								weight += share;
								c0 += share * c0s[neighbour];
								cx += share * cs[3 * neighbour];
								cy += share * cs[3 * neighbour + 1];
								cz += share * cs[3 * neighbour + 2];
							}
					if (weight === 0) continue;
					[c0s[index], cs[3 * index], cs[3 * index + 1], cs[3 * index + 2]] = [c0 / weight, cx / weight, cy / weight, cz / weight];
					filled.push(index);
				}
		for (const index of filled) state[index] = FILLED;
		log(`dilation pass ${pass}: ${filled.length} solid voxels filled`);
		if (filled.length === 0) break;
	}

	const voxels = new Uint8Array(4 * total);
	for (let index = 0; index < total; index++) {
		const unoccluded = state[index] === UNSET || state[index] === SOLID;
		const bytes = unoccluded ?[C_ZERO, C_ZERO, C_ZERO, 255] : [...[0, 1, 2].map(k => C_ZERO + C_SPAN * cs[3 * index + k]), 255 * c0s[index]];
		voxels.set(
			bytes.map((byte, k) => Math.min(255, Math.max(k < 3 ? 1 : 0, Math.round(byte)))),
			4 * index,
		);
	}
	return { dims, min: [min.x, min.y, min.z], voxel, voxels };
};

/** The bytes of `ship_occlusion.bin` before compression, see `readVolume`. */
export const writeVolume = ({ dims, hash, min, voxel, voxels }: ShipVolume) => {
	const bytes = new Uint8Array(HEADER_BYTES + voxels.length);
	const view = new DataView(bytes.buffer);
	view.setUint32(0, MAGIC, true);
	view.setUint16(4, VERSION, true);
	dims.forEach((size, k) => view.setUint32(8 + 4 * k, size, true));
	min.forEach((corner, k) => view.setFloat32(20 + 4 * k, corner, true));
	view.setFloat32(32, voxel, true);
	view.setUint32(36, hash, true);
	bytes.set(voxels, HEADER_BYTES);
	return bytes;
};
