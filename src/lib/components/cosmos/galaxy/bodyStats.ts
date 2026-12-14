import type { GeneratedBody } from '#data/systems.js';
import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';

/** A surveyed world's boost in percent at study `level`, one decimal: a rounded percent would show the same value after a study of a small body. */
export const bodyBoostPercent = ({ boost }: GeneratedBody, level: number) => Number((boost.amount * (level + 1) * 100).toFixed(1));

/** Starlight per second a surveyed world radiates at study `level`, with the Cosmos multipliers. */
export const bodyStarlightRate = ({ starlight }: GeneratedBody, level: number) => starlight * (1 + level) * cosmosManager.starlightMultiplier * cosmosManager.starlightBoost;
