import { browser, dev } from '$app/env';
import { ACHIEVEMENTS } from '#data/achievements.js';
import {
	DAILY_QUEST_COUNT,
	type DailyQuest,
	getDailyQuestCount,
	getQuestProgress,
	getQuestTarget,
	pickDailyQuests,
	QUEST_POOL,
	todayUtcDayKey,
} from '#data/dailyQuests.js';
import { APP_REWARD_QUARKS, MAX_ACHIEVEMENT_IDS_PER_REQUEST, QUARK_ACHIEVEMENT_REWARD } from '#data/quarks.js';
import { getQuarkShopItem } from '#data/quarkShop.js';
import type { RealmType } from '#data/realms.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { obfuscateClientData } from '#helpers/obfuscation.js';
import { getItem, setItem } from '#helpers/safeLocalStorage.js';
import { statsConfig } from '#helpers/stats.js';
import type { EffectSource } from '#lib/types/game.js';
import { supabaseAuth } from '#stores/supabaseAuth.svelte.js';
import { toastStore } from '#stores/toasts.svelte.js';

/** `claimed` lists the requested ids now paid, newly or before, the others stay claimable. */
interface AchievementClaim {
	balance: number;
	claimed: string[];
	granted: number;
}

const UNVERIFIED_CLAIM_TOAST = { message: "Some achievement rewards can't be verified yet, they stay claimable.", title: 'Quarks' };

interface QuarksApiState {
	balance: number;
	claimedAchievementIds: string[];
	claimedQuestIds: string[];
	dailyCap: number;
	dayKey: string;
	entitlements: string[];
	equippedBanner: string | null;
	equippedThemes: Partial<Record<RealmType, string>>;
	quests: DailyQuest[];
}

/** GameManager never imports this module: the simulation worker imports GameManager without auth or DOM, so this pushes into `quarkBoostSources`. */
class QuarksManager {
	/** Only known once `claimAppReward()` ran, which only happens inside the installed app. */
	appRewardClaimed = $state(false);
	balance = $state(0);
	claimedAchievementIds = $state.raw<string[]>([]);
	claimedQuestIds = $state.raw<string[]>([]);
	dayKey = $state('');
	/**
	 * DevTools-only local mode: every method works in memory and skips the network. Never persisted (not in the save, not in localStorage),
	 * and `setDevOverride` refuses outside `dev` as defence in depth, so it cannot survive into a production build.
	 */
	devOverride = $state(false);
	entitlements = $state.raw<string[]>([]);
	equippedBanner = $state<string | null>(null);
	equippedThemes = $state.raw<Partial<Record<RealmType, string>>>({});
	hasSynced = $state(false);
	lastSyncError = $state<string | null>(null);
	loading = $state(false);
	pendingActions = $state.raw<string[]>([]);
	quests = $state.raw<DailyQuest[]>(QUEST_POOL.slice(0, DAILY_QUEST_COUNT));
	private syncPromise: Promise<void> | null = null;
	/** Rewards the server can't verify stay claimable and every claim reports them again, so the notice shows once per page session. */
	private unverifiedNoticeShown = false;

	dailyQuestCount = $derived(getDailyQuestCount(this.entitlements));

	dailyQuestContext = $derived(gameManager.dailyQuestContext(this.dailyQuestCount > DAILY_QUEST_COUNT));

	ownedBoostSources = $derived.by<EffectSource[]>(() =>
		this.entitlements.flatMap(id => {
			const item = getQuarkShopItem(id);
			return item?.effects ? [{ effects: item.effects, id: item.id, name: item.name }] : [];
		}),
	);

	claimableQuestCount = $derived(this.quests.filter(quest => !this.claimedQuestIds.includes(quest.id) && this.isQuestComplete(quest)).length);

	hasClaimableQuest = $derived(this.claimableQuestCount > 0);

	setDevOverride(value: boolean) {
		if (!dev) return;
		this.devOverride = value;
		if (value) void this.sync();
	}

	isActionPending(actionId: string): boolean {
		return this.pendingActions.includes(actionId);
	}

	/** The equipped theme of a realm, undefined when none is. */
	theme(realm: RealmType) {
		const id = this.equippedThemes[realm];
		return id ? getQuarkShopItem(id)?.theme : undefined;
	}

	clear() {
		this.appRewardClaimed = false;
		this.balance = 0;
		this.claimedAchievementIds = [];
		this.claimedQuestIds = [];
		this.dayKey = '';
		this.entitlements = [];
		this.equippedBanner = null;
		this.equippedThemes = {};
		this.hasSynced = false;
		this.lastSyncError = null;
		this.quests = QUEST_POOL.slice(0, DAILY_QUEST_COUNT);
		this.applyBoostEffects();
	}

