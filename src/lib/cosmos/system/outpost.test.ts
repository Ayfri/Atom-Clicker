import { expect, test } from 'bun:test';
import type { BufferGeometry } from 'three/webgpu';
import { Base, siteOf, Station } from './outpost.js';

const triangles = ({ attributes, index }: BufferGeometry) => (index ? index.count : attributes.position.count) / 3;

test('the base sets the pad, the habitat and the mast in that order', () => {
	const base = new Base();
	base.set([1, 0.5, 0]);
	const { habitat, mast, pad } = base.parts;
	expect([pad.progress.value, habitat.progress.value, mast.progress.value]).toEqual([1, 0.5, 0]);
});

test('the station and the base together stay under 2000 triangles', () => {
	const { part } = new Station();
	const { parts } = new Base();
	const total = [part, ...Object.values(parts)].reduce((sum, { mesh }) => sum + triangles(mesh.geometry), 0);
	expect(total).toBeLessThan(2000);
});

test('a colony always stands in the same place, inside the latitude band, on the unit sphere', () => {
	const site = siteOf(123456);
	expect(siteOf(123456).toArray()).toEqual(site.toArray());
	expect(site.length()).toBeCloseTo(1, 10);
	for (const seed of [0, 1, 99, 4294967295]) expect(Math.abs(siteOf(seed).y)).toBeLessThanOrEqual(Math.sin((35 * Math.PI) / 180) + 1e-9);
});
