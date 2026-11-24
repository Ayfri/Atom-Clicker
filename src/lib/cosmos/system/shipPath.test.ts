import { describe, expect, test } from 'bun:test';
import { Vector3 } from 'three/webgpu';
import { PATH_POINTS, ShipPath } from './shipPath.js';

const UP = new Vector3(0, 1, 0);

describe('the heading along a path', () => {
	test('turns a little at every step along the arc, not a whole segment turn at each point', () => {
		const path = new ShipPath();
		/** Three quarters of a turn from east to north: the sweep is 270 degrees, so each of the 63 segments turns the direction by over 4 degrees. */
		path.lay(new Vector3(100, 0, 0), new Vector3(0, 0, 150), UP, new Vector3());
		const steps = 40;
		let before = path.tangentAt(0, new Vector3());
		let worst = 0;
		const next = new Vector3();
		for (let i = 1; i <= (PATH_POINTS - 1) * steps; i++) {
			path.tangentAt(i / steps, next);
			worst = Math.max(worst, before.angleTo(next));
			before = before.copy(next);
		}
		/** A segment's own direction held to the next point turned 4.3 degrees at once, a smooth one turns that over a whole step. */
		expect(worst).toBeLessThan((1.2 * 4.3 * Math.PI) / 180 / steps + 0.002);
	});

	test('follows the arc: the blended direction stays within a few degrees of the chord it is on', () => {
		const path = new ShipPath();
		path.lay(new Vector3(100, 0, 0), new Vector3(0, 40, 150), UP, new Vector3());
		const tangent = new Vector3();
		const chord = new Vector3();
		for (let index = 0; index <= PATH_POINTS - 1; index += 0.25) {
			path.tangentAt(index, tangent);
			const whole = Math.min(Math.floor(index), PATH_POINTS - 2);
			chord.subVectors(path.points[whole + 1], path.points[whole]).normalize();
			expect(tangent.angleTo(chord)).toBeLessThan((6 * Math.PI) / 180);
		}
	});
});