	/** Pushes the owned boost effects and entitlements into GameManager, called whenever `entitlements` changes. */
	private applyBoostEffects() {
		gameManager.quarkBoostSources = this.ownedBoostSources;
		gameManager.quarkEntitlements = this.entitlements;
	}

	isQuestComplete(quest: DailyQuest): boolean {
		return this.getProgress(quest) >= this.getTarget(quest);
	}

	getTarget(quest: DailyQuest): number {
		const frozen = gameManager.dailyStats.questTargets[quest.id];
		if (typeof frozen === 'number') return frozen;
		/** Not frozen yet (before the first sync), so it falls back to a live estimate. */
		return getQuestTarget(quest, this.dailyQuestContext);
	}

	getProgress(quest: DailyQuest): number {
		if (quest.metric === 'otherDailyQuestsCompleted') {
			return this.quests.filter(otherQuest => otherQuest.id !== quest.id && this.isQuestComplete(otherQuest)).length;
		}
		return getQuestProgress(quest.metric, gameManager.dailyStats);
	}

	private selectDailyQuests(dayKey: string): DailyQuest[] {
		const storedQuestIds = gameManager.dailyStats.dayKey === dayKey ? gameManager.dailyStats.questIds ?? [] : [];
		if (storedQuestIds.length === this.dailyQuestCount) {
			return storedQuestIds.map(id => QUEST_POOL.find(quest => quest.id === id)).filter((quest): quest is DailyQuest => !!quest);
		}
		return pickDailyQuests(dayKey, this.dailyQuestCount, this.dailyQuestContext);
	}

	private persistDailyQuestSelection(dayKey: string) {
		if (gameManager.dailyStats.dayKey !== dayKey || gameManager.dailyStats.questIds?.length === this.quests.length) return;

		const questTargets = { ...gameManager.dailyStats.questTargets };
		for (const quest of this.quests) {
			questTargets[quest.id] ??= this.getTarget(quest);
		}

		gameManager.dailyStats = {
			...gameManager.dailyStats,
			questIds: this.quests.map(quest => quest.id),
			questTargets
		};
	}

	private async authHeaders(): Promise<Record<string, string> | null> {
		if (!browser || !supabaseAuth.isAuthenticated) return null;
		const headers = await supabaseAuth.authHeaders();
		return 'Authorization' in headers ? { ...headers, 'Content-Type': 'application/json' } : null;
	}

	private rolloverDailyStatsIfNeeded(serverDayKey: string) {
		if (gameManager.dailyStats.dayKey === serverDayKey) return;

		/** `getTarget` would still read yesterday's frozen targets here. */
		const questTargets: Record<string, number> = {};
		for (const quest of this.quests) {
			questTargets[quest.id] = getQuestTarget(quest, this.dailyQuestContext);
		}

		gameManager.dailyStats = {
			...statsConfig.dailyStats.defaultValue,
			dayKey: serverDayKey,
			questIds: this.quests.map(quest => quest.id),
			questTargets
		};
	}

	async sync() {
		if (this.syncPromise) return this.syncPromise;
		this.syncPromise = this.syncInternal();
		try {
			await this.syncPromise;
		} finally {
			this.syncPromise = null;
		}
	}

	private async syncInternal() {
		if (!browser) return;

		if (this.devOverride) {
			const dayKey = todayUtcDayKey();
			this.dayKey = dayKey;
			this.quests = this.selectDailyQuests(dayKey);
			this.rolloverDailyStatsIfNeeded(dayKey);
			this.persistDailyQuestSelection(dayKey);
			this.hasSynced = true;
			return;
		}
		if (!supabaseAuth.isAuthenticated) {
			this.clear();
			return;
		}

		this.loading = true;
		this.hasSynced = false;
		try {
			const headers = await this.authHeaders();
			if (!headers) {
				this.clear();
				return;
			}
			const response = await fetch('/api/quarks', { headers });
			if (!response.ok) throw new Error(`Sync failed with status ${response.status}`);

			const data: QuarksApiState = await response.json();
			this.balance = data.balance;
			this.claimedAchievementIds = data.claimedAchievementIds;
			this.claimedQuestIds = data.claimedQuestIds;
			this.dayKey = data.dayKey;
			this.entitlements = data.entitlements;
			this.equippedBanner = data.equippedBanner;
			this.equippedThemes = data.equippedThemes;
			/** Quests carry a `description` function JSON can't transport, so they are recomputed from the seeded pool instead of the wire payload. */
			this.quests = this.selectDailyQuests(data.dayKey);
			this.persistDailyQuestSelection(data.dayKey);
			this.lastSyncError = null;
			this.hasSynced = true;
			this.applyBoostEffects();

			this.rolloverDailyStatsIfNeeded(data.dayKey);
		} catch (error) {
			const message = error instanceof Error ? error.message : 'Unknown sync error';
			this.lastSyncError = message;
			toastStore.error({ message: 'Could not sync Quarks with the server.', title: 'Quarks sync failed' });
		} finally {
			this.loading = false;
		}
	}

