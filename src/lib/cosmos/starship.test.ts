import { expect, test } from 'bun:test';
import { Box3, Vector3 } from 'three/webgpu';
import { PART_IDS } from '#data/starship.js';
import { SHIP_LENGTH, Starship } from './starship.js';

test('every part is in the ship and starts as a wireframe only', () => {
	const ship = new Starship();
	expect(PART_IDS).toHaveLength(17);
	expect(Object.keys(ship.parts).sort()).toEqual([...PART_IDS].sort());
	for (const id of PART_IDS) {
		const { edges, group, mesh, progress } = ship.parts[id];
		expect(ship.group.children, id).toContain(group);
		expect([mesh.visible, edges.visible, progress.value], id).toEqual([false, true, 0]);
	}
});

test('a part shows its metal and its wireframe together while it is built, and only the metal once done', () => {
	const { cabin } = new Starship().parts;
	const { edges, mesh, progress } = cabin;
	cabin.set(0.4);
	expect([mesh.visible, edges.visible, progress.value]).toEqual([true, true, 0.4]);
	cabin.set(1);
	expect([mesh.visible, edges.visible, progress.value]).toEqual([true, false, 1]);
});

test('progress outside 0 to 1 is clamped', () => {
	const { pulse } = new Starship().parts;
	pulse.set(-3);
	expect([pulse.progress.value, pulse.mesh.visible, pulse.edges.visible]).toEqual([0, false, true]);
	pulse.set(7);
	expect([pulse.progress.value, pulse.mesh.visible, pulse.edges.visible]).toEqual([1, true, false]);
});

test('the reveal shows the first parts of the build order, rounded up, and keeps the others hidden', () => {
	const ship = new Starship();
	const shown = () => PART_IDS.filter(id => ship.parts[id].group.visible).length;
	expect(shown()).toBe(PART_IDS.length);
	ship.reveal(0);
	expect(shown()).toBe(0);
	ship.reveal(0.01);
	expect(PART_IDS.filter(id => ship.parts[id].group.visible)).toEqual([PART_IDS[0]]);
	ship.reveal(0.5);
	expect(PART_IDS.filter(id => ship.parts[id].group.visible)).toEqual(PART_IDS.slice(0, 9));
	ship.reveal(1);
	expect(shown()).toBe(PART_IDS.length);
});

test('the model stays light enough for phones', () => {
	const { parts } = new Starship();
	const triangles = PART_IDS.reduce((sum, id) => sum + parts[id].mesh.geometry.index!.count / 3, 0);
	expect(triangles).toBeLessThan(12000);
});

test('the bounding sphere the ship view orbits outside of holds every vertex of every part', () => {
	const { center, parts, radius } = new Starship();
	const vertex = new Vector3();
	for (const id of PART_IDS) {
		const position = parts[id].mesh.geometry.attributes.position;
		for (let i = 0; i < position.count; i++) {
			vertex.fromBufferAttribute(position, i).multiplyScalar(SHIP_LENGTH);
			expect(vertex.distanceTo(center), id).toBeLessThanOrEqual(radius + 1e-6);
		}
	}
});

test('every part carries the accent flag its pieces are painted with', () => {
	const { parts } = new Starship();
	for (const id of PART_IDS) {
		const accent = parts[id].mesh.geometry.attributes.accent;
		expect(accent.count, id).toBe(parts[id].mesh.geometry.attributes.position.count);
	}
	const flags = (id: (typeof PART_IDS)[number]) => new Set(parts[id].mesh.geometry.attributes.accent.array);
	expect(flags('rtg')).toEqual(new Set([0, 1]));
	expect(flags('plate')).toEqual(new Set([0]));
});

test('the ship stays inside the framing: the nose and the boom do not go past their bounds', () => {
	const { group } = new Starship();
	const { max, min } = new Box3().setFromObject(group);
	expect(max.x).toBeLessThanOrEqual(0.5 * SHIP_LENGTH + 1e-6);
	expect(min.x).toBeGreaterThanOrEqual(-0.5 * SHIP_LENGTH - 1e-6);
	expect(Math.max(max.y, -min.y)).toBeLessThanOrEqual(0.35 * SHIP_LENGTH + 1e-6);
});
