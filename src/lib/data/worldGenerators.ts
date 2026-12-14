import type { GeneratorType } from '#data/generators.js';
import type { GeneratedBody, WorldArchetype } from '#data/systems.js';
import { formatNumber } from '#lib/utils.js';

interface WorldGenerator {
	/** Added to the tier's multiplier per surveyed world and per study level. */
	amount: number;
	flavor: string;
	tier: GeneratorType;
}

/**
 * Only the six smallest tiers, sized so each holds about 3.5% of production on day 30 of the balanced probe, when every body sits near study
 * level 17. Published: an amount never goes down and a tier never moves, and nothing rebases a surveyed world, so a change would need a BALANCE_VERSION bump.
 */
export const WORLD_GENERATORS: Record<WorldArchetype, WorldGenerator> = {
	desert: { amount: 39.5, flavor: 'Dust ground to nanometre grains', tier: 'nanostructure' },
	gas: { amount: 0.105, flavor: 'The biggest planets there are', tier: 'planet' },
	ice: { amount: 7700, flavor: 'Frozen water and the simple molecules locked in it', tier: 'molecule' },
	lava: { amount: 580, flavor: 'Cooling lava grows crystals', tier: 'crystal' },
	ocean: { amount: 17.5, flavor: 'Where life starts', tier: 'microorganism' },
	rocky: { amount: 1.35, flavor: 'Bedrock to mine', tier: 'rock' },
};

/** A boost of `sum` added to a multiplier: a percentage under +1000%, a multiplier from there, which reads better than "+306K%". */
export const boostLabel = (sum: number) => (sum < 10 ? `+${formatNumber(sum * 100, 0)}%` : `×${formatNumber(1 + sum, 0)}`);

/** Belts, asteroids and comets feed no generator. */
export const worldGenerator = ({ archetype, kind }: GeneratedBody): WorldGenerator | undefined =>
	kind === 'moon' || kind === 'planet' ? WORLD_GENERATORS[archetype] : undefined;
