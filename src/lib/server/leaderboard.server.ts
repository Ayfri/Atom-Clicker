import { RANKINGS, type RankingId } from '#data/rankings.js';
import type { ScoreSnapshot } from '#lib/server/audit/scoreAudit.server.js';
import { memoize, sharedCache } from '#lib/server/sharedCache.server.js';
import { leaderboardService, supabaseAdmin } from '#lib/server/supabase.server.js';
import type { LeaderboardEntry } from '#lib/types/leaderboard.js';

/** The most players `get_leaderboard` is asked for. */
const BOARD_SIZE = 1000;
/** How long each Cloudflare location keeps a board: every client polls it and it weighs ~100 KB of Supabase egress. */
const BOARD_TTL_S = 5 * 60;
/** Two heartbeats of the client, so a single missed one does not put a player offline. */
const ONLINE_WINDOW_MS = 5 * 60_000;

interface LeaderboardResponse {
	entries: LeaderboardEntry[];
	stats: { rankedPlayers: number; totalUsers: number };
}

export const getLeaderboard = sharedCache('leaderboard', BOARD_TTL_S, fetchLeaderboard);

const getAuditedPlayers = sharedCache('audited-players', BOARD_TTL_S, () => leaderboardService.getAuditedPlayers());

/**
 * A username defaults to the full name of the Google account, search engines must not list those. The header repeats the `noindex` of the
 * pages because their `__data.json` carries the same names without any HTML. Never disallow them in `robots.txt`, a crawler has to read this.
 */
export const LEADERBOARD_HEADERS = { 'Cache-Control': 'public, max-age=60', 'X-Robots-Tag': 'noindex, nofollow, noarchive' };

type Scores = Record<RankingId, number>;

export interface RankedPlayer {
	entry: LeaderboardEntry;
	rank: number;
	value: number;
}

type Rankings = Record<RankingId, RankedPlayer[]>;

/** Every ranking of the public page, best first. A player with nothing to show in one of them is left out of it. */
export const getRankings = memoize(fetchRankings);

async function fetchRankings(): Promise<Rankings> {
	const [{ entries }, audited] = await Promise.all([getLeaderboard(), getAuditedPlayers()]);
	const auditedById = new Map(audited.map(player => [player.id, player]));

	const scored = entries.map(entry => {
		const player = auditedById.get(entry.userId ?? '');
		const snapshot = player?.score_snapshots[0]?.snapshot as ScoreSnapshot | undefined;
		const scores: Scores = {
			achievements: player?.verified_achievements[0]?.count ?? 0,
			atoms: entry.atoms,
			clicks: snapshot?.clicksAllTime ?? 0,
			electronizes: snapshot?.electronizes ?? 0,
			ionizes: snapshot?.ionizes ?? 0,
			level: entry.level,
			protonizes: snapshot?.protonises ?? 0,
			time: snapshot?.inGameTime ?? 0,
		};
		return { entry, scores };
	});

	/** The sort is stable, so players with the same score stay in the order of their atoms. */
	const rankBy = (id: RankingId): RankedPlayer[] =>
		scored
			.filter(({ scores }) => scores[id] > 0)
			.toSorted((a, b) => b.scores[id] - a.scores[id])
			.map(({ entry, scores }, i) => ({ entry, rank: i + 1, value: scores[id] }));

	return Object.fromEntries(RANKINGS.map(({ id }) => [id, rankBy(id)])) as Rankings;
}

/** Leaderboard atoms arrive as strings (plain, decimal or scientific), anything unreadable or infinite ranks as 0. */
function parseAtomsValue(atoms: string): number {
	const value = Number.parseFloat(atoms);
	return Number.isFinite(value) ? value : 0;
}

function addRankToLeaderboard<T extends { atoms: string }>(entries: T[]): (T & { rank: number })[] {
	return entries
		.map(entry => ({ entry, value: parseAtomsValue(entry.atoms) }))
		.sort((a, b) => b.value - a.value)
		.map(({ entry }, index) => ({ ...entry, rank: index + 1 }));
}

async function fetchLeaderboard(): Promise<LeaderboardResponse> {
	const [rawLeaderboard, totalUsers] = await Promise.all([leaderboardService.getLeaderboard(BOARD_SIZE), leaderboardService.countUsers()]);

	/** A board under the limit holds every ranked player, only a full one needs a count. */
	let rankedPlayers = rawLeaderboard.length;
	if (rankedPlayers === BOARD_SIZE) {
		/** Same filter as get_leaderboard, rows emptied by a leaderboard reset count as accounts but not as ranked players. */
		const { count } = await supabaseAdmin.from('profiles').select('*', { count: 'exact', head: true }).not('atoms', 'is', null).not('atoms', 'in', '("","NaN","Infinity")');
		rankedPlayers = count ?? rankedPlayers;
	}

	const entries = addRankToLeaderboard(rawLeaderboard).map((entry) => {
		/** Online means the flag is set and the last presence write is fresh, so a tab that closes without saying so times out. */
		const lastSeen = new Date(entry.updated_at).getTime();
		const isTrulyOnline = entry.is_online && (Date.now() - lastSeen < ONLINE_WINDOW_MS);

		return {
			/** Always finite, the shared cache is JSON and would turn Infinity or NaN into null. */
			atoms: parseAtomsValue(entry.atoms),
			equippedBanner: entry.equipped_banner ?? null,
			is_online: isTrulyOnline,
			/** last_updated only moves on a new record, updated_at follows every heartbeat and cloud save. */
			lastSeen: new Date(entry.updated_at ?? entry.last_updated).getTime(),
			level: entry.level,
			picture: entry.picture || '',
			rank: entry.rank,
			userId: entry.id,
			username: entry.username || 'Anonymous',
		};
	});

	return {
		entries,
		stats: {
			rankedPlayers,
			totalUsers,
		},
	};
}
