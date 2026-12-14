import { describe, expect, test } from 'bun:test';
import { Group, PerspectiveCamera, Vector3 } from 'three/webgpu';
import { EMITTER_MOUNT, ScanEmitter } from './scanEmitter.js';
import type { RouteClock } from './shipRoute.js';

const camera = new PerspectiveCamera(50, 1, 0.05, 1e4);
camera.position.set(0, 5, 5);
const clock = (now: number, dt: number): RouteClock => ({ dt, now, rate: 1, scene: 0 });

describe('ScanEmitter', () => {
	test('eases in and out with its pass and shows nothing between turns', () => {
		const emitter = new ScanEmitter(new Group(), 0.4);
		expect(emitter.group.visible).toBe(false);
		emitter.update(clock(0, 0.2), camera, 600, true, 0, 0);
		expect(emitter.group.visible).toBe(true);
		emitter.update(clock(200, 0.1), camera, 600, false, 0, 0);
		expect(emitter.group.visible).toBe(true);
		emitter.update(clock(400, 0.3), camera, 600, false, 0, 0);
		expect(emitter.group.visible).toBe(false);
	});

	test('reports where its dish stands above its mount on the ship, where the ship beam leaves', () => {
		const ship = new Group();
		ship.position.set(3, 1, -2);
		ship.updateMatrixWorld();
		const emitter = new ScanEmitter(ship, 0.4);
		emitter.update(clock(0, 1), camera, 600, true, 0, 0);
		const mount = EMITTER_MOUNT.clone().add(ship.position);
		expect(emitter.dish.y).toBeGreaterThan(mount.y + 0.15);
		expect(Math.hypot(emitter.dish.x - mount.x, emitter.dish.z - mount.z)).toBeLessThan(0.05);
	});

	test('its dish keeps the beam angle in the world whichever way the ship is turned', () => {
		const ship = new Group();
		ship.rotation.set(0.4, 1.1, -0.3);
		ship.updateMatrixWorld();
		const emitter = new ScanEmitter(ship, 0.4);
		for (const azimuth of [0, 1, 4]) {
			emitter.update(clock(0, 1), camera, 600, true, azimuth, 0);
			ship.updateMatrixWorld(true);
			const heading = new Vector3(1, 0, 0).applyQuaternion(emitter.group.getWorldQuaternion(ship.quaternion.clone()));
			expect(heading.distanceTo(new Vector3(Math.cos(azimuth), 0, -Math.sin(azimuth)))).toBeLessThan(1e-6);
		}
	});
});
