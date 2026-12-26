import { error } from '@sveltejs/kit';
import { bannerById } from '#data/quarkShop.js';
import { RANKINGS } from '#data/rankings.js';
import { getRankings, LEADERBOARD_HEADERS } from '#lib/server/leaderboard.server.js';

const PAGE_SIZE = 100;

export const load = async ({ setHeaders, url }) => {
	const sort = url.searchParams.get('sort') ?? 'atoms';
	const ranking = RANKINGS.find(({ id }) => id === sort);
	if (!ranking) error(404, 'No such leaderboard');

	const ascending = url.searchParams.get('order') === 'asc';
	const ranked = (await getRankings())[ranking.id];
	/** Lowest first turns the list around, everybody keeps their rank. */
	const players = ascending ? ranked.toReversed() : ranked;
	const pages = Math.max(1, Math.ceil(players.length / PAGE_SIZE));
	const current = Number(url.searchParams.get('page') ?? 1);
	if (!Number.isInteger(current) || current < 1 || current > pages) error(404, 'No such leaderboard page');
	setHeaders(LEADERBOARD_HEADERS);

	const start = (current - 1) * PAGE_SIZE;
	return {
		ascending,
		current,
		meta: {
			description: 'The best Atom Clicker players, ranked by atoms, level, achievements, play time and more.',
			noindex: true,
			title: `Leaderboard${ranking.id === 'atoms' ? '' : ` by ${ranking.label.toLowerCase()}`}${current === 1 ? '' : `, page ${current}`}`,
		},
		pages,
		players: players.slice(start, start + PAGE_SIZE).map(({ entry: { equippedBanner, level, picture, userId, username }, rank, value }) => ({
			banner: bannerById(equippedBanner),
			id: userId,
			level,
			picture,
			rank,
			username,
			value,
		})),
		sort: ranking.id,
		total: players.length,
	};
};
