import { type BufferAttribute, type BufferGeometry, Float32BufferAttribute, type InterleavedBufferAttribute, Vector3 } from 'three/webgpu';

/** How far a surface darkens another one, in the ship's own length (1 for the whole ship). */
const REACH = 0.06;
/** Occlusion that makes a vertex fully dark: a vertex in the corner of two walls gets about a fifth of it. */
const FULL = 0.22;
/** Cells per `REACH` in the grid that finds the neighbours: finer cells hold fewer triangles that turn out too far (2 is 40% fewer than 1). */
const SPLIT = 2;

interface Triangles {
	areas: number[];
	centres: number[];
	normals: number[];
}

const [a, b, c, ab, ac] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];

/** Adds the area, the centre and the unit normal of each triangle of a geometry. */
const collect = ({ attributes, index }: BufferGeometry, { areas, centres, normals }: Triangles) => {
	for (let t = 0; t < index!.count; t += 3) {
		a.fromBufferAttribute(attributes.position, index!.getX(t));
		b.fromBufferAttribute(attributes.position, index!.getX(t + 1));
		c.fromBufferAttribute(attributes.position, index!.getX(t + 2));
		const cross = ab.subVectors(b, a).cross(ac.subVectors(c, a));
		const area = cross.length() / 2;
		if (area < 1e-9) continue;
		areas.push(area);
		cross.divideScalar(2 * area);
		normals.push(cross.x, cross.y, cross.z);
		a.add(b).add(c).divideScalar(3);
		centres.push(a.x, a.y, a.z);
	}
};

/**
 * Surfaces that darken one another. Every triangle within `REACH` of a vertex that lies above the vertex's tangent plane adds the share
 * of the vertex's view it covers (the form factor of a small patch, area x cosines / pi d^2), fading out at `REACH`. A triangle counts from
 * either side: a vertex of a part's end that sits inside the part it meets sees that part's inner walls, so it is dark, and the dark runs
 * out across the triangles that cross the contact, which makes the contact itself darker than the open surface next to it. The patch is
 * taken at the triangle's centre, so the triangles have to stay smaller than their distance to what they darken: the model keeps its
 * vertices a `REACH` or less apart.
 *
 * The triangles are sorted into a grid over the model, stored flat with the z cell varying fastest: the cells around a vertex are
 * `2 * SPLIT + 1` runs, each one a single range of the arrays. The work grows with the number of vertices, not with the number of pairs.
 */
class Casters {
	readonly #areas: Float64Array;
	readonly #centres: Float64Array;
	readonly #dims: readonly [number, number, number];
	readonly #min = new Vector3();
	readonly #normals: Float64Array;
	/** Index of the first triangle of each cell in the sorted arrays, and one past the last at the end. */
	readonly #starts: Int32Array;