	private async postAction<T>(path: string, body: Record<string, unknown>, actionId: string): Promise<T | null> {
		if (this.isActionPending(actionId)) return null;
		this.pendingActions = [...this.pendingActions, actionId];
		try {
			const headers = await this.authHeaders();
			if (!headers) {
				toastStore.error({ message: 'Sign in to use Quarks.', title: 'Not signed in' });
				return null;
			}

			const response = await fetch(path, {
				body: JSON.stringify(obfuscateClientData(body)),
				headers,
				method: 'POST',
			});
			const result = await response.json();
			if (!response.ok) {
				toastStore.error({ message: result.error ?? 'Request failed.', title: 'Quarks' });
				return null;
			}
			return result as T;
		} catch {
			toastStore.error({ message: 'Network error while talking to Quarks.', title: 'Quarks' });
			return null;
		} finally {
			this.pendingActions = this.pendingActions.filter(id => id !== actionId);
		}
	}

	async claimQuest(questId: string) {
		if (this.devOverride) {
			if (this.claimedQuestIds.includes(questId)) return;
			const quest = this.quests.find(q => q.id === questId);
			if (!quest) return;
			this.balance += quest.reward;
			this.claimedQuestIds = [...this.claimedQuestIds, questId];
			return;
		}

		const result = await this.postAction<{ balance: number; status: string }>('/api/quarks/claim', { questId }, `claim-quest:${questId}`);
		if (!result) return;

		if (result.status === 'ok') {
			this.balance = result.balance;
			this.claimedQuestIds = [...this.claimedQuestIds, questId];

			const quest = this.quests.find(q => q.id === questId);

			toastStore.info({
				message: quest
					? quest.description(this.getTarget(quest))
					: 'Quest claimed.',
				title: '+1 Quark'
			});
		} else if (result.status === 'already_claimed') {
			this.claimedQuestIds = [...new Set([...this.claimedQuestIds, questId])];
		}
	}

	/** Resolves to the Quarks the server granted, 0 when nothing was claimed. */
	async claimAchievement(achievementId: string): Promise<number> {
		if (this.claimedAchievementIds.includes(achievementId)) return 0;
		if (this.devOverride) return this.claimAchievementsLocally([achievementId]);
		const result = await this.postAction<AchievementClaim>('/api/quarks/achievement', {
			achievementIds: [achievementId],
			state: gameManager.auditedState(),
		}, `claim-achievement:${achievementId}`);
		if (!result) return 0;

		this.balance = result.balance;
		this.claimedAchievementIds = [...new Set([...this.claimedAchievementIds, ...result.claimed])];
		if (result.granted > 0) {
			toastStore.info({ message: 'Achievement reward claimed.', title: '+1 Quark' });
		}
		if (!result.claimed.includes(achievementId)) this.noticeUnverified();
		return result.granted;
	}

	/** Sent in batches of the server's request limit, stopping at the first one that fails. Resolves to the Quarks the server granted, 0 when nothing was claimed. */
	async claimAchievements(achievementIds: string[]): Promise<number> {
		const idsToClaim = achievementIds.filter(id => !this.claimedAchievementIds.includes(id));
		if (idsToClaim.length === 0) return 0;
		if (this.devOverride) return this.claimAchievementsLocally(idsToClaim);

		let granted = 0;
		let unverified = false;
		for (let start = 0; start < idsToClaim.length; start += MAX_ACHIEVEMENT_IDS_PER_REQUEST) {
			const batch = idsToClaim.slice(start, start + MAX_ACHIEVEMENT_IDS_PER_REQUEST);
			const result = await this.postAction<AchievementClaim>('/api/quarks/achievement', { achievementIds: batch, state: gameManager.auditedState() }, 'claim-achievements');
			if (!result) break;

			this.balance = result.balance;
			this.claimedAchievementIds = [...new Set([...this.claimedAchievementIds, ...result.claimed])];
			granted += result.granted;
			unverified ||= batch.some(id => !result.claimed.includes(id));
		}
		if (granted > 0) {
			toastStore.info({ message: `${granted} achievement rewards claimed.`, title: `+${granted} Quarks` });
		}
		if (unverified) this.noticeUnverified();
		return granted;
	}

	private noticeUnverified() {
		if (this.unverifiedNoticeShown) return;
		this.unverifiedNoticeShown = true;
		toastStore.info(UNVERIFIED_CLAIM_TOAST);
	}

