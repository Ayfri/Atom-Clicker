import { beforeEach, expect, test } from 'bun:test';
import type { Vector3 } from 'three/webgpu';
import { Eyepiece } from './eyepiece.js';

const WIDTH = 800;
const HEIGHT = 600;

const element = () => {
	const style = { opacity: '', setProperty: () => {}, transform: '' };
	return { style } as unknown as HTMLElement;
};

const at = (x: number, y: number) => ({ x, y, z: 0.5 }) as Vector3;

let eyepiece: Eyepiece;

beforeEach(() => {
	eyepiece = new Eyepiece({ arrow: element(), progress: element() });
});

const hold = (seconds: number, projected: Vector3, fov: number, behind = false) => {
	for (let t = 0; t < seconds; t += 0.1) eyepiece.update(0.1, projected, behind, WIDTH, HEIGHT, fov, false);
};

test('a signal held in the reticle fills the ring in about ten seconds at the widest field and never goes past full', () => {
	hold(5, at(0, 0), 55);
	expect(eyepiece.progress).toBeGreaterThan(0.4);
	expect(eyepiece.progress).toBeLessThan(0.6);
	hold(10, at(0, 0), 55);
	expect(eyepiece.progress).toBe(1);
});

test('a signal outside the reticle or behind the camera drains the ring at 6% per second, down to zero', () => {
	eyepiece.progress = 0.5;
	hold(5, at(200 / (WIDTH / 2), 0), 55);
	expect(eyepiece.progress).toBeCloseTo(0.2, 1);
	hold(10, at(200 / (WIDTH / 2), 0), 55);
	expect(eyepiece.progress).toBe(0);

	eyepiece.progress = 0.5;
	hold(5, at(0, 0), 55, true);
	expect(eyepiece.progress).toBeCloseTo(0.2, 1);
});

test('a faint signal does not fill the ring until the field is narrow enough', () => {
	expect(eyepiece.update(0.1, at(0, 0), false, WIDTH, HEIGHT, 55, true)).toBe(true);
	expect(eyepiece.progress).toBe(0);
	expect(eyepiece.update(0.1, at(0, 0), false, WIDTH, HEIGHT, 20, true)).toBe(false);
	expect(eyepiece.progress).toBeGreaterThan(0);
});

test('the arrow shows only for a signal off screen and the ring only for one on screen', () => {
	const { arrow, progress } = eyepiece.hud;
	eyepiece.update(0.1, at(0, 0), false, WIDTH, HEIGHT, 55, false);
	expect([arrow.style.opacity, progress.style.opacity]).toEqual(['0', '1']);
	eyepiece.update(0.1, at(1.5, 0), false, WIDTH, HEIGHT, 55, false);
	expect([arrow.style.opacity, progress.style.opacity]).toEqual(['1', '0']);
	eyepiece.hide();
	expect([arrow.style.opacity, progress.style.opacity]).toEqual(['0', '0']);
});
