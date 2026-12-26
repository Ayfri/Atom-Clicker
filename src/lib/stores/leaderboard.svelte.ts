import { percentileOf } from '#data/rankings.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { browser, dev } from '$app/env';
import { supabaseAuth } from '#stores/supabaseAuth.svelte.js';
import type { GameState } from '#lib/types/game.js';
import type { LeaderboardEntry } from '#lib/types/leaderboard.js';
import { obfuscateClientData } from '#helpers/obfuscation.js';
import { getJSON, setItem } from '#helpers/safeLocalStorage.js';
import { toastStore } from '#stores/toasts.svelte.js';

export const REFRESH_INTERVAL = 150_000;
const RANKS_KEY = 'atomic-clicker-leaderboard-ranks';
/** Above the server's 20 s per-player limit, so an honest client never meets a 429 from a single tab. */
const MIN_UPDATE_INTERVAL = 60_000;
/** Just past the server's limit, for a run that a prestige ended before the server saw it. */
const ENDED_RUN_INTERVAL = 21_000;
/** Under the audit's 10 min clock tolerance: the new run is only credited the time since this one arrives, a longer wait would refuse it. */
const ENDED_RUN_MAX_AGE = 5 * 60_000;
/** A run the audit refuses keeps failing until it changes a lot, retrying it every minute only costs a full audit each time. */
const REJECTED_RETRY_INTERVAL = 5 * 60_000;
/** The server keeps a board this long, asking again sooner mostly returns the same one. */
const STALE_AFTER = 5 * 60_000;

const MIN_ATOMS_CHANGE_PERCENT = 0.05;

interface LeaderboardStats {
	/** Players with a score, which a leaderboard reset brings far below the account count. */
	rankedPlayers: number;
	/** Every account, the community upgrade scales with it. */
	totalUsers: number;
}

type ScoreVerdict = 'outdated' | 'rejected' | 'rolled_back' | 'valid';

interface LeaderboardData {
	entries: LeaderboardEntry[];
	stats: LeaderboardStats;
}

interface EndedRun {
	/** The live array, `state` only holds a copy. */
	achievements: string[];
	at: number;
	state: ReturnType<typeof gameManager.auditedState>;
	userId: string | undefined;
}

const prestigesOf = ({ totalElectronizesAllTime, totalIonizesAllTime, totalProtonisesAllTime }: Pick<GameState, 'totalElectronizesAllTime' | 'totalIonizesAllTime' | 'totalProtonisesAllTime'>) =>
	totalElectronizesAllTime + totalIonizesAllTime + totalProtonisesAllTime;

class LeaderboardStore {
	#board = $state.raw<LeaderboardEntry[]>([]);
	/** The server caches one board for everyone, so the player's own row is marked here, and again when they sign in or out. */
	entries = $derived.by(() => {
		const userId = supabaseAuth.isAuthenticated ? supabaseAuth.user?.id : undefined;
		return userId ? this.#board.map((entry) => (entry.userId === userId ? { ...entry, self: true } : entry)) : this.#board;
	});
	/** Bumped on every successful fetch, restarts the header's refresh countdown. */
	fetchedAt = $state(0);
	stats = $state.raw<LeaderboardStats>({ rankedPlayers: 0, totalUsers: 0 });
	isUpdating = $state(false);
	onlineCount = $derived(this.entries.reduce((count, entry) => count + (entry.is_online ? 1 : 0), 0));
	playerIndex = $derived(this.entries.findIndex((entry) => entry.self));
	playerRank = $derived(this.playerIndex >= 0 ? this.entries[this.playerIndex].rank : null);
	playerPercentile = $derived(this.percentile(this.playerRank));
	/** Ranks from the previous time the leaderboard was open, null on a first visit so no row claims to be new. */
	previousRanks = $state.raw<Record<string, number> | null>(null);

