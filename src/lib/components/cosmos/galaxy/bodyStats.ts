import type { GeneratedBody, GeneratedSystem, WorldArchetype } from '#data/systems.js';
import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';

const WORLDS: Record<WorldArchetype, string> = {
	desert: 'Desert world',
	gas: 'Gas giant',
	ice: 'Ice world',
	lava: 'Lava world',
	ocean: 'Ocean world',
	rocky: 'Rocky world',
};

/** A surveyed world's boost in percent at study `level` and its colony's weight, one decimal: a rounded percent would show the same value after a study of a small body. */
export const bodyBoostPercent = ({ boost, id }: GeneratedBody, level: number) => Number((boost.amount * (level + 1) * galaxyManager.weightOf(id) * 100).toFixed(1));

/** Starlight per second a surveyed world radiates at study `level` and its colony's weight, with the Cosmos multipliers. */
export const bodyStarlightRate = ({ id, starlight }: GeneratedBody, level: number) =>
	starlight * (1 + level) * galaxyManager.weightOf(id) * cosmosManager.starlightMultiplier * cosmosManager.starlightBoost;

export function kindLabel(body: GeneratedBody, system: GeneratedSystem) {
	if (body.kind === 'moon' && body.parent !== null) return `Moon of ${system.bodies[body.parent].name}`;
	if (body.kind === 'asteroid' && body.revealedBy !== null) return `Asteroid in the ${system.bodies[body.revealedBy].name}`;
	if (body.kind === 'belt') return 'Asteroid belt';
	if (body.kind === 'comet') return 'Comet';
	return WORLDS[body.archetype];
}
