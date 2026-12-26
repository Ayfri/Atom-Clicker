import { error } from '@sveltejs/kit';
import { bannerById } from '#data/quarkShop.js';
import { percentileOf, RANKINGS } from '#data/rankings.js';
import { profileCounts } from '#helpers/profileCounts.js';
import { getRankings, LEADERBOARD_HEADERS } from '#lib/server/leaderboard.server.js';
import { readStats } from '#lib/server/profileStats.server.js';
import { leaderboardService } from '#lib/server/supabase.server.js';

export const load = async ({ params, setHeaders }) => {
	const rankings = await getRankings();
	const player = rankings.atoms.find(({ entry }) => entry.userId === params.id);
	/** Only ranked players have a public page, and an id found here is safe to query. */
	if (!player) error(404, 'No such player on the leaderboard');

	const row = await leaderboardService.getPublicSave(params.id);
	setHeaders(LEADERBOARD_HEADERS);

	const { atoms, equippedBanner, is_online, lastSeen, level, picture, rank, username } = player.entry;
	const saved = readStats(row?.save);
	return {
		atoms,
		banner: bannerById(equippedBanner),
		entry: { is_online, lastSeen, level, picture, rank, username },
		joinedAt: row?.created_at ? new Date(row.created_at).getTime() : null,
		meta: {
			description: 'Rank, prestiges and all-time stats of a player on the Atom Clicker leaderboard.',
			noindex: true,
			title: `${username}, rank ${rank}`,
		},
		percentile: percentileOf(rank, rankings.atoms.length),
		/** The page only shows how many achievements and skills there are, the hundreds of ids stay here. */
		profile: saved && { counts: profileCounts(saved), stats: { ...saved, achievements: undefined, skills: undefined } },
		rankings: RANKINGS.flatMap(({ id, label }) => {
			const place = rankings[id].find(({ entry }) => entry.userId === params.id);
			return place ? [{ id, label, rank: place.rank, value: place.value }] : [];
		}),
	};
};