	/** The state just before a prestige, sent ahead of the new run: rate, level and tier achievements stop holding, unseen ones could never be claimed. */
	#endedRun: EndedRun | null = null;
	/** The achievements of the last state that passed, an unlock replaces the array. */
	#seenAchievements: string[] = [];
	#submittedAt = 0;
	/** Pushed back by every submission and by the server's answers (429 delay, 409 outdated game), the effect waits for it. */
	#nextSubmitAt = 0;
	#notified = new Set<ScoreVerdict>();
	#visiting = false;

	percentile(rank: number | null): number | null {
		return rank && this.stats.rankedPlayers ? percentileOf(rank, this.stats.rankedPlayers) : null;
	}

	/** Places climbed since the previous visit, positive when moving up, null for a player absent back then. */
	rankDelta(entry: LeaderboardEntry): number | null {
		const previous = entry.userId ? this.previousRanks?.[entry.userId] : undefined;
		return previous === undefined ? null : previous - entry.rank;
	}

	startVisit() {
		this.#visiting = true;
		this.previousRanks = getJSON<Record<string, number> | null>(RANKS_KEY, null);
	}

	endVisit() {
		this.#visiting = false;
	}

	#saveRanks() {
		setItem(RANKS_KEY, JSON.stringify(Object.fromEntries(this.entries.filter((entry) => entry.userId).map((entry) => [entry.userId, entry.rank]))));
	}

	/** Nothing on the main screen shows leaderboard data, so the list is only pulled once a panel asks for it, then when it gets old. */
	async ensureLoaded() {
		if (Date.now() - this.fetchedAt > STALE_AFTER) await this.fetchLeaderboard();
	}

	async fetchLeaderboard() {
		try {
			const response = await fetch('/api/leaderboard');
			if (!response.ok) throw new Error('Failed to fetch leaderboard');
			const data: LeaderboardData = await response.json();
			this.#board = data.entries;
			this.stats = data.stats;
			gameManager.totalUsers = data.stats.totalUsers;
			this.fetchedAt = Date.now();
			if (this.#visiting) this.#saveRanks();
		} catch (error) {
			console.error('Error fetching leaderboard:', error);
		}
	}

	/** The community upgrade needs the account count right after load, without opening the leaderboard. */
	async fetchPlayerCount() {
		try {
			const response = await fetch('/api/stats');
			if (response.ok) gameManager.totalUsers = ((await response.json()) as { totalUsers: number }).totalUsers;
		} catch (error) {
			console.warn('Error fetching player count:', error);
		}
	}

	/** A run that fails keeps failing on every submission until the next Protonize, so each verdict is told once per session. */
	#notifyOnce(key: ScoreVerdict, message: string) {
		if (this.#notified.has(key)) return;
		this.#notified.add(key);
		toastStore.warning({ duration: 15_000, message, title: 'Leaderboard' });
	}

	/** Dropped once too old, or when the game or the account it belongs to is no longer the one playing. */
	#waitingRun(): EndedRun | null {
		const run = this.#endedRun;
		if (run === null) return null;
		const { at, state, userId } = run;
		const current = userId === supabaseAuth.user?.id && state.startDate === gameManager.startDate && prestigesOf(state) < prestigesOf(gameManager);
		if (!current || Date.now() - at > ENDED_RUN_MAX_AGE) this.#endedRun = null;
		return this.#endedRun;
	}

	#keepEndedRun() {
		const { achievements } = gameManager;
		if (!supabaseAuth.isAuthenticated || achievements === this.#seenAchievements) return;
		if (gameManager.integrityFlagged || gameManager.saveIntegrityWarnings.length > 0) return;
		/** After two prestiges in a row, the first run is the one whose achievements no longer hold. */
		if (this.#waitingRun()) return;
		/** The server refused the last state or wants a reload, this one would fail too. */
		if (this.#nextSubmitAt > this.#submittedAt + MIN_UPDATE_INTERVAL) return;
		this.#endedRun = { achievements, at: Date.now(), state: $state.snapshot(gameManager.auditedState()), userId: supabaseAuth.user?.id };
		this.#nextSubmitAt = Math.min(this.#nextSubmitAt, this.#submittedAt + ENDED_RUN_INTERVAL);
	}

	/** Sends the whole game state, the server audits it and reads the score from it, see /api/leaderboard. */
	async updateScore() {
		/** Dev saves are edited freely through the DevTools, they never reach the leaderboard. */
		if (!browser || dev || this.isUpdating) return;
		if (gameManager.integrityFlagged || gameManager.saveIntegrityWarnings.length > 0) return;

		try {
			this.isUpdating = true;
			if (!supabaseAuth.isAuthenticated || !supabaseAuth.user) return;

			/** Before the token: without one, a waiting run would make the effect call back at once, forever. */
			this.#submittedAt = Date.now();
			this.#nextSubmitAt = this.#submittedAt + MIN_UPDATE_INTERVAL;
			const headers = await supabaseAuth.authHeaders();
			if (!('Authorization' in headers)) return;

			const endedRun = this.#waitingRun();
			const { achievements } = endedRun ?? gameManager;
			const data = {
				picture: supabaseAuth.avatarUrl ?? undefined,
				state: endedRun?.state ?? gameManager.auditedState(),
				username: supabaseAuth.displayName ?? 'Anonymous',
			};

			const response = await fetch('/api/leaderboard', {
				body: JSON.stringify(obfuscateClientData(data)),
				headers: { ...headers, 'Content-Type': 'application/json' },
				method: 'POST',
			});

			if (response.status === 409) {
				this.#nextSubmitAt = Infinity;
				this.#notifyOnce('outdated','The game was updated, reload the page to keep submitting your score.');
				return;
			}
			if (response.status === 429) {
				const { nextUpdateIn } = (await response.json()) as { nextUpdateIn: number };
				this.#nextSubmitAt = Date.now() + nextUpdateIn * 1000;
				return;
			}
			if (!response.ok) throw new Error('Failed to update leaderboard');

			const { issues, status } = (await response.json()) as { issues: string[]; status: ScoreVerdict };
			/** A prestige during the request leaves its own state here, and that one is still to send. */
			if (this.#endedRun === endedRun) this.#endedRun = null;
			if (status === 'valid') this.#seenAchievements = achievements;
			else this.#nextSubmitAt = Date.now() + REJECTED_RETRY_INTERVAL;
			if (status === 'rolled_back') {
				this.#notifyOnce(status,"This run couldn't be verified, so your leaderboard entry went back to your last verified score. Your next Protonize starts a run that counts again.");
			} else if (status === 'rejected') {
				this.#notifyOnce(status, "This run couldn't be verified, so it isn't submitted. Your leaderboard entry stays as it was.");
			}
			if (issues.length > 0) console.warn('Leaderboard checks failed:', issues);
		} catch (error) {
			console.error('Error updating leaderboard:', error);
		} finally {
			this.isUpdating = false;
		}
	}

	/** Submits the score on its own as atoms or the level move. */
	init() {
		if (dev) return;
		gameManager.beforePrestige = () => this.#keepEndedRun();
		let lastAtoms = 0;
		let lastLevel = 0;

		$effect(() => {
			const atoms = gameManager.atoms;
			const level = gameManager.playerLevel;
			if (!supabaseAuth.isAuthenticated || this.isUpdating || Date.now() < this.#nextSubmitAt) return;

			const atomsChange = Math.abs(atoms - lastAtoms) / Math.max(lastAtoms, 1);
			if (!this.#waitingRun() && lastAtoms !== 0 && atomsChange <= MIN_ATOMS_CHANGE_PERCENT && level === lastLevel) return;

			lastAtoms = atoms;
			lastLevel = level;
			this.updateScore();
		});
	}
}

export const leaderboard = new LeaderboardStore();
