import { expect, test } from 'bun:test';
import { type BufferGeometry, LineSegments, Mesh, type Object3D, Vector3 } from 'three/webgpu';
import { BASE_REACH, Base, FOOTING, siteOf, Station } from './outpost.js';

const triangles = ({ attributes, index }: BufferGeometry) => (index ? index.count : attributes.position.count) / 3;

const meshesOf = (root: Object3D) => {
	const found: Mesh[] = [];
	root.traverse(object => {
		if (object instanceof Mesh) found.push(object);
	});
	return found;
};

/** Every vertex of every mesh under `root`, in the root's parent space. */
const verticesOf = (root: Object3D) => {
	root.updateMatrixWorld(true);
	return meshesOf(root).flatMap(mesh => {
		const { position } = mesh.geometry.attributes;
		return Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
	});
};

const solid = (root: Object3D) => meshesOf(root).reduce((sum, { geometry }) => sum + triangles(geometry), 0);

test('the station and the base each stay under 3000 triangles and a handful of draw calls once built', () => {
	const [station, base] = [new Station(), new Base()];
	station.set(1);
	base.set([1, 1, 1]);
	expect(solid(station.group)).toBeLessThan(3000);
	expect(solid(base.group)).toBeLessThan(3000);
	for (const [outpost, calls] of [
		[station, 5],
		[base, 6],
	] as const) {
		const visible: Object3D[] = [];
		outpost.group.traverseVisible(object => visible.push(object));
		expect(visible.filter(object => object instanceof Mesh)).toHaveLength(calls);
		expect(visible.filter(object => object instanceof LineSegments)).toHaveLength(0);
	}
});

test('the station builds its spine, then its ring, wings and radiators, and lights its lamps only when done', () => {
	const station = new Station();
	const { arrays, frame, radiators, ring } = station.parts;
	station.set(0.5);
	expect(frame.progress.value).toBe(1);
	expect(frame.edges.visible).toBe(false);
	expect(ring.progress.value).toBeGreaterThan(0);
	expect(ring.progress.value).toBeLessThan(1);
	for (const part of [arrays, radiators]) {
		expect(part.progress.value).toBe(0);
		expect(part.mesh.visible).toBe(false);
		expect(part.edges.visible).toBe(true);
	}
	expect(station.lamps.mesh.visible).toBe(false);
	station.set(0.99);
	expect(station.lamps.mesh.visible).toBe(false);
	station.set(1);
	for (const part of Object.values(station.parts)) expect(part.progress.value).toBe(1);
	expect(station.lamps.mesh.visible).toBe(true);
});

test("the base builds its pad then fuel farm, habitat then berm, and each piece's lamps light with it", () => {
	const base = new Base();
	const { berm, habitat, mast, pad, service } = base.parts;
	base.set([1, 0.5, 0]);
	expect([pad.progress.value, service.progress.value]).toEqual([1, 1]);
	expect(habitat.progress.value).toBeGreaterThan(0);
	expect(habitat.progress.value).toBeLessThan(1);
	expect([berm.progress.value, mast.progress.value]).toEqual([0, 0]);
	expect(base.lamps.lit.value.toArray()).toEqual([1, 0, 0]);
	expect(base.lamps.mesh.visible).toBe(true);
	base.set([0, 0, 0]);
	expect(base.lamps.mesh.visible).toBe(false);
});

test('nothing of the station is farther than 0.4 from its center, turning or not', () => {
	const station = new Station();
	station.rotor.rotation.x = 1.1;
	for (const vertex of verticesOf(station.group)) expect(vertex.length()).toBeLessThan(0.4);
});

test('the base stays inside its disc and every piece stands on the same footing, under the surface', () => {
	const base = new Base();
	expect(Math.max(...verticesOf(base.group).map(({ x, z }) => Math.hypot(x, z)))).toBeLessThan(BASE_REACH);
	for (const part of Object.values(base.parts)) {
		expect(Math.min(...verticesOf(part.group).map(({ y }) => y))).toBeCloseTo(FOOTING, 9);
	}
});

test('a colony always stands in the same place, inside the latitude band, on the unit sphere', () => {
	const site = siteOf(123456);
	expect(siteOf(123456).toArray()).toEqual(site.toArray());
	expect(site.length()).toBeCloseTo(1, 10);
	for (const seed of [0, 1, 99, 4294967295]) expect(Math.abs(siteOf(seed).y)).toBeLessThanOrEqual(Math.sin((35 * Math.PI) / 180) + 1e-9);
});
