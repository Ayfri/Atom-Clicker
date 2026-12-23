import type { RequestHandler } from './$types';
import { auditScore } from '#lib/server/audit/scoreAudit.server.js';
import { getLeaderboard } from '#lib/server/leaderboard.server.js';
import { verifiedHandler } from '#lib/server/request.server.js';
import { leaderboardService, quarksService } from '#lib/server/supabase.server.js';

const MAX_PICTURE_LENGTH = 2048;
const MAX_USERNAME_LENGTH = 50;
/** Measured on the stored history, so it holds across Worker isolates unlike an in-memory map. */
const MIN_SUBMIT_INTERVAL_MS = 20_000;

export const GET: RequestHandler = async () => {
	try {
		return Response.json(await getLeaderboard());
	} catch (error) {
		console.error('Failed to fetch leaderboard:', error);
		return Response.json({ error: 'Failed to fetch leaderboard' }, { status: 500 });
	}
};

/** The score never comes from the client: the server audits the state and reads atoms and level from it. A failure rolls back (record_score). */
export const POST: RequestHandler = verifiedHandler('Failed to update leaderboard', async ({ data, userId }) => {
	const { picture, state, username } = data;

	if (typeof username !== 'string' || username.trim().length === 0 || username.length > MAX_USERNAME_LENGTH) {
		return Response.json({ error: 'Invalid username' }, { status: 400 });
	}
	if (picture !== undefined && picture !== null && (typeof picture !== 'string' || picture.length > MAX_PICTURE_LENGTH || !picture.startsWith('https://'))) {
		return Response.json({ error: 'Invalid picture value' }, { status: 400 });
	}

	const [context, totalUsers, ownedQuarkItems] = await Promise.all([leaderboardService.getScoreContext(userId), leaderboardService.countUsers(), quarksService.getEntitlements(userId)]);
	const now = Date.now();
	const sinceLast = now - (context.lastReceivedAt ?? 0);
	if (sinceLast < MIN_SUBMIT_INTERVAL_MS) {
		return Response.json({ error: 'Update too frequent', nextUpdateIn: Math.ceil((MIN_SUBMIT_INTERVAL_MS - sinceLast) / 1000) }, { status: 429 });
	}

	const audit = auditScore(state, { accountCreatedAt: context.accountCreatedAt, colliderTotal: context.colliderTotal, now, ownedQuarkItems, previous: context.previous, totalUsers });
	if (audit === 'outdated') return Response.json({ error: 'This game version is outdated, reload the page' }, { status: 409 });
	if (audit === 'malformed') return Response.json({ error: 'Invalid game state' }, { status: 400 });

	/** Only a state that passes the audit proves its achievements, a Quark claim pays for the ones remembered here. */
	const remembered = audit.issues.length === 0 && audit.earnedAchievements.length > 0;
	const [status] = await Promise.all([
		leaderboardService.recordScore(userId, audit, username, picture ?? undefined),
		remembered ? leaderboardService.rememberAchievements(userId, audit.earnedAchievements) : undefined,
	]);
	return Response.json({ issues: audit.issues, status });
});
