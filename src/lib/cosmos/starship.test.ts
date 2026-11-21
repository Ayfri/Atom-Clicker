import { expect, test } from 'bun:test';
import { PART_IDS } from '#data/starship.js';
import { Starship } from './starship.js';

test('every part is in the ship and starts as a wireframe only', () => {
	const ship = new Starship();
	for (const id of PART_IDS) {
		const { edges, group, mesh, progress } = ship.parts[id];
		expect(ship.group.children, id).toContain(group);
		expect([mesh.visible, edges.visible, progress.value], id).toEqual([false, true, 0]);
	}
});

test('a part shows its metal and its wireframe together while it is built, and only the metal once done', () => {
	const { hull } = new Starship().parts;
	const { edges, mesh, progress } = hull;
	hull.set(0.4);
	expect([mesh.visible, edges.visible, progress.value]).toEqual([true, true, 0.4]);
	hull.set(1);
	expect([mesh.visible, edges.visible, progress.value]).toEqual([true, false, 1]);
});

test('progress outside 0 to 1 is clamped', () => {
	const { pulse } = new Starship().parts;
	pulse.set(-3);
	expect([pulse.progress.value, pulse.mesh.visible, pulse.edges.visible]).toEqual([0, false, true]);
	pulse.set(7);
	expect([pulse.progress.value, pulse.mesh.visible, pulse.edges.visible]).toEqual([1, true, false]);
});

test('the model stays light enough for phones', () => {
	const { parts } = new Starship();
	const triangles = PART_IDS.reduce((sum, id) => sum + parts[id].mesh.geometry.index!.count / 3, 0);
	expect(triangles).toBeLessThan(2000);
});
