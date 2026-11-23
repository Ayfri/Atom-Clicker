/**
 * A run has to be reproducible for a before/after pair to mean anything, so the two random draws in the engine
 * (power-up interval and power-up type) come from `createRandom` seeded with this value rather than `Math.random`.
 */
export const DEFAULT_SEED = 20260101;
