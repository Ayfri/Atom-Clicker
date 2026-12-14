import { describe, expect, test } from 'bun:test';
import { STARS_BY_ID } from '#data/stars.js';
import { generateSystem } from '#data/systems.js';
import { bodyRows, hiddenCount } from '#lib/cosmos/system/bodyRows.js';

const SYSTEMS = ['epsilon_eridani', 'epsilon_indi', 'tau_ceti'].map(id => generateSystem(STARS_BY_ID[id]));

const flat = (rows: ReturnType<typeof bodyRows>) => rows.flatMap(row => [row.index, ...row.children.map(({ index }) => index)]);

describe('bodyRows', () => {
	test('only the colony shows at founding, as a colony row', () => {
		for (const system of SYSTEMS) {
			expect(bodyRows(system, [system.colony], [])).toEqual([{ children: [], index: system.colony, state: 'colony' }]);
			expect(hiddenCount(system, [system.colony], [])).toBe(system.bodies.length - 1);
		}
	});

	test('a signalled body is a signal row, the roots go outward from the star', () => {
		for (const system of SYSTEMS) {
			const signals = system.bodies.filter(body => body.revealedBy === null && body.index !== system.colony).map(({ index }) => index);
			const rows = bodyRows(system, [system.colony], signals);
			expect(rows.filter(row => row.state === 'signal').map(({ index }) => index).sort((a, b) => a - b)).toEqual(signals);
			const distances = rows.map(({ index }) => {
				const body = system.bodies[index];
				return body.parent === null ? body.orbit.distance : system.bodies[body.parent].orbit.distance;
			});
			expect(distances).toEqual([...distances].sort((a, b) => a - b));
		}
	});

	test('moons and asteroids sit under the body that revealed them once it is surveyed, and stay hidden before', () => {
		for (const system of SYSTEMS) {
			const revealers = [...new Set(system.bodies.flatMap(({ revealedBy }) => (revealedBy === null ? [] : [revealedBy])))];
			for (const revealer of revealers) {
				const revealed = system.bodies.filter(({ revealedBy }) => revealedBy === revealer).map(({ index }) => index);
				const before = flat(bodyRows(system, [system.colony], [revealer]));
				for (const index of revealed) if (index !== system.colony) expect(before).not.toContain(index);
				const rows = bodyRows(system, [system.colony, revealer], revealed.filter(index => index !== system.colony));
				const parent = rows.find(({ index }) => index === revealer)!;
				expect(parent.state).toBe(revealer === system.colony ? 'colony' : 'surveyed');
				expect(parent.children.map(({ index }) => index).sort((a, b) => a - b)).toEqual(revealed);
			}
		}
	});

	test('every body of a fully surveyed system is listed once and nothing is left hidden', () => {
		for (const system of SYSTEMS) {
			const all = system.bodies.map(({ index }) => index);
			const rows = bodyRows(system, all, []);
			expect(flat(rows).sort((a, b) => a - b)).toEqual(all);
			expect(rows.flatMap(row => [row, ...row.children]).filter(({ state }) => state === 'colony')).toHaveLength(1);
			expect(hiddenCount(system, all, [])).toBe(0);
		}
	});
});
