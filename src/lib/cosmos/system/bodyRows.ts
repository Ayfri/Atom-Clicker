import type { GeneratedBody, GeneratedSystem } from '#data/systems.js';
import type { GalaxyScan } from '#lib/types/game.js';

type Found = Pick<GalaxyScan, 'detected' | 'located'>;

export interface BodyRow {
	/** Moons shown under their giant, asteroids under their belt. */
	children: BodyRow[];
	index: number;
	state: 'colony' | 'detected' | 'located' | 'surveyed';
}

/** A moon sorts with its giant, anything else at its own distance from the star. */
const distanceOf = ({ bodies }: GeneratedSystem, body: GeneratedBody) => (body.parent === null ? body.orbit.distance : bodies[body.parent].orbit.distance);

/** The giant of a moon, the belt of an asteroid, null for a body listed on its own row. A planet's revealer is only its neighbour. */
const holderOf = (body: GeneratedBody) => (body.kind === 'moon' ? body.parent : body.kind === 'asteroid' ? body.revealedBy : null);

/**
 * What the body list shows: the surveyed bodies and what the scanner found, a moon under its giant and an asteroid under its belt, everything
 * sorted by distance from the star. A shown body whose holder is not shown (a colony moon of an unsurveyed giant) stands as a root of its own.
 */
export function bodyRows(system: GeneratedSystem, surveyed: readonly number[], { detected, located }: Found): BodyRow[] {
	const shown = new Set([...surveyed, ...detected, ...located]);
	const rowOf = (body: GeneratedBody): BodyRow => ({
		children: [],
		index: body.index,
		state: body.index === system.colony ? 'colony' : surveyed.includes(body.index) ? 'surveyed' : located.includes(body.index) ? 'located' : 'detected',
	});
	const listed = system.bodies.filter(body => shown.has(body.index)).sort((a, b) => distanceOf(system, a) - distanceOf(system, b) || a.orbit.distance - b.orbit.distance);
	const roots = new Map<number, BodyRow>();
	for (const body of listed) {
		const holder = holderOf(body);
		if (holder === null || !shown.has(holder)) roots.set(body.index, rowOf(body));
	}
	for (const body of listed) if (!roots.has(body.index)) roots.get(holderOf(body)!)?.children.push(rowOf(body));
	return [...roots.values()];
}

/** Bodies neither surveyed nor found yet: the list says more will come while this is above 0, never how many. */
export const hiddenCount = (system: GeneratedSystem, surveyed: readonly number[], { detected, located }: Found) =>
	system.bodies.length - new Set([...surveyed, ...detected, ...located]).size;
