import { COLLIDER_COOLDOWN_SECONDS } from '#data/collider.js';
import { SupabaseLite } from '#helpers/supabaseClient.js';
import type { PreviousScore, ScoreAudit } from '#lib/server/audit/scoreAudit.server.js';
import type { ColliderState } from '#lib/types/game.js';
import { PUBLIC_SUPABASE_URL } from '$app/env/public';
import { SUPABASE_SECRET_KEY } from '$app/env/private';

export const supabaseAdmin = new SupabaseLite(PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, {
	autoRefreshToken: false,
	detectSessionInUrl: false,
	persistSession: false,
});

export interface ScoreContext {
	accountCreatedAt: number | null;
	colliderTotal: number;
	/** Last submission of any status, the throttle reads it. */
	lastReceivedAt: number | null;
	previous: PreviousScore | null;
}

export type ScoreStatus = 'rejected' | 'rolled_back' | 'valid';

/**
 * Identity comes from the session token only, user ids are public. `getClaims` checks it locally (a legacy shared secret falls back to the
 * Auth server), so a signed-out session's token stays valid until it expires, an hour at most.
 */
export async function resolveUserFromRequest(request: Request): Promise<string | null> {
	const authHeader = request.headers.get('Authorization');
	if (!authHeader) return null;

	/** The role check keeps out the project's own keys, valid tokens that belong to no player. */
	const { data } = await supabaseAdmin.auth.getClaims(authHeader.replace('Bearer ', ''));
	return data?.claims.role === 'authenticated' ? data.claims.sub : null;
}

const USER_COUNT_TTL_MS = 60_000;
let userCount: { at: number; count: number } | undefined;

export const leaderboardService = {
	/** Every account, cached per Worker isolate because each audit and each page load asks for it. */
	async countUsers(): Promise<number> {
		if (userCount && Date.now() - userCount.at < USER_COUNT_TTL_MS) return userCount.count;

		const { count, error } = await supabaseAdmin.from('profiles').select('*', { count: 'exact', head: true });

		if (error || count === null) {
			console.error('Error counting users:', error);
			throw error ?? new Error('Missing user count');
		}

		userCount = { at: Date.now(), count };
		return count;
	},

	async getLeaderboard(limit: number = 1000) {
		const { data, error } = await supabaseAdmin.rpc('get_leaderboard', {
			p_limit: limit
		});

		if (error) {
			console.error('Error fetching leaderboard:', error);
			throw error;
		}

		return data;
	},

	async getScoreContext(userId: string): Promise<ScoreContext> {
		const { data, error } = await supabaseAdmin.rpc('get_score_context', { p_user_id: userId });

		if (error) {
			console.error('Error fetching score context:', error);
			throw error;
		}

		/** The generated types give every RPC a `Json` result and `overrideTypes` rejects it, so each payload is cast to its SQL function's shape. */
		return data as unknown as ScoreContext;
	},

	/** Stores the audited submission and moves the board score, see the record_score migration for the rollback rule. */
	async recordScore(userId: string, audit: ScoreAudit, username: string, picture?: string): Promise<ScoreStatus> {
		const { data, error } = await supabaseAdmin.rpc('record_score', {
			p_atoms: audit.atoms,
			p_issues: audit.issues,
			p_level: audit.level,
			p_picture: picture,
			p_snapshot: audit.snapshot,
			p_user_id: userId,
			p_username: username,
			p_valid: audit.issues.length === 0,
			p_warnings: audit.warnings,
		});

		if (error) {
			console.error('Error recording score:', error);
			throw error;
		}

		return (data as { status: ScoreStatus }).status;
	},

	/** Keeps the achievements seen earned on an audited state, the only ones a Quark claim pays for, see claim_achievement_quarks. */
	async rememberAchievements(userId: string, achievementIds: string[]): Promise<void> {
		const { error } = await supabaseAdmin.rpc('remember_achievements', { p_achievement_ids: achievementIds, p_user_id: userId });

		if (error) {
			console.error('Error remembering achievements:', error);
			throw error;
		}
	},

	/** The latest state of each ranked player that passed the audit, and how many achievements it saw them earn. */
	async getAuditedPlayers() {
		const { data, error } = await supabaseAdmin
			.from('profiles')
			.select('id, score_snapshots(snapshot), verified_achievements(count)')
			.not('atoms', 'is', null)
			.not('atoms', 'in', '("","NaN","Infinity")')
			.eq('score_snapshots.status', 'valid')
			.order('received_at', { ascending: false, referencedTable: 'score_snapshots' })
			.limit(1, { referencedTable: 'score_snapshots' });

		if (error) {
			console.error('Error fetching audited players:', error);
			throw error;
		}

		return data;
	},

	/** The save stays server-side, the profile route only publishes the stats it reads from it. */
	async getPublicSave(userId: string) {
		const { data, error } = await supabaseAdmin
			.from('profiles')
			.select('created_at, save')
			.eq('id', userId)
			.maybeSingle();

		if (error) {
			console.error('Error fetching public save:', error);
			throw error;
		}

		return data;
	},
};

export const colliderService = {
	async get(userId: string | null): Promise<ColliderState> {
		const { data, error } = await supabaseAdmin.rpc('get_collider', {
			p_cooldown_seconds: COLLIDER_COOLDOWN_SECONDS,
			p_user_id: userId ?? undefined,
		});

		if (error) {
			console.error('Error fetching collider:', error);
			throw error;
		}

		return data as unknown as ColliderState;
	},

	async inject(userId: string): Promise<ColliderState & { status: 'cooldown' | 'ok' }> {
		const { data, error } = await supabaseAdmin.rpc('inject_collider', {
			p_cooldown_seconds: COLLIDER_COOLDOWN_SECONDS,
			p_user_id: userId,
		});

		if (error) {
			console.error('Error injecting into the collider:', error);
			throw error;
		}

		return data as unknown as ColliderState & { status: 'cooldown' | 'ok' };
	},
}