	private claimAchievementsLocally(achievementIds: string[]): number {
		const granted = achievementIds.filter(id => Object.hasOwn(ACHIEVEMENTS, id)).length * QUARK_ACHIEVEMENT_REWARD;
		this.balance += granted;
		this.claimedAchievementIds = [...new Set([...this.claimedAchievementIds, ...achievementIds])];
		return granted;
	}

	/** The server pays it once per account, the local key only spares this device a request on every sync. */
	async claimAppReward() {
		const userId = supabaseAuth.user?.id;
		if (this.devOverride || !userId) return;

		const key = `appRewardClaimed:${userId}`;
		if (getItem(key)) {
			this.appRewardClaimed = true;
			return;
		}

		const result = await this.postAction<{ balance: number; status: 'already_claimed' | 'cap_reached' | 'ok' }>('/api/quarks/app-reward', {}, 'claim-app-reward');
		if (!result) return;

		setItem(key, 'true');
		this.appRewardClaimed = true;
		this.balance = result.balance;
		if (result.status === 'ok') {
			toastStore.info({ message: 'Thanks for playing from the installed app.', title: `+${APP_REWARD_QUARKS} Quarks` });
		}
	}

	async collectHiggsBoson() {
		if (this.devOverride) {
			if (Math.random() < 1 / 300) this.balance += 1;
			return;
		}
		if (!supabaseAuth.isAuthenticated) return;

		const result = await this.postAction<{ balance?: number; granted: number }>('/api/quarks/higgs', {}, 'collect-higgs');
		if (!result) return;

		if (typeof result.balance === 'number') this.balance = result.balance;
		if (result.granted > 0) {
			toastStore.info({ message: 'A Higgs Boson released a Quark.', title: '+1 Quark' });
		}
	}

	async purchase(itemId: string) {
		if (this.devOverride) {
			if (this.entitlements.includes(itemId)) return;
			const item = getQuarkShopItem(itemId);
			if (!item) return;
			this.balance -= item.cost;
			this.entitlements = [...this.entitlements, itemId];
			this.quests = this.selectDailyQuests(this.dayKey);
			this.applyBoostEffects();
			return;
		}

		const result = await this.postAction<{ balance: number; status: string }>('/api/quarks/purchase', { itemId }, `purchase:${itemId}`);
		if (!result) return;

		if (result.status === 'ok') {
			this.balance = result.balance;
			this.entitlements = [...this.entitlements, itemId];
			this.quests = this.selectDailyQuests(this.dayKey);
			this.applyBoostEffects();
		} else {
			toastStore.error({ message: result.status.replaceAll('_', ' '), title: 'Purchase failed' });
		}
	}

	async refund(itemId: string) {
		const item = getQuarkShopItem(itemId);
		if (item?.type === 'theme' || item?.type === 'banner') return;

		if (this.devOverride) {
			if (!this.entitlements.includes(itemId) || !item) return;
			this.balance += item.cost;
			this.entitlements = this.entitlements.filter(id => id !== itemId);
			this.quests = this.selectDailyQuests(this.dayKey);
			this.applyBoostEffects();
			return;
		}

		const result = await this.postAction<{ balance: number; refunded?: number; status: string }>('/api/quarks/refund', { itemId }, `refund:${itemId}`);
		if (!result) return;

		if (result.status === 'ok') {
			this.balance = result.balance;
			this.entitlements = this.entitlements.filter(id => id !== itemId);
			this.quests = this.selectDailyQuests(this.dayKey);
			this.applyBoostEffects();
		} else {
			toastStore.error({ message: result.status.replaceAll('_', ' '), title: 'Refund failed' });
		}
	}

	/** DevTools-only: previews a theme locally without touching the server. */
	previewTheme(realmId: RealmType, itemId: string | null) {
		if (!dev) return;
		const next = { ...this.equippedThemes };
		if (itemId) next[realmId] = itemId;
		else delete next[realmId];
		this.equippedThemes = next;
	}

	async equipTheme(realmId: RealmType, itemId: string | null) {
		if (this.devOverride) {
			this.previewTheme(realmId, itemId);
			return;
		}

		const result = await this.postAction<{ equippedThemes: Partial<Record<RealmType, string>> }>('/api/quarks/equip-theme', {
			itemId,
			realmId,
		}, `equip-theme:${realmId}`);
		if (!result) return;

		this.equippedThemes = result.equippedThemes;
	}

	/** DevTools-only: previews a banner locally without touching the server. */
	previewBanner(itemId: string | null) {
		if (!dev) return;
		this.equippedBanner = itemId;
	}

	async equipBanner(itemId: string | null) {
		if (this.devOverride) {
			this.previewBanner(itemId);
			return;
		}

		const result = await this.postAction<{ equippedBanner: string | null }>('/api/quarks/equip-banner', { itemId }, 'equip-banner');
		if (!result) return;

		this.equippedBanner = result.equippedBanner;
	}
}

export const quarksManager = new QuarksManager();
