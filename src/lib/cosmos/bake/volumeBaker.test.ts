import { expect, test } from 'bun:test';
import { C_SPAN, C_ZERO } from '../volumeFormat.js';
import { type BakeOptions, bakeVolume, DEFAULT_OPTIONS } from './volumeBaker.js';

type Point = readonly [number, number, number];

/** Two triangles per quad, the corners counterclockwise seen from outside. */
const quads = (...corners: Point[][]) => Float64Array.from(corners.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]).flat());

const H = 0.1;
/** A floor facing up and a closed box of 0.2 standing on it at the origin. */
const SCENE = quads(
	[[-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0]],
	[[-H, -H, 0.2], [H, -H, 0.2], [H, H, 0.2], [-H, H, 0.2]],
	[[-H, -H, 0], [-H, H, 0], [H, H, 0], [H, -H, 0]],
	[[H, -H, 0], [H, H, 0], [H, H, 0.2], [H, -H, 0.2]],
	[[-H, -H, 0], [-H, -H, 0.2], [-H, H, 0.2], [-H, H, 0]],
	[[-H, H, 0], [-H, H, 0.2], [H, H, 0.2], [H, H, 0]],
	[[-H, -H, 0], [H, -H, 0], [H, -H, 0.2], [-H, -H, 0.2]],
);
const OPTIONS: BakeOptions = { ...DEFAULT_OPTIONS, directions: 64, voxel: 0.05 };
const volume = bakeVolume(SCENE, OPTIONS);

/** The voxel holding `point`, its bytes and the occlusion it gives a surface facing `normal`. */
const read = (point: Point) => {
	const [nx, ny] = volume.dims;
	const [x, y, z] = point.map((value, k) => Math.floor((value - volume.min[k]) / volume.voxel));
	return Array.from(volume.voxels.subarray(4 * (x + nx * (y + ny * z)), 4 * (x + nx * (y + ny * z)) + 4));
};
const facing = (point: Point, normal: Point) => {
	const [r, g, b, a] = read(point);
	return a / 255 + [r, g, b].reduce((sum, byte, k) => sum + ((byte - C_ZERO) / C_SPAN) * normal[k], 0);
};

test('a surface in the open is barely occluded and a crease clearly is', () => {
	const open = facing([0.4, 0.4, 0.07], [0, 0, 1]);
	const crease = facing([0.12, 0, 0.07], [0, 0, 1]);
	expect(open).toBeGreaterThan(0.9);
	expect(crease).toBeLessThan(open - 0.15);
});

test('two faces in the same voxel get their own value: the side facing the wall is darker than the one facing away', () => {
	const voxel: Point = [0.12, 0, 0.07];
	expect(facing(voxel, [1, 0, 0])).toBeGreaterThan(facing(voxel, [-1, 0, 0]) + 0.3);
});

test('a voxel inside a solid takes its value from the voxels around it instead of staying black', () => {
	/** Just under the top face of the box: its neighbours above see the sky, the volume gives it their upward-facing values. */
	const inside = read([0, 0, 0.18]);
	expect(inside[2]).toBeGreaterThan(C_ZERO + 20);
	expect(facing([0, 0, 0.18], [0, 0, 1])).toBeGreaterThan(0.8);
});
