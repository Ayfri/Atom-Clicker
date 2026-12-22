import { describe, expect, test } from 'bun:test';
import { STARS_BY_ID } from '#data/stars.js';
import { generateSystem } from '#data/systems.js';
import { bodyRows, hiddenCount } from '#lib/cosmos/system/bodyRows.js';

const SYSTEMS = ['epsilon_eridani', 'epsilon_indi', 'tau_ceti'].map(id => generateSystem(STARS_BY_ID[id]));
const NONE = { detected: [], located: [] };

const flat = (rows: ReturnType<typeof bodyRows>) => rows.flatMap(row => [row.index, ...row.children.map(({ index }) => index)]);

describe('bodyRows', () => {
	test('only the colony shows at founding, as a colony row', () => {
		for (const system of SYSTEMS) {
			expect(bodyRows(system, [system.colony], NONE)).toEqual([{ children: [], index: system.colony, state: 'colony' }]);
			expect(hiddenCount(system, [system.colony], NONE)).toBe(system.bodies.length - 1);
		}
	});

	test('a found body is a detected or located row by what the scanner says, the roots go outward from the star', () => {
		for (const system of SYSTEMS) {
			const roots = system.bodies.filter(body => body.kind === 'planet' && body.index !== system.colony).map(({ index }) => index);
			const [detected, located] = [roots.slice(0, 1), roots.slice(1)];
			const rows = bodyRows(system, [system.colony], { detected, located });
			expect(rows.filter(row => row.state === 'detected').map(({ index }) => index)).toEqual(detected);
			expect(rows.filter(row => row.state === 'located').map(({ index }) => index)).toEqual(located);
			const distances = rows.map(({ index }) => system.bodies[index].orbit.distance);
			expect(distances).toEqual([...distances].sort((a, b) => a - b));
		}
	});

	test('a moon sits under its giant and an asteroid under its belt when both are shown, and stands alone otherwise', () => {
		for (const system of SYSTEMS) {
			for (const body of system.bodies) {
				const holder = body.kind === 'moon' ? body.parent : body.kind === 'asteroid' ? body.revealedBy : null;
				if (holder === null) continue;
				const together = bodyRows(system, [system.colony], { detected: [], located: [holder, body.index].filter(index => index !== system.colony) });
				if (holder !== system.colony) expect(together.find(({ index }) => index === holder)!.children.map(({ index }) => index)).toContain(body.index);
				if (body.index !== system.colony) expect(bodyRows(system, [system.colony], { detected: [], located: [body.index] }).map(({ index }) => index)).toContain(body.index);
			}
		}
	});

	test('every body of a fully surveyed system is listed once and nothing is left hidden', () => {
		for (const system of SYSTEMS) {
			const all = system.bodies.map(({ index }) => index);
			const rows = bodyRows(system, all, NONE);
			expect(flat(rows).sort((a, b) => a - b)).toEqual(all);
			expect(rows.flatMap(row => [row, ...row.children]).filter(({ state }) => state === 'colony')).toHaveLength(1);
			expect(hiddenCount(system, all, NONE)).toBe(0);
		}
	});
});
