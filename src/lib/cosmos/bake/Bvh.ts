/** Triangles are stored 9 numbers each: a corner, then the two edges leaving it. */
const STRIDE = 9;
const LEAF_SIZE = 4;

/** Closest hit of a ray: `distance` along it, or Infinity for a miss, and whether the ray came out of the back of the triangle. */
export interface Hit {
	back: boolean;
	distance: number;
}

/**
 * Bounding volume hierarchy over triangles for the baker's rays, split at the median of the longest axis of the centroids. `triangles` holds
 * three corners per triangle (9 numbers), in the winding that makes the front face.
 */
export class Bvh {
	/** Per node: the box (min x, y, z then max x, y, z). */
	readonly #boxes: Float64Array;
	/** Per node: the first triangle of a leaf, or the second child of an inner node (the first child follows the node itself). */
	readonly #links: Int32Array;
	/** Per node: how many triangles a leaf holds, 0 for an inner node. */
	readonly #counts: Int32Array;
	readonly #corners: Float64Array;
	readonly #stack = new Int32Array(128);
	#nodes = 0;

	constructor(triangles: ArrayLike<number>) {
		const count = triangles.length / STRIDE;
		const centroids = new Float64Array(count * 3);
		for (let t = 0; t < count; t++) {
			for (let k = 0; k < 3; k++) {
				const [a, b, c] = [triangles[t * STRIDE + k], triangles[t * STRIDE + 3 + k], triangles[t * STRIDE + 6 + k]];
				centroids[t * 3 + k] = (a + b + c) / 3;
			}
		}
		const order = Int32Array.from({ length: count }, (_, i) => i);
		this.#boxes = new Float64Array(6 * 2 * count);
		this.#links = new Int32Array(2 * count);
		this.#counts = new Int32Array(2 * count);
		this.#build(triangles, centroids, order, 0, count);
		const sorted = new Float64Array(count * STRIDE);
		order.forEach((source, slot) => {
			for (let k = 0; k < 3; k++) {
				sorted[slot * STRIDE + k] = triangles[source * STRIDE + k];
				sorted[slot * STRIDE + 3 + k] = triangles[source * STRIDE + 3 + k] - triangles[source * STRIDE + k];
				sorted[slot * STRIDE + 6 + k] = triangles[source * STRIDE + 6 + k] - triangles[source * STRIDE + k];
			}
		});
		this.#corners = sorted;
	}

	#build(triangles: ArrayLike<number>, centroids: Float64Array, order: Int32Array, from: number, to: number): number {
		const node = this.#nodes++;
		const box = this.#boxes.subarray(6 * node, 6 * node + 6);
		box.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
		const spread = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
		for (let i = from; i < to; i++) {
			const t = order[i];
			for (let corner = 0; corner < 3; corner++)
				for (let k = 0; k < 3; k++) {
					const value = triangles[t * STRIDE + 3 * corner + k];
					box[k] = Math.min(box[k], value);
					box[3 + k] = Math.max(box[3 + k], value);
				}
			for (let k = 0; k < 3; k++) {
				spread[k] = Math.min(spread[k], centroids[t * 3 + k]);
				spread[3 + k] = Math.max(spread[3 + k], centroids[t * 3 + k]);
			}
		}
		if (to - from <= LEAF_SIZE) {
			this.#links[node] = from;
			this.#counts[node] = to - from;
			return node;
		}
		const axis = [0, 1, 2].reduce((best, k) => (spread[3 + k] - spread[k] > spread[3 + best] - spread[best] ? k : best));
		const slice = Array.from(order.subarray(from, to)).sort((a, b) => centroids[a * 3 + axis] - centroids[b * 3 + axis]);
		order.set(slice, from);
		const middle = (from + to) >> 1;
		this.#build(triangles, centroids, order, from, middle);
		this.#links[node] = this.#build(triangles, centroids, order, middle, to);
		return node;
	}

	/** Closest triangle the ray hits within `maxDistance` (the direction is a unit vector), written into `hit`. */
	trace(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxDistance: number, hit: Hit) {
		/** Plain scalars in this loop: it runs about 10^7 times per bake and array destructuring allocates. */
		const boxes = this.#boxes;
		const counts = this.#counts;
		const corners = this.#corners;
		const links = this.#links;
		const stack = this.#stack;
		const ix = 1 / dx;
		const iy = 1 / dy;
		const iz = 1 / dz;
		let nearest = maxDistance;
		let back = false;
		let top = 0;
		stack[top++] = 0;
		while (top > 0) {
			const node = stack[--top];
			const b = 6 * node;
			const x0 = (boxes[b] - ox) * ix;
			const x1 = (boxes[b + 3] - ox) * ix;
			const y0 = (boxes[b + 1] - oy) * iy;
			const y1 = (boxes[b + 4] - oy) * iy;
			const z0 = (boxes[b + 2] - oz) * iz;
			const z1 = (boxes[b + 5] - oz) * iz;
			const entry = Math.max(x0 < x1 ? x0 : x1, y0 < y1 ? y0 : y1, z0 < z1 ? z0 : z1, 0);
			const exit = Math.min(x0 > x1 ? x0 : x1, y0 > y1 ? y0 : y1, z0 > z1 ? z0 : z1, nearest);
			if (entry > exit) continue;
			const size = counts[node];
			if (size === 0) {
				stack[top++] = links[node];
				stack[top++] = node + 1;
				continue;
			}
			for (let t = links[node], end = t + size; t < end; t++) {
				const c = t * STRIDE;
				const e1x = corners[c + 3];
				const e1y = corners[c + 4];
				const e1z = corners[c + 5];
				const e2x = corners[c + 6];
				const e2y = corners[c + 7];
				const e2z = corners[c + 8];
				const px = dy * e2z - dz * e2y;
				const py = dz * e2x - dx * e2z;
				const pz = dx * e2y - dy * e2x;
				const determinant = e1x * px + e1y * py + e1z * pz;
				if (determinant > -1e-14 && determinant < 1e-14) continue;
				const inverse = 1 / determinant;
				const tx = ox - corners[c];
				const ty = oy - corners[c + 1];
				const tz = oz - corners[c + 2];
				const u = (tx * px + ty * py + tz * pz) * inverse;
				if (u < 0 || u > 1) continue;
				const qx = ty * e1z - tz * e1y;
				const qy = tz * e1x - tx * e1z;
				const qz = tx * e1y - ty * e1x;
				const v = (dx * qx + dy * qy + dz * qz) * inverse;
				if (v < 0 || u + v > 1) continue;
				const distance = (e2x * qx + e2y * qy + e2z * qz) * inverse;
				if (distance > 1e-7 && distance < nearest) {
					nearest = distance;
					/** The determinant is minus the ray direction dotted with the face normal: negative means the ray runs along the normal, out of the back. */
					back = determinant < 0;
				}
			}
		}
		hit.back = back;
		hit.distance = nearest < maxDistance ? nearest : Infinity;
	}
}
