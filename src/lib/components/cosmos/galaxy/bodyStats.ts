import type { GeneratedBody } from '#data/systems.js';
import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';

/** A surveyed world's boost in percent at study `level` and its colony's weight, one decimal: a rounded percent would show the same value after a study of a small body. */
export const bodyBoostPercent = ({ boost, id }: GeneratedBody, level: number) => Number((boost.amount * (level + 1) * galaxyManager.weightOf(id) * 100).toFixed(1));

/** Starlight per second a surveyed world radiates at study `level` and its colony's weight, with the Cosmos multipliers. */
export const bodyStarlightRate = ({ id, starlight }: GeneratedBody, level: number) =>
	starlight * (1 + level) * galaxyManager.weightOf(id) * cosmosManager.starlightMultiplier * cosmosManager.starlightBoost;