interface QuarkGrantResult {
	balance: number;
	status: 'already_claimed' | 'cap_reached' | 'ok';
}

interface QuarkPurchaseResult {
	balance: number;
	status: 'already_owned' | 'insufficient_balance' | 'ok';
}

interface QuarkRefundResult {
	balance: number;
	refunded?: number;
	status: 'no_purchase_record' | 'not_owned' | 'ok';
}

/** Every write goes through these RPCs so the daily cap, idempotency and refund-at-paid-price rules stay atomic in Postgres. */
export const quarksService = {
	/** Pays each requested achievement the server saw earned (`earnedIds` of this claim's audited state included), `claimed` lists the ones now in the ledger. */
	async claimAchievementQuarks(userId: string, achievementIds: string[], earnedIds: string[], reward: number): Promise<{ balance: number; claimed: string[]; granted: number }> {
		const { data, error } = await supabaseAdmin.rpc('claim_achievement_quarks', {
			p_achievement_ids: achievementIds,
			p_earned_ids: earnedIds,
			p_reward: reward,
			p_user_id: userId,
		});

		if (error) {
			console.error('Error claiming achievement quarks:', error);
			throw error;
		}

		return data as unknown as { balance: number; claimed: string[]; granted: number };
	},

	async grantQuarks(userId: string, delta: number, reason: string, ref: string, dailyCap?: number): Promise<QuarkGrantResult> {
		const { data, error } = await supabaseAdmin.rpc('grant_quarks', {
			p_user_id: userId,
			p_delta: delta,
			p_reason: reason,
			p_ref: ref,
			p_daily_cap: dailyCap,
		});

		if (error) {
			console.error('Error granting quarks:', error);
			throw error;
		}

		return data as unknown as QuarkGrantResult;
	},

	async purchaseItem(userId: string, itemId: string, cost: number): Promise<QuarkPurchaseResult> {
		const { data, error } = await supabaseAdmin.rpc('purchase_quark_item', {
			p_user_id: userId,
			p_item_id: itemId,
			p_cost: cost,
		});

		if (error) {
			console.error('Error purchasing quark item:', error);
			throw error;
		}

		return data as unknown as QuarkPurchaseResult;
	},

	async refundItem(userId: string, itemId: string): Promise<QuarkRefundResult> {
		const { data, error } = await supabaseAdmin.rpc('refund_quark_item', {
			p_user_id: userId,
			p_item_id: itemId,
		});

		if (error) {
			console.error('Error refunding quark item:', error);
			throw error;
		}

		return data as unknown as QuarkRefundResult;
	},

	async getBalance(userId: string) {
		const { data, error } = await supabaseAdmin
			.from('player_quarks')
			.select('balance')
			.eq('user_id', userId)
			.maybeSingle();

		if (error) {
			console.error('Error fetching quark balance:', error);
			throw error;
		}

		return data;
	},

	async getEntitlements(userId: string) {
		const { data, error } = await supabaseAdmin
			.from('player_entitlements')
			.select('item_id')
			.eq('user_id', userId);

		if (error) {
			console.error('Error fetching entitlements:', error);
			throw error;
		}

		return (data ?? []).map((row) => row.item_id);
	},

	async getClaimedAchievementIds(userId: string) {
		const { data, error } = await supabaseAdmin
			.from('quark_ledger')
			.select('ref')
			.eq('user_id', userId)
			.eq('reason', 'achievement');

		if (error) {
			console.error('Error fetching claimed achievements:', error);
			throw error;
		}

		return (data ?? []).map((row) => row.ref.replace('achievement:', ''));
	},

	async getClaimedQuestIds(userId: string, dayKey: string) {
		const dayStart = new Date(`${dayKey}T00:00:00.000Z`).toISOString();
		const { data, error } = await supabaseAdmin
			.from('quark_ledger')
			.select('ref')
			.eq('user_id', userId)
			.eq('reason', 'quest')
			.gte('created_at', dayStart);

		if (error) {
			console.error('Error fetching claimed quests:', error);
			throw error;
		}

		return (data ?? []).map((row) => row.ref.split(':').slice(2).join(':'));
	},

	async equipBanner(userId: string, itemId: string | null) {
		const { error } = await supabaseAdmin
			.from('profiles')
			.update({ equipped_banner: itemId })
			.eq('id', userId);

		if (error) {
			console.error('Error equipping banner:', error);
			throw error;
		}
	},

	async getEquipped(userId: string): Promise<{ equippedBanner: string | null; equippedThemes: Record<string, string> }> {
		const { data, error } = await supabaseAdmin
			.from('profiles')
			.select('equipped_banner, equipped_themes')
			.eq('id', userId)
			.maybeSingle();

		if (error) {
			console.error('Error fetching equipped cosmetics:', error);
			throw error;
		}

		return {
			equippedBanner: data?.equipped_banner ?? null,
			equippedThemes: (data?.equipped_themes as Record<string, string> | null) ?? {},
		};
	},

	/** Read-modify-write on a small per-user jsonb map, cosmetics don't need the RPC treatment of the balance-affecting Quark ops. */
	async equipTheme(userId: string, realmId: string, itemId: string | null): Promise<Record<string, string>> {
		const { equippedThemes: current } = await this.getEquipped(userId);
		const next = { ...current };

		if (itemId) next[realmId] = itemId; else delete next[realmId];

		const { error } = await supabaseAdmin.from('profiles').update({ equipped_themes: next }).eq('id', userId);

		if (error) {
			console.error('Error equipping theme:', error);
			throw error;
		}

		return next;
	},
}
