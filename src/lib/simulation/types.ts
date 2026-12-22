import type { GeneratorType } from '#data/generators.js';

export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;

export interface BenchmarkConfig {
	botBehavior: BotBehavior;
	name: string;
	prestigeStrategy: PrestigeStrategy;
	/** Seeds the engine's power-up draws. Two runs of the same config and seed are identical. */
	seed?: number;
	snapshotInterval: number;
	targetHours: number;
	tickRate: number;
}

/** When set, bot only clicks during active windows (e.g. 15 min active / 45 min inactive per hour). */
export interface ActivityPattern {
	activeMinutes: number;
	inactiveMinutes: number;
}

export interface BotBehavior {
	activityPattern?: ActivityPattern;
	autoBuy: boolean;
	autoBuyGenerators: boolean;
	autoBuyPhotonUpgrades: boolean;
	autoBuySkills: boolean;
	autoBuyUpgrades: boolean;
	buyStrategy: 'balanced' | 'cheapest' | 'mostEfficient';
	clicksPerSecond: number;
	/** Bot game knowledge 0-1. Blends the naive base-rate generator ranking (0) with the real marginal gain per atom spent (1). */
	gameKnowledge: number;
	/** Max buy+prestige actions per tick. undefined = no limit (Automated). */
	maxActionsPerTick?: number;
	/** Max protonises+electronizes per active window. undefined = no limit. */
	maxPrestigesPerActiveWindow?: number;
	questBehavior: QuestBehavior;
}

/** How a bot engages with daily quests: never claims, claims whatever completes naturally, or steers toward targets. */
export type QuestBehavior = 'dedicated' | 'ignore' | 'passive';

export interface QuestOutcome {
	completed: number;
	lastProgress: number;
	lastTarget: number;
	offered: number;
}

/** Thresholds are ratios against the previous run's gain, not absolute counts: reset once the next run is worth Nx the last. */
export interface PrestigeStrategy {
	autoElectronize: boolean;
	autoProtonise: boolean;
	electronizeThreshold: number;
	protoniseThreshold: number;
}

export interface SimulationSnapshot {
	achievements: number;
	actionCounts: Partial<Record<SimulationActionType, number>>;
	/** Only the types the report inspects by id (upgrade, skill, photon_upgrade). Volume types are counted in actionCounts. */
	actions: SimulationAction[];
	atoms: number;
	atomsCurrencyBoost: number;
	atomsEarnedAllTime: number;
	atomsPerClick: number;
	atomsPerSecond: number;
	/** APS with the power-up bonus divided back out: a live power-up otherwise reads as a 5x jump in the growth curve. */
	atomsPerSecondRaw: number;
	bonusMultiplier: number;
	boostPointsUsed: number;
	clicks: number;
	/** Absent on reports saved before the Cosmos was tracked. */
	cosmos?: CosmosSnapshot;
	dayNumber: number;
	electronizes: number;
	electrons: number;
	excitedPhotons: number;
	excitedPhotonsEarned: number;
	generatorLevelFactors: Partial<Record<GeneratorType, number>>;
	generatorLevels: number;
	/** Seconds until one more unit has paid for itself, the wait to afford it included: the lowest is the right buy. */
	generatorPaybacks: Partial<Record<GeneratorType, number>>;
	generatorProductions: Partial<Record<GeneratorType, number>>;
	generatorUpgradeFactors: Partial<Record<GeneratorType, number>>;
	generators: Record<GeneratorType, number>;
	generatorsEverPurchased: string[];
	generatorsPurchased: number;
	globalAchievementMultiplier: number;
	globalFlatMultiplier: number;
	globalLevelMultiplier: number;
	globalMultiplier: number;
	groupContributions: {
		achievementMul: number[];
		globalBoostTiers: number[];
		levelBoost: number[];
		protonBoost: number[];
		protoniseBoost: number[];
	};
	globalProtonBoostMultiplier: number;
	globalProtoniseMultiplier: number;
	globalSkillsMultiplier: number;
	/** Peak APS with the power-up bonus divided out, tracked per tick. Monotonic, so a prestige reset cannot fake a stall. */
	peakAtomsPerSecond: number;
	photons: number;
	photonsEarned: number;
	photonsExpired: number;
	photonUpgradeLevels: number;
	playerLevel: number;
	protons: number;
	protonises: number;
	quarks: number;
	quarksFromAchievements: number;
	quarksFromQuests: number;
	/** Per quest id, the latest day's target and progress show how far a missed quest was. */
	questBreakdown: Record<string, QuestOutcome>;
	questsCompletedToday: number;
	questsCompletedTotal: number;
	questsOfferedTotal: number;
	radiationMultiplier: number;
	skills: number;
	stabilityMultiplier: number;
	timestamp: number;
	totalGenerators: number;
	totalUpgrades: number;
	totalXP: number;
	upgrades: number;
}

