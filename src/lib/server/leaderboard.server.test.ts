import { beforeEach, expect, mock, setSystemTime, test } from 'bun:test';
import { useFakeSharedCache } from '../../../tests/fakeSharedCache.js';

const player = {
	atoms: '1.5e40',
	equipped_banner: null,
	id: 'user-1',
	is_online: false,
	last_updated: '2026-01-01T00:00:00Z',
	level: 9,
	picture: null,
	updated_at: '2026-01-01T00:00:00Z',
	username: 'Player',
};

const service = {
	countUsers: mock(async () => 4000),
	getAuditedPlayers: mock(async () => [{ id: 'user-1', score_snapshots: [{ snapshot: { clicksAllTime: 7 } }], verified_achievements: [{ count: 3 }] }]),
	getLeaderboard: mock(async (_limit: number) => [player]),
};
const rankedQuery = { not: () => rankedQuery, then: (resolve: (result: { count: number }) => void) => resolve({ count: 1234 }) };
const countRanked = mock((_table: string) => ({ select: () => rankedQuery }));

/** Bun keeps one export list per mocked module for the whole run: declare every export of the real one or other test files lose theirs. */
mock.module('#lib/server/supabase.server.js', () => ({
	colliderService: {},
	leaderboardService: service,
	quarksService: {},
	resolveUserFromRequest: async () => null,
	supabaseAdmin: { from: countRanked },
}));

const { getLeaderboard, getRankings } = await import('./leaderboard.server.js');

const stored = useFakeSharedCache();

/** Far enough for the in-memory copy of the isolate to be stale, and for nothing else, the shared cache being emptied before each test. */
let now = Date.now();
function expireMemory() {
	now += 60_000;
	setSystemTime(new Date(now));
}

beforeEach(() => {
	expireMemory();
	countRanked.mockClear();
	service.getAuditedPlayers.mockClear();
	service.getLeaderboard.mockClear();
});

test('both reads of the public page are served from the shared cache once the isolate copy expired', async () => {
	const first = await getRankings();
	expireMemory();
	expect(await getRankings()).toEqual(first);
	expect(first.clicks[0]).toMatchObject({ entry: { atoms: 1.5e40, userId: 'user-1' }, value: 7 });
	expect(service.getLeaderboard).toHaveBeenCalledTimes(1);
	expect(service.getAuditedPlayers).toHaveBeenCalledTimes(1);
});

test('a player stays online through one missed heartbeat, not through two', async () => {
	const seen = (id: string, minutesAgo: number) => ({ ...player, id, is_online: true, updated_at: new Date(now - minutesAgo * 60_000).toISOString() });
	service.getLeaderboard.mockImplementationOnce(async () => [seen('recent', 4), seen('gone', 6)]);
	expect((await getLeaderboard()).entries.map(entry => [entry.userId, entry.is_online])).toEqual([['recent', true], ['gone', false]]);
});

test('the ranked players are the length of the board, only a full one is counted in the database', async () => {
	expect((await getLeaderboard()).stats).toEqual({ rankedPlayers: 1, totalUsers: 4000 });
	expect(countRanked).not.toHaveBeenCalled();

	/** Both copies gone, so the board is read again. */
	expireMemory();
	stored.clear();
	service.getLeaderboard.mockImplementationOnce(async limit => Array.from({ length: limit }, () => player));
	expect((await getLeaderboard()).stats.rankedPlayers).toBe(1234);
});