	constructor({ areas: patchAreas, centres: patchCentres, normals: patchNormals }: Triangles) {
		const [areas, centres, normals] = [Float64Array.from(patchAreas), Float64Array.from(patchCentres), Float64Array.from(patchNormals)];
		const count = areas.length;
		const [low, high] = [new Vector3(Infinity, Infinity, Infinity), new Vector3(-Infinity, -Infinity, -Infinity)];
		for (let i = 0; i < count; i++) {
			a.fromArray(centres, 3 * i);
			low.min(a);
			high.max(a);
		}
		this.#min.copy(low);
		this.#dims = [high.x - low.x, high.y - low.y, high.z - low.z].map(extent => Math.floor((extent * SPLIT) / REACH) + 1) as [number, number, number];
		const cells = new Int32Array(count);
		this.#starts = new Int32Array(this.#dims[0] * this.#dims[1] * this.#dims[2] + 1);
		for (let i = 0; i < count; i++) {
			cells[i] = this.#cell(centres[3 * i], centres[3 * i + 1], centres[3 * i + 2]);
			this.#starts[cells[i] + 1]++;
		}
		for (let i = 1; i < this.#starts.length; i++) this.#starts[i] += this.#starts[i - 1];
		const next = this.#starts.slice(0, -1);
		[this.#areas, this.#centres, this.#normals] = [new Float64Array(count), new Float64Array(3 * count), new Float64Array(3 * count)];
		for (let i = 0; i < count; i++) {
			const slot = next[cells[i]]++;
			this.#areas[slot] = areas[i];
			for (let k = 0; k < 3; k++) {
				this.#centres[3 * slot + k] = centres[3 * i + k];
				this.#normals[3 * slot + k] = normals[3 * i + k];
			}
		}
	}

	/** Index of the cell of a point, a point outside the grid takes the closest cell. */
	#cell(x: number, y: number, z: number) {
		const [nx, ny, nz] = this.#dims;
		const scale = SPLIT / REACH;
		const cx = Math.min(nx - 1, Math.max(0, Math.floor((x - this.#min.x) * scale)));
		const cy = Math.min(ny - 1, Math.max(0, Math.floor((y - this.#min.y) * scale)));
		const cz = Math.min(nz - 1, Math.max(0, Math.floor((z - this.#min.z) * scale)));
		return (cx * ny + cy) * nz + cz;
	}

	/** From 0 (open) to 1 (fully covered) at a point of a surface facing `normal`. */
	darkness(point: Vector3, normal: Vector3) {
		const [areas, centres, normals, starts] = [this.#areas, this.#centres, this.#normals, this.#starts];
		const [, ny, nz] = this.#dims;
		const [px, py, pz, nx, ny_, nz_] = [point.x, point.y, point.z, normal.x, normal.y, normal.z];
		const home = this.#cell(px, py, pz);
		const cz = home % nz;
		const [from, to] = [Math.max(0, cz - SPLIT), Math.min(nz - 1, cz + SPLIT)];
		let covered = 0;
		for (let x = -SPLIT; x <= SPLIT; x++)
			for (let y = -SPLIT; y <= SPLIT; y++) {
				const row = home - cz + (x * ny + y) * nz;
				if (row < 0 || row >= starts.length - 1) continue;
				for (let id = starts[row + from]; id < starts[row + to + 1]; id++) {
					const dx = centres[3 * id] - px;
					const dy = centres[3 * id + 1] - py;
					const dz = centres[3 * id + 2] - pz;
					const squared = dx * dx + dy * dy + dz * dz;
					if (squared > REACH * REACH || squared < 1e-12) continue;
					const distance = Math.sqrt(squared);
					const seen = (nx * dx + ny_ * dy + nz_ * dz) / distance;
					if (seen <= 0) continue;
					const facing = Math.abs(normals[3 * id] * dx + normals[3 * id + 1] * dy + normals[3 * id + 2] * dz) / distance;
					const fade = 1 - distance / REACH;
					covered += ((areas[id] * seen * facing) / (Math.PI * squared + areas[id])) * fade * fade;
				}
			}
		return Math.min(1, covered / FULL);
	}
}

type Done = (index: number, occlusion: BufferAttribute | InterleavedBufferAttribute) => void;

/** The occlusion of a geometry before its bake: 1 everywhere, nothing darkened. */
export const unoccluded = (geometry: BufferGeometry) => new Float32BufferAttribute(new Float32Array(geometry.attributes.position.count).fill(1), 1);

const bits = ({ array }: BufferAttribute | InterleavedBufferAttribute) => new Int32Array((array as Float32Array).buffer, array.byteOffset, array.length);

/**
 * For each vertex, the first vertex with the same position and normal, which has the same occlusion: they come from the faces of a
 * part that share a corner and from the seams of its lathes, about a third of them.
 */
const twins = (position: BufferAttribute | InterleavedBufferAttribute, normal: BufferAttribute | InterleavedBufferAttribute) => {
	const [p, n] = [bits(position), bits(normal)];
	const size = 2 ** Math.ceil(Math.log2(2 * position.count));
	const slots = new Int32Array(size).fill(-1);
	const twin = new Int32Array(position.count);
	const same = (a: number, b: number) => p[3 * a] === p[3 * b] && p[3 * a + 1] === p[3 * b + 1] && p[3 * a + 2] === p[3 * b + 2] && n[3 * a] === n[3 * b] && n[3 * a + 1] === n[3 * b + 1] && n[3 * a + 2] === n[3 * b + 2];
	for (let i = 0; i < position.count; i++) {
		let hash = 0;
		for (let k = 0; k < 3; k++) hash = Math.imul(Math.imul(hash ^ p[3 * i + k], 0x9e3779b1) ^ n[3 * i + k], 0x9e3779b1);
		let slot = (hash ^ (hash >>> 15)) & (size - 1);
		while (slots[slot] !== -1 && !same(slots[slot], i)) slot = (slot + 1) & (size - 1);
		if (slots[slot] === -1) slots[slot] = i;
		twin[i] = slots[slot];
	}
	return twin;
};

/**
 * Bakes the `occlusion` of a model: 1 for a vertex that sees the whole sky, toward 0 where other surfaces, its own part's or another
 * part's, crowd around it. Every geometry of the model casts, the `targets` (indexed, with positions and normals, and an `occlusion`
 * attribute to fill, see `unoccluded`) receive. The geometries need vertices where the occlusion changes, near a contact, which is up
 * to the model to provide. `step` works for a time budget, target after target, and a target's `done` is called once it is finished,
 * so a model can show its first parts baked while the others wait, and the work never takes more than a slice of a frame.
 * @example const bake = new OcclusionBake(geometries, geometries, (index, occlusion) => (occlusion.needsUpdate = true)); while (!bake.step(2));
 */
export class OcclusionBake {
	#casters: Casters | null = null;
	#collected = 0;
	readonly #done: Done;
	readonly #everything: readonly BufferGeometry[];
	readonly #normal = new Vector3();
	readonly #point = new Vector3();
	#target = 0;
	readonly #targets: readonly BufferGeometry[];
	readonly #triangles: Triangles = { areas: [], centres: [], normals: [] };
	#twin: Int32Array | null = null;
	#vertex = 0;

	constructor(everything: readonly BufferGeometry[], targets: readonly BufferGeometry[], done: Done) {
		[this.#everything, this.#targets, this.#done] = [everything, targets, done];
	}

	/** Works for about `budgetMs`, at least a few vertices. Returns whether every target is done. */
	step(budgetMs: number) {
		const end = performance.now() + budgetMs;
		while (!this.#casters) {
			collect(this.#everything[this.#collected++], this.#triangles);
			if (this.#collected === this.#everything.length) this.#casters = new Casters(this.#triangles);
			if (performance.now() >= end) return false;
		}
		let worked = 0;
		while (this.#target < this.#targets.length) {
			const { normal, occlusion, position } = this.#targets[this.#target].attributes;
			const twin = (this.#twin ??= twins(position, normal));
			const values = occlusion.array as Float32Array;
			for (; this.#vertex < position.count; this.#vertex++) {
				const i = this.#vertex;
				values[i] = twin[i] < i ? values[twin[i]] : 1 - this.#casters.darkness(this.#point.fromBufferAttribute(position, i), this.#normal.fromBufferAttribute(normal, i).normalize());
				if ((++worked & 15) === 0 && performance.now() >= end) {
					this.#vertex++;
					return false;
				}
			}
			this.#done(this.#target++, occlusion);
			this.#vertex = 0;
			this.#twin = null;
		}
		return true;
	}
}

/** Bakes the occlusion of a whole model at once, each geometry gets a new `occlusion` attribute. */
export const occlude = (geometries: readonly BufferGeometry[]) => {
	for (const geometry of geometries) geometry.setAttribute('occlusion', unoccluded(geometry));
	new OcclusionBake(geometries, geometries, () => {}).step(Infinity);
};
