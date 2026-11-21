export const PART_IDS = ['charts', 'hull', 'pulse', 'rtg'] as const;
export type PartId = (typeof PART_IDS)[number];
