import type { GeneratedBody, GeneratedSystem } from '#data/systems.js';

export interface BodyRow {
	/** Moons and asteroids shown under the body that revealed them. */
	children: BodyRow[];
	index: number;
	state: 'colony' | 'signal' | 'surveyed';
}

/** A moon sorts with its giant, anything else at its own distance from the star. */
const distanceOf = ({ bodies }: GeneratedSystem, body: GeneratedBody) => (body.parent === null ? body.orbit.distance : bodies[body.parent].orbit.distance);

/**
 * What the body list shows: the surveyed bodies and the open signals, a moon or an asteroid under the body that revealed it, everything sorted
 * by distance from the star. A shown body whose revealer is not shown (a colony moon of an unsurveyed giant) stands as a root of its own.
 */
export function bodyRows(system: GeneratedSystem, surveyed: readonly number[], signals: readonly number[]): BodyRow[] {
	const shown = new Set([...surveyed, ...signals]);
	const rowOf = (body: GeneratedBody): BodyRow => ({
		children: [],
		index: body.index,
		state: body.index === system.colony ? 'colony' : surveyed.includes(body.index) ? 'surveyed' : 'signal',
	});
	const listed = system.bodies.filter(body => shown.has(body.index)).sort((a, b) => distanceOf(system, a) - distanceOf(system, b) || a.orbit.distance - b.orbit.distance);
	const roots = new Map<number, BodyRow>();
	for (const body of listed) if (body.revealedBy === null || !shown.has(body.revealedBy)) roots.set(body.index, rowOf(body));
	for (const body of listed) if (!roots.has(body.index)) roots.get(body.revealedBy!)?.children.push(rowOf(body));
	return [...roots.values()];
}

/** Bodies of the system neither surveyed nor showing a signal yet: the list says more will come while this is above 0, never how many. */
export const hiddenCount = (system: GeneratedSystem, surveyed: readonly number[], signals: readonly number[]) =>
	system.bodies.length - new Set([...surveyed, ...signals]).size;