export interface CosmosSnapshot {
	aperture: number;
	/** Multiplier the discovered objects and their studies put on each stat they boost. */
	boosts: Record<string, number>;
	discovered: number;
	instruments: number;
	ionizes: number;
	starlight: number;
	starlightEarned: number;
	starlightPerSecond: number;
	studyLevels: number;
}

export type SimulationActionType =
	| 'achievement'
	| 'chromatic_upgrade'
	| 'cosmos'
	| 'currency_boost'
	| 'electronize'
	| 'galaxy'
	| 'generator'
	| 'ionize'
	| 'overdrive'
	| 'periodic'
	| 'photon_upgrade'
	| 'power_up'
	| 'protonise'
	| 'radiation_upgrade'
	| 'skill'
	| 'upgrade';

/** Action types kept in full on a snapshot; the rest only survive as counts and inside spike windows. */
export const DETAILED_ACTION_TYPES: ReadonlySet<SimulationActionType> = new Set<SimulationActionType>([
	'photon_upgrade',
	'skill',
	'upgrade',
]);

export interface SimulationAction {
	apsDelta?: number;
	details?: string;
	isFirstPurchase?: boolean;
	timestamp: number;
	type: SimulationActionType;
}

export function totalActionCount(counts: SimulationSnapshot['actionCounts'] | undefined): number {
	if (!counts) return 0;
	let total = 0;
	for (const count of Object.values(counts)) total += count ?? 0;
	return total;
}

export interface MilestoneDefinition {
	description: string;
	id: string;
	name: string;
	/** Marks the arrival of a new gameplay system, the rungs of the progression ladder. */
	system?: boolean;
}

export interface MilestoneHit {
	dayReached: number;
	milestone: MilestoneDefinition;
	timeReached: number;
}

export interface SpikeEvent {
	actions: SimulationAction[];
	apsEnd: number;
	apsStart: number;
	avgRatePerMin: number;
	peakRatePerMin: number;
	timestamp: number;
}

/** A stretch of active play where the bot found nothing to buy or reset, measured in active time only. */
export interface IdleGap {
	/** Active milliseconds spent waiting, an AFK window inside the gap does not count. */
	activeMs: number;
	end: number;
	start: number;
}

/** Reset layers from shallowest to deepest. */
export const PRESTIGE_LAYERS = ['protonise', 'electronize', 'ionize'] as const;

export interface PrestigeEvent {
	gain: number;
	/** APS with the power-up bonus divided out, read just before the reset. */
	rawAps: number;
	/** Time since the previous reset of the same or a deeper layer, the length of the run this reset ends. */
	runMs: number;
	skills: number;
	timestamp: number;
	type: (typeof PRESTIGE_LAYERS)[number];
}

/** What the next discovery waits on: the signal being observed, an Aperture level, an instrument to buy or one being built. */
export type CosmosBlocker = 'aperture' | 'instrument' | 'observe' | 'research' | 'widening';

export interface CosmosEvent {
	/** Object or instrument id, Aperture level, or the Starlight an Ionize flashed. */
	detail: string;
	kind: 'aperture' | 'discover' | 'instrument' | 'ionize';
	starlightPerSecond: number;
	timestamp: number;
}

export interface CosmosInsights {
	/** Time spent on each blocker while the Cosmos is open and the sky still has something to discover. */
	blockedMs: Record<CosmosBlocker, number>;
	events: CosmosEvent[];
	/** First Ionize, null when the run never opened the Cosmos. */
	openedAt: number | null;
}

/** Run-wide pacing data. Optional because reports saved before it existed are still loaded from history. */
export interface RunInsights {
	activeMs: number;
	cosmos?: CosmosInsights;
	idleGaps: IdleGap[];
	prestiges: PrestigeEvent[];
}

export interface SimulationResult {
	cancelled: boolean;
	config: BenchmarkConfig;
	durationMs: number;
	insights?: RunInsights;
	milestones: MilestoneHit[];
	snapshots: SimulationSnapshot[];
	spikes: SpikeEvent[];
}

export interface SimulationProgress {
	currentHour: number;
	estimatedTimeLeft: number;
	/** Only what happened since the previous callback: resending whole arrays every time is quadratic. */
	newMilestones: MilestoneHit[];
	newSnapshots: SimulationSnapshot[];
	newSpikes: SpikeEvent[];
	percent: number;
	ticksPerSecond: number;
	totalHours: number;
}
