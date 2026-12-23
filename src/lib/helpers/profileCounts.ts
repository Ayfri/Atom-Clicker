import { ACHIEVEMENTS } from '#data/achievements.js';
import { COSMOS_OBJECTS } from '#data/cosmos.js';
import { ELEMENT_COUNT } from '#data/elements.js';
import { SKILL_UPGRADES } from '#data/skillTree.js';
import type { PublicProfileStats } from '#lib/types/leaderboard.js';

/** `12 / 40` texts of a profile. Apart from the component, so the public player page builds them on the server and ships no game code. */
export interface ProfileCounts {
	achievements: string;
	discoveries: string;
	elements: string;
	skills: string;
}

const countKnown = (ids: string[], catalog: object) => `${ids.filter(id => Object.hasOwn(catalog, id)).length} / ${Object.keys(catalog).length}`;

export const profileCounts = ({ achievements, discoveries, elements, skills }: PublicProfileStats): ProfileCounts => ({
	achievements: countKnown(achievements, ACHIEVEMENTS),
	discoveries: `${discoveries} / ${COSMOS_OBJECTS.length}`,
	elements: `${elements} / ${ELEMENT_COUNT}`,
	skills: countKnown(skills, SKILL_UPGRADES),
});
