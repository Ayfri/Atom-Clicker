import type { IconName } from '#data/iconNames.js';
import { formatDuration, formatNumber } from '#lib/utils.js';

/** What the public leaderboard can be sorted by, in the order of its tabs. Everything here is checked by the server, never read from a save. */
export const RANKINGS = [
	{ icon: 'atom', id: 'atoms', label: 'Atoms' },
	{ icon: 'level', id: 'level', label: 'Level' },
	{ icon: 'trophy', id: 'achievements', label: 'Achievements' },
	{ icon: 'playTime', id: 'time', label: 'Play time' },
	{ icon: 'click', id: 'clicks', label: 'Clicks' },
	{ icon: 'proton', id: 'protonizes', label: 'Protonizes' },
	{ icon: 'electron', id: 'electronizes', label: 'Electronizes' },
	{ icon: 'ionize', id: 'ionizes', label: 'Ionizes' },
] as const satisfies { icon: IconName; id: string; label: string }[];

export type RankingId = (typeof RANKINGS)[number]['id'];

export const formatRanked = (id: RankingId, value: number): string => (id === 'time' ? formatDuration(value) : formatNumber(value, id === 'level' ? 0 : undefined));

/** Rank 1 of 100 is the top 1%, never shown as 0%. */
export const percentileOf = (rank: number, players: number): number => Math.max(1, Math.ceil((rank / players) * 100));
