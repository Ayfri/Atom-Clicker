import { describe, expect, test } from 'bun:test';
import { edgeOpacity, edgePoint, groupPoints } from './labelClusters.js';

describe('edgeOpacity', () => {
	const half = (35 * Math.PI) / 180;
	const degrees = (value: number) => (value * Math.PI) / 180;

	test('full inside the margin past the field of view, gone at 75 degrees and beyond, falling in between', () => {
		expect(edgeOpacity(0, half)).toBe(1);
		expect(edgeOpacity(half + degrees(15), half)).toBe(1);
		expect(edgeOpacity(degrees(75), half)).toBe(0);
		expect(edgeOpacity(degrees(120), half)).toBe(0);
		expect(edgeOpacity(degrees(62.5), half)).toBeCloseTo(0.5, 9);
	});

	test('never rises as the angle grows, even with a view wider than the fade range', () => {
		for (const wide of [half, degrees(80)]) {
			let last = 1;
			for (let angle = 0; angle <= Math.PI; angle += 0.01) {
				const opacity = edgeOpacity(angle, wide);
				expect(opacity).toBeLessThanOrEqual(last);
				last = opacity;
			}
			expect(last).toBe(0);
		}
	});
});

const group = (points: [number, number][], kinds = points.map(() => 0), radius = 28) => {
	const groupOf = new Int32Array(points.length);
	const firsts = new Int32Array(points.length);
	const groups = groupPoints(points.map(([x]) => x), points.map(([, y]) => y), kinds, points.length, radius, groupOf, firsts);
	return { firsts: [...firsts.slice(0, groups)], groupOf: [...groupOf] };
};

describe('groupPoints', () => {
	test('points 10 px apart make one group, points 60 px apart stay separate', () => {
		expect(group([[100, 100], [108, 104], [95, 98]]).groupOf).toEqual([0, 0, 0]);
		expect(group([[100, 100], [160, 100], [220, 100]])).toEqual({ firsts: [0, 1, 2], groupOf: [0, 1, 2] });
	});

	test('a point joins the first group in index order that holds it, and a later point can open a new one', () => {
		const { firsts, groupOf } = group([[0, 0], [100, 0], [10, 0], [105, 0], [50, 0]]);
		expect(groupOf).toEqual([0, 1, 0, 1, 2]);
		expect(firsts).toEqual([0, 1, 4]);
	});

	test('points of another kind never join, however close', () => {
		expect(group([[10, 10], [12, 10]], [0, 1]).groupOf).toEqual([0, 1]);
	});

	test('no points make no groups', () => {
		expect(group([]).firsts).toEqual([]);
	});
});

describe('edgePoint', () => {
	const insets = { bottom: 100, left: 60, right: 60, top: 80 };
	const out = { x: 0, y: 0 };
	const at = (dx: number, dy: number) => ({ ...edgePoint(dx, dy, 800, 600, insets, out) });

	test('a point far to the right ends on the right edge and its height follows it', () => {
		expect(at(1000, 0)).toEqual({ x: 740, y: 300 });
		expect(at(1000, 100).x).toBe(740);
		expect(at(1000, 100).y).toBeCloseTo(300 + 100 * (340 / 1000), 9);
		expect(at(1000, -100).y).toBeLessThan(300);
	});

	test('a point above ends on the top edge, one below on the bottom edge, and a point in no direction on the bottom', () => {
		expect(at(0, -5)).toEqual({ x: 400, y: 80 });
		expect(at(0, 5)).toEqual({ x: 400, y: 500 });
		expect(at(0, 0)).toEqual({ x: 400, y: 500 });
	});

	test('a diagonal ends on the nearer edge of the shrunk view', () => {
		const corner = at(1, 1);
		expect(corner.y).toBe(500);
		expect(corner.x).toBeCloseTo(600, 9);
		expect(at(-100, 1).x).toBe(60);
	});

	test('two points 10 px apart on one edge merge, points on opposite edges do not', () => {
		const [near, far] = [at(1000, 100), at(1000, 130)];
		expect(group([[near.x, near.y], [far.x, far.y]], [1, 1], 30).groupOf).toEqual([0, 0]);
		const left = at(-1000, 0);
		const right = at(1000, 0);
		expect(group([[left.x, left.y], [right.x, right.y]], [1, 1], 30).groupOf).toEqual([0, 1]);
	});
});
