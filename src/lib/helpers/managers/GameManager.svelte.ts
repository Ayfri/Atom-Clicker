import { dev } from '$app/env';
import { ACHIEVEMENTS, ACHIEVEMENT_ENTRIES } from '#data/achievements.js';
import { CHERENKOV_DROP, CHERENKOV_MIN, CHROMATIC, CHROMATIC_BASE_SPAWN_INTERVAL, CHROMATIC_COLORS, CHROMATIC_UPGRADES, type ChromaticColor } from '#data/chromatic.js';
import { OBSERVE_APS_SECONDS } from '#data/cosmos.js';
import { CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
import { COSMOS_QUEST_SECONDS, type DailyQuestContext, type DailyStats } from '#data/dailyQuests.js';
import { createDefaultFeatureState, FeatureTypes } from '#data/features.js';
import { type GeneratorType, GENERATOR_LEVEL_UP_COST, GENERATOR_TYPES, GENERATORS, getGeneratorLevelMultiplier } from '#data/generators.js';
import { NEUTRINO_SKIP_MS } from '#data/neutrinos.js';
import { ALL_PHOTON_UPGRADES, getPhotonUpgradeCost } from '#data/photonUpgrades.js';
import { POWER_UP_DEFAULT_INTERVAL, POWER_UP_MIN_INTERVAL } from '#data/powerUp.js';
import { REALMS, type RealmType, RealmTypes } from '#data/realms.js';
import { SKILL_UPGRADES } from '#data/skillTree.js';
import { KEEP_GENERATOR_UPGRADES, UPGRADES } from '#data/upgrades.js';
import { checkStatePlausibility } from '#helpers/audit/plausibility.js';
import { BALANCE_VERSION, maxRunAtoms, measureRunBounds, RUN_BOUND_SLACK, runSeconds } from '#helpers/audit/runBounds.js';
import { EffectTable, mul } from '#helpers/effects.js';
import { AutoPrestige } from '#helpers/managers/autoPrestige.js';
import { chromaticManager } from '#helpers/managers/ChromaticManager.svelte.js';
import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
import { steerReactor } from '#helpers/managers/reactorAutopilot.js';
import { TutorialManager } from '#helpers/managers/TutorialManager.svelte.js';
import { clamp } from '#helpers/math.js';
import { perfTracker } from '#helpers/perf/perfTracker.js';
import { setItem } from '#helpers/safeLocalStorage.js';
import { applyOfflineProgress } from '#helpers/save/offlineProgress.js';
import { SAVE_KEY, SAVE_VERSION, loadSavedState, serializeSaveState } from '#helpers/save/saves.js';
import { LAYERS, type LayerType, statsConfig } from '#helpers/stats.js';
import { levelFromTotalXP, totalXPForLevel, xpForLevel } from '#helpers/xp.js';
import {
	APP_PRODUCTION_MULTIPLIER,
	AUTO_BUY_BULK,
	ELECTRONS_PROTONS_REQUIRED,
	GENERATOR_COST_MULTIPLIER,
	MAX_BOOST_POINTS,
	OVERDRIVE_COST,
	OVERDRIVE_MULTIPLIER,
	OVERDRIVE_PERIOD_MS,
	PROTONS_ATOMS_REQUIRED,
	XP_PER_ATOM,
} from '#lib/constants.js';
import type {
	ChromaticState,
	CosmosState,
	CurrencyBoosts,
	EffectSource,
	GalaxyState,
	GameState,
	Generator,
	OfflineProgressSummary,
	OverdriveSlot,
	PeriodicState,
	PowerUp,
	Price,
	RealmState,
	Settings,
	SkillUpgrade,
} from '#lib/types/game.js';
import { numberNotation } from '#lib/utils.js';
import { saveRecovery } from '#stores/saveRecovery.svelte.js';
import { toastStore } from '#stores/toasts.svelte.js';

const AUTO_PURCHASE_BASE_INTERVAL = 30_000;
const LEGACY_BACKUP_KEY = 'atomic-clicker-save-legacy-backup';
const AUTO_PURCHASE_MIN_INTERVAL = 1000;
const STABILITY_BASE_TIME_MS = 600_000;

/** `tick` already drops expired power-ups on `clock`, so this timer only adds sub-second precision and must never hold a headless runtime open. */
function scheduleExpiry(callback: () => void, delay: number) {
	const timer = setTimeout(callback, delay) as ReturnType<typeof setTimeout> & { unref?: () => void };
	timer.unref?.();
}

export class GameManager {
	achievements = $state.raw<string[]>([]);
	activePowerUps = $state.raw<PowerUp[]>([]);
	/** Guards dailyStats increments during applyOfflineProgress, which reuses purchaseGenerator/purchaseUpgrade directly. */
	applyingOfflineProgress = false;
	autoPrestige = new AutoPrestige();
	balanceVersion = $state(BALANCE_VERSION);
	/** Set by RealmManager, which GameManager never imports: a loaded save can lock the Table, so what shows it closes first. */
	beforeLoad: () => void = () => {};
	/** The simulation swaps this for its own clock, a 24h benchmark run finishes in seconds of wall time. */
	clock: () => number = () => Date.now();
	/** Pushed in by ColliderManager, it stays at 0 in the simulation, which has no server to read the shared counter from. */
	colliderBonus = $state(0);
	currencyBoosts = $state.raw<CurrencyBoosts>({});
	dailyStats = $state.deep<DailyStats>(structuredClone(statsConfig.dailyStats.defaultValue));
	generators = $state.raw<Partial<Record<GeneratorType, Generator>>>({});
	highestAPS = $state(0);
	/** Best rate since the last Electronize, which sets the daily atoms quest: the all-time best can sit 60+ orders above a fresh run. */
	highestAPSRun = $state(0);
	inGameTime = $state(0);
	/** Pushed in by the install store while the game runs as the installed app, never saved. */
	installedApp = $state(false);
	/** Saved and sticky: the next save re-signs an edited payload, so a reload would otherwise clear a checksum mismatch. */
	integrityFlagged = $state(false);
	/** Generator counts a retention upgrade carried into this run, the leaderboard audit leaves them out of what the run spent. */
	keptGenerators = $state.raw<Partial<Record<GeneratorType, number>>>({});
	lastInteractionTime = $state(Date.now());
	lastSave = $state(Date.now());
	offlineProgressSummary = $state.raw<OfflineProgressSummary | null>(null);
	overdrive = $state.raw<Partial<Record<GeneratorType, OverdriveSlot>>>({});
	photonUpgrades = $state.raw<Record<string, number>>({});
	powerUpsCollected = $state(0);
	/** Pushed in by QuarksManager, which GameManager never imports so the simulation worker stays free of fetch and auth code. */
	quarkBoostSources = $state.raw<EffectSource[]>([]);
	/** Owned Quark shop item ids, gating prestige-persistence behaviors the effect pipeline can't express. */
	quarkEntitlements = $state.raw<string[]>([]);
	realms = $state.deep<Record<string, RealmState>>(structuredClone(statsConfig.realms.defaultValue));
	runStartedAt = $state(Date.now());
	saveIntegrityWarnings = $state.raw<string[]>([]);
	selectedRealmId = $state<RealmType>(RealmTypes.ATOMS);
	settings = $state.deep<Settings>(structuredClone(statsConfig.settings.defaultValue));
	skillUpgrades = $state.raw<string[]>([]);
	startDate = $state(Date.now());
	/** Clock of the last tick: stability reads this, not the live clock, which every click would move by a few ms and rerun the whole production chain. */
	tickTime = $state(Date.now());
	totalClicksAllTime = $state(0);
	totalClicksRun = $state(0);
	totalElectronizesAllTime = $state(0);
	totalElectronizesRun = $state(0);
	totalGeneratorsPurchasedAllTime = $state(0);
	totalProtonisesAllTime = $state(0);
	totalProtonisesRun = $state(0);
	totalUpgradesPurchasedAllTime = $state(0);
	/** Every account, pushed in by the leaderboard store on the client and by the audit on the server, never read from a save. */
	totalUsers = $state(0);
	totalXP = $state(0);
	tutorialManager = new TutorialManager();
	upgrades = $state.raw<string[]>([]);

	private gameInterval: ReturnType<typeof setInterval> | null = null;

	get atoms() {
		return currenciesManager.getAmount(CurrenciesTypes.ATOMS);
	}

	/** ChromaticManager owns the colored photon state, these accessors only expose it to the save and reset loops. */
	get chromatic(): ChromaticState {
		return chromaticManager.getState();
	}
	set chromatic(state: ChromaticState) {
		chromaticManager.loadState(state);
	}

	get chromaticUpgrades() {
		return chromaticManager.upgradeLevels;
	}
	set chromaticUpgrades(levels: Record<string, number>) {
		chromaticManager.upgradeLevels = levels;
	}

	/** CosmosManager owns the discoveries, this accessor only exposes them to the save and reset loops. */
	get cosmos(): CosmosState {
		return cosmosManager.getState();
	}
	set cosmos(state: CosmosState) {
		cosmosManager.loadState(state);
	}

	/** GalaxyManager owns the shipyard, this accessor only exposes it to the save and reset loops. */
	get galaxy(): GalaxyState {
		return galaxyManager.getState();
	}
	set galaxy(state: GalaxyState) {
		galaxyManager.loadState(state);
	}

	/** PeriodicManager owns the Table, this accessor only exposes it to the save and reset loops. */
	get periodic(): PeriodicState {
		return periodicManager.getState();
	}
	set periodic(state: PeriodicState) {
		periodicManager.loadState(state);
	}

	get currencies() {
		return currenciesManager.currencies;
	}
	/** A save from before a currency existed has no entry for it, which `add` would crash on. */
	set currencies(value) {
		for (const type of Object.values(CurrenciesTypes)) value[type] ??= { amount: 0, earnedAllTime: 0, earnedRun: 0 };
		currenciesManager.currencies = value;
	}

	get electrons() {
		return currenciesManager.getAmount(CurrenciesTypes.ELECTRONS);
	}

	get excitedPhotons() {
		return currenciesManager.getAmount(CurrenciesTypes.EXCITED_PHOTONS);
	}

	get photons() {
		return currenciesManager.getAmount(CurrenciesTypes.PHOTONS);
	}

	get protons() {
		return currenciesManager.getAmount(CurrenciesTypes.PROTONS);
	}

	/** RadiationManager owns the count since it sets the ionization line, this accessor exposes it to the save and reset loops. */
	get totalIonizesAllTime() {
		return radiationManager.ionizes;
	}
	set totalIonizesAllTime(count: number) {
		radiationManager.ionizes = count;
	}

	/** RadiationManager owns the levels, this accessor only exposes them to the save and reset loops. */
	get radiationUpgrades() {
		return radiationManager.upgradeLevels;
	}
	set radiationUpgrades(levels: Record<string, number>) {
		radiationManager.upgradeLevels = levels;
	}

	allEffectSources = $derived.by((): EffectSource[] => {
		const photonUpgrades = Object.entries(this.photonUpgrades).flatMap(([id, level]) => {
			const upgrade = ALL_PHOTON_UPGRADES[id];
			return level > 0 && upgrade ? [{ effects: upgrade.effects(level), id, name: upgrade.name }] : [];
		});
		const chromaticUpgrades = Object.entries(this.chromaticUpgrades).flatMap(([id, level]) => {
			const upgrade = CHROMATIC_UPGRADES[id];
			return level > 0 && upgrade?.effects ? [{ effects: upgrade.effects(level), id, name: upgrade.name }] : [];
		});
		return [
			...this.currentUpgradesBought,
			...photonUpgrades,
			...chromaticUpgrades,
			...cosmosManager.effectSources,
			...periodicManager.effectSources,
			...galaxyManager.effectSources,
			...this.quarkBoostSources,
			/** Read live, a pinned effect table (the server's audit) never rebuilds when `measureRunBounds` overdrives every generator. */
			{
				effects: this.features[FeatureTypes.OVERDRIVE] ? GENERATOR_TYPES.map(type => mul('generator', m => (m.overdriveActive.includes(type) ? OVERDRIVE_MULTIPLIER : 1), type)) : [],
				id: 'overdrive',
				name: 'Overdrive',
			},
		];
	});

	/** Rebuilt only on a purchase, every stat below reads its value from here. */
	effects = $derived(new EffectTable(this.allEffectSources));

	/** Achievement conditions read these every sweep, so the totals are folded once per generators change. */
	generatorTotals = $derived.by(() => {
		let count = 0;
		let levels = 0;
		for (const generator of Object.values(this.generators)) {
			if (!generator) continue;
			count += generator.count;
			levels += generator.level;
		}
		return { count, levels };
	});

	playerLevel = $derived(levelFromTotalXP(this.totalXP));

	radiationMultiplier = $derived(radiationManager.radiationMultiplier);

	atomsPerSecond = $derived.by(() => {
		let baseProduction = 0;
		for (const production of Object.values(this.generatorProductions)) baseProduction += production;
		return baseProduction * this.getCurrencyBoostMultiplier(CurrenciesTypes.ATOMS);
	});

	observationCost = $derived(this.atomsPerSecond * OBSERVE_APS_SECONDS);

	/** Generators one auto-buy purchase builds, `Infinity` for as many as the bank pays for. */
	autoBuyAmount = $derived(AUTO_BUY_BULK[this.photonUpgrades.auto_buy_bulk ?? 0] ?? 1);

	/** Auto-buy period of each generator the player automated, in the order its upgrades were bought. */
	autoBuyIntervals = $derived.by(() => {
		const intervals: Partial<Record<GeneratorType, number>> = {};
		const speed = this.effects.value('auto_speed', 1, this);
		for (const target of this.effects.targets('auto_buy')) {
			if (!this.settings.automation.generators.includes(target)) continue;
			intervals[target] = Math.max(AUTO_PURCHASE_MIN_INTERVAL, this.effects.value('auto_buy', AUTO_PURCHASE_BASE_INTERVAL, this, target)) / speed;
		}
		return intervals;
	});

	autoClicksPerSecond = $derived(this.settings.automation.autoClick ? this.effects.value('auto_click', 0, this) : 0);

	autoUpgradeInterval = $derived(
		this.settings.automation.upgrades && this.effects.has('auto_upgrade')
			? Math.max(AUTO_PURCHASE_MIN_INTERVAL, this.effects.value('auto_upgrade', AUTO_PURCHASE_BASE_INTERVAL, this))
			: 0,
	);

	bonusMultiplier = $derived(this.activePowerUps.reduce((acc, powerUp) => acc * powerUp.multiplier, 1));

	/** One currency boost point per generator level, each worth 10%, capped at MAX_BOOST_POINTS per currency. */
	boostPointsTotal = $derived(this.generatorTotals.levels);

	boostPointsUsed = $derived(Object.values(this.currencyBoosts).reduce((sum, points) => sum + (points ?? 0), 0));

	boostPointsAvailable = $derived(this.boostPointsTotal - this.boostPointsUsed);

	canProtonise = $derived(this.atoms >= PROTONS_ATOMS_REQUIRED || this.protons > 0);

	/**
	 * The share of atoms per second stays outside the click multipliers, which would otherwise scale it by ~250,000x late game. It also stays
	 * outside the power-up bonus, already inside atoms per second: applied twice it squares, past what the leaderboard bound allows.
	 */
	clickPower = $derived(this.effects.value('click', 1, this) * this.bonusMultiplier + this.effects.value('click_aps', 0, this) * this.atomsPerSecond);

	currentLevelXP = $derived(Math.max(0, this.totalXP - totalXPForLevel(this.playerLevel)));

	currentUpgradesBought = $derived([...this.upgrades, ...this.skillUpgrades].flatMap(id => UPGRADES[id] ?? SKILL_UPGRADES[id] ?? []));

	/** Multiplies the whole electron gain by one more per decade of protons past the threshold: 1e9 gives x1, 1e12 gives x4. */
	electronizeBaseGain = $derived(this.protons < ELECTRONS_PROTONS_REQUIRED ? 0 : Math.floor(1 + Math.log10(this.protons / ELECTRONS_PROTONS_REQUIRED)));

	electronizeElectronsGain = $derived(
		this.electronizeBaseGain * this.effects.value('electron_gain', 1, this) * this.getCurrencyBoostMultiplier(CurrenciesTypes.ELECTRONS),
	);

	excitedPhotonChance = $derived(this.effects.value('excited_photon_chance', 0.002, this));

	excitedPhotonDoubleChance = $derived(this.effects.value('excited_photon_double', 0, this));

	excitedPhotonFromMaxBonus = $derived(this.effects.value('excited_photon_from_max', 0, this));

	/** Skills are the only source of features, so they follow `skillUpgrades` without being saved or synced. */
	features = $derived.by(() => {
		const features = createDefaultFeatureState();
		for (const id of this.skillUpgrades) {
			const feature = SKILL_UPGRADES[id]?.feature;
			if (feature) features[feature] = true;
		}
		return features;
	});

	/** Generators under Overdrive, empty without the skill so a state that carries slots gains nothing from them. */
	overdriveActive = $derived(this.features[FeatureTypes.OVERDRIVE] ? GENERATOR_TYPES.filter(type => this.overdrive[type]?.active === true) : []);

	generatorProductions = $derived.by(() => {
		const productions = {} as Record<GeneratorType, number>;
		for (const type of GENERATOR_TYPES) productions[type] = (this.generators[type]?.count ?? 0) * this.generatorUnitProductions[type];
		return productions;
	});

	/** Atoms per second of one generator of each type at its current count and level, owned or not, so the panel can preview a first purchase. */
	generatorUnitProductions = $derived.by(() => {
		const productions = {} as Record<GeneratorType, number>;
		const commonMultiplier = this.globalMultiplier * this.bonusMultiplier * this.stabilityMultiplier;
		for (const type of GENERATOR_TYPES) {
			const generator = this.generators[type];
			/** Untargeted `'generator'` effects (Alkaline earths, Cosmos objects) boost every generator, the targeted ones only theirs. */
			const rate = this.effects.value('generator', this.effects.value('generator', GENERATORS[type].rate, this), this, type);
			productions[type] = rate * getGeneratorLevelMultiplier(generator?.count ?? 0, generator?.level ?? 0) * commonMultiplier;
		}
		return productions;
	});

	appMultiplier = $derived(this.installedApp ? APP_PRODUCTION_MULTIPLIER : 1);

	globalMultiplier = $derived(this.effects.value('global', 1, this) * this.radiationMultiplier * this.appMultiplier);

	hasAvailableSkillUpgrades = $derived(Object.values(SKILL_UPGRADES).some(skill => this.canPurchaseSkill(skill)));

	hasBonus = $derived(this.activePowerUps.length > 0);

	nextLevelXP = $derived(xpForLevel(this.playerLevel + 1));

	photonAutoClicksPer5Seconds = $derived(this.settings.automation.autoClickPhotons ? this.effects.value('photon_auto_click', 0, this) : 0);

	photonDoubleChance = $derived(this.effects.value('photon_double_chance', 0, this));

	photonSpawnInterval = $derived(this.effects.value('photon_spawn_interval', 2000, this));

	/** Summing a `$state` record walks the proxy for every key, and the milestone check reads this on every tick. */
	photonUpgradeLevels = $derived(Object.values(this.photonUpgrades).reduce((sum, level) => sum + (level ?? 0), 0));

	photonValueBonus = $derived(this.effects.value('photon_value', 0, this));

	/** Multiplier on colored photon damage from outside the Prism, read by `chromaticManager.tapDamage`. */
	chromaticDamage = $derived(this.effects.value('chromatic_damage', 1, this));

	/** Multiplier on each color's Light from outside the Prism, read by `chromaticManager.lightFor`. */
	lightGain = $derived<Record<ChromaticColor, number>>({
		blue: this.effects.value('blue_light_gain', 1, this),
		green: this.effects.value('green_light_gain', 1, this),
		red: this.effects.value('red_light_gain', 1, this),
	});

	/** Light per second each color earns with no click: the Table's lamps and the sky, times the Light gain stat, outside every Prism multiplier. */
	passiveLight = $derived<Record<ChromaticColor, number>>({
		blue: (periodicManager.lampLight.blue + cosmosManager.skyLight.blue) * this.lightGain.blue,
		green: (periodicManager.lampLight.green + cosmosManager.skyLight.green) * this.lightGain.green,
		red: (periodicManager.lampLight.red + cosmosManager.skyLight.red) * this.lightGain.red,
	});

	/**
	 * Blue Light per second a reactor at `cpm` makes, scaled by its share of the output cap, 0 for a stopped core and before the first Ionize. Offline pays it at the average power.
	 * The share is taken on the cap without control rods: rods add headroom and never cost Light, or the Hafnium rods, paid in Blue Light, would slow the next tier.
	 */
	cherenkovLightAt(cpm: number): number {
		if (this.totalIonizesAllTime === 0 || cpm <= 0) return 0;
		return Math.min(1, cpm / radiationManager.steelCap) * Math.max(CHERENKOV_MIN, chromaticManager.lightFor('blue', CHERENKOV_DROP, this));
	}

	cherenkovLight = $derived(this.cherenkovLightAt(radiationManager.currentCpm));

	powerUpDurationMultiplier = $derived(this.effects.value('power_up_duration', 1, this));

	powerUpEffectMultiplier = $derived(this.effects.value('power_up_multiplier', 1, this));

	powerUpInterval = $derived(
		POWER_UP_DEFAULT_INTERVAL.map(interval => Math.max(POWER_UP_MIN_INTERVAL, this.effects.value('power_up_interval', interval, this))) as [
			number,
			number,
		],
	);

	protoniseProtonsGain = $derived(
		this.atoms < PROTONS_ATOMS_REQUIRED
			? 0
			: this.effects.value('proton_gain', Math.floor(Math.sqrt(this.atoms / PROTONS_ATOMS_REQUIRED)), this) *
					this.getCurrencyBoostMultiplier(CurrenciesTypes.PROTONS),
	);

	stabilityCapacity = $derived(this.effects.value('stability_capacity', 1, this));

	stabilityMaxBoost = $derived(this.effects.value('stability_boost', 2, this));

	/** Full Stability Field multiplier, reached once `stabilityProgress` hits 1. */
	stabilityMax = $derived(1 + (this.stabilityMaxBoost - 1) * this.stabilityCapacity);

	/** 0 to 1 share of the idle time needed to fill the field, a click after the last tick clamps it to the same 0 and stops there. */
	stabilityProgress = $derived.by(() => clamp((this.tickTime - this.lastInteractionTime) / this.stabilityTimeRequired, 0, 1));

	/** Fills linearly while idle, up to `stabilityMax`, paused while a power-up is live. */
	stabilityMultiplier = $derived(
		!this.features[FeatureTypes.STABILITY_FIELD] || this.activePowerUps.length > 0 ? 1 : 1 + (this.stabilityMax - 1) * this.stabilityProgress,
	);

	stabilitySpeed = $derived(this.effects.value('stability_speed', 1, this));

	/** Idle time to fill the stability field: 10 minutes, stretched by capacity and shortened by speed. */
	stabilityTimeRequired = $derived((STABILITY_BASE_TIME_MS * this.stabilityCapacity) / this.stabilitySpeed);

	/** Membership lookups run over every achievement each tick, so the array is mirrored into a set once per change. */
	unlockedAchievementIds = $derived(new Set(this.achievements));

	xpGainMultiplier = $derived(this.effects.value('xp_gain', 1, this));

	xpProgress = $derived((this.currentLevelXP / this.nextLevelXP) * 100);

	addAtoms(amount: number) {
		currenciesManager.add(CurrenciesTypes.ATOMS, amount);
		if (amount <= 0) return;
		if (this.features[FeatureTypes.LEVELS]) this.totalXP += amount * XP_PER_ATOM * this.xpGainMultiplier;
		this.dailyStats.atomsEarned += amount;
	}

	addCurrencyBoost(currency: CurrencyName): boolean {
		const points = this.currencyBoosts[currency] ?? 0;
		if (this.boostPointsAvailable <= 0 || points >= MAX_BOOST_POINTS) return false;
		this.currencyBoosts = { ...this.currencyBoosts, [currency]: points + 1 };
		return true;
	}

	addPowerUp(powerUp: PowerUp) {
		const newPowerUp = { ...powerUp, startTime: powerUp.startTime || this.clock() };
		/** A power-up of a type already running restarts it rather than stacking a copy: copies multiply, and long durations kept dozens alive. */
		this.activePowerUps = [...this.activePowerUps.filter(({ name }) => name !== powerUp.name), newPowerUp];
		this.powerUpsCollected++;
		this.dailyStats.powerUpsCollected++;
		if (!this.features[FeatureTypes.STABLE_BONUS_CLICK]) this.lastInteractionTime = this.clock();
		scheduleExpiry(() => this.removePowerUp(newPowerUp.id), newPowerUp.duration);
	}

	assignAllCurrencyBoosts(currency: CurrencyName) {
		const points = this.currencyBoosts[currency] ?? 0;
		const added = Math.min(this.boostPointsAvailable, MAX_BOOST_POINTS - points);
		if (added > 0) this.currencyBoosts = { ...this.currencyBoosts, [currency]: points + added };
	}

	/** Buys one auto-buy batch of a generator, up to the Bulk Assembly level and what the bank pays for, and returns how many were built. */
	autoBuyGenerator(type: GeneratorType): number {
		const max = this.getMaxAffordableGenerator(type);
		/** An overflowed bank makes the max infinite and spending from it would store NaN atoms. */
		if (!Number.isFinite(max)) return 0;
		const amount = Math.min(this.autoBuyAmount, max);
		return amount >= 1 && this.purchaseGenerator(type, amount) ? amount : 0;
	}

	canAfford(price: Price): boolean {
		return currenciesManager.getAmount(price.currency) >= price.amount;
	}

	canPurchaseSkill(skill: SkillUpgrade): boolean {
		return (
			!this.skillUpgrades.includes(skill.id) &&
			(skill.requires?.every(id => this.skillUpgrades.includes(id)) ?? true) &&
			(skill.condition?.(this) ?? true) &&
			this.canAfford(skill.cost)
		);
	}

	cleanup() {
		if (this.gameInterval) clearInterval(this.gameInterval);
	}

	/** Pays away time at the offline rates, since the last save on load or `awayMs` of a frozen tab, and returns whether any was paid. */
	catchUpOffline(awayMs?: number): boolean {
		/** A power-up still live now ran through the whole absence, an expired one must not multiply it. */
		this.dropExpiredPowerUps();
		this.applyingOfflineProgress = true;
		const summary = applyOfflineProgress(this, awayMs);
		this.applyingOfflineProgress = false;
		if (summary) this.offlineProgressSummary = summary;
		return summary !== null;
	}

	clearOfflineProgressSummary() {
		this.offlineProgressSummary = null;
	}

	/** Counts colored photon breaks for the daily quests, the simulation passes fractional ones. */
	countChromaticBreak(color: ChromaticColor, amount = 1) {
		this.dailyStats.chromaticBreaks = (this.dailyStats.chromaticBreaks ?? 0) + amount;
		(this.dailyStats.chromaticColorBreaks ??= { blue: 0, green: 0, red: 0 })[color] += amount;
	}

	/** What the daily quest pool filters and scales on, shared by QuarksManager and the simulation so both offer the same quests. */
	dailyQuestContext(hasThirdQuestSlot: boolean): DailyQuestContext {
		return {
			chromaticSpawnBoost: CHROMATIC_BASE_SPAWN_INTERVAL / chromaticManager.spawnInterval,
			cosmosStudyReach: cosmosManager.studyLevelsWithin(cosmosManager.starlightPerSecond * COSMOS_QUEST_SECONDS),
			fuelAffordable: (this.electrons + this.electronizeElectronsGain) * radiationManager.massPerElectron,
			hasCosmos: cosmosManager.unlocked,
			hasElectronized: this.totalElectronizesAllTime > 0,
			hasPhotonRealm: this.realms[RealmTypes.PHOTONS]?.unlocked ?? false,
			hasPrism: this.totalIonizesAllTime > 0,
			hasRadiationRealm: this.realms[RealmTypes.RADIATION]?.unlocked ?? false,
			hasThirdQuestSlot,
			highestAPSRun: this.highestAPSRun,
			remainingAchievements: ACHIEVEMENT_ENTRIES.filter(([id]) => !this.unlockedAchievementIds.has(id)).length,
			starlightPerSecond: cosmosManager.starlightPerSecond,
		};
	}

	/** Pays the atoms that launch an observation of the next Cosmos signal, stopping the observation never refunds them. */
	startObservation(): boolean {
		return cosmosManager.canObserve && this.spendCurrency({ amount: this.observationCost, currency: CurrenciesTypes.ATOMS });
	}

	/** Catches a guest star and counts its Starlight toward the daily stat like the tick does, returns the amount. */
	catchGuestStar(): number {
		const starlight = cosmosManager.catchGuestStar();
		if (starlight > 0) this.dailyStats.starlightEarned = (this.dailyStats.starlightEarned ?? 0) + starlight;
		return starlight;
	}

	/**
	 * Runs the Table 10 minutes ahead at the live reactor power: its forges, its Decay events and its lamp Light, paid like `tick` does.
	 * The Cosmos, the sky Light, atoms and the reactor don't move. Returns the elements forged.
	 */
	catchNeutrino(): number[] {
		const seconds = NEUTRINO_SKIP_MS / 1000;
		currenciesManager.add(CurrenciesTypes.DECAY_EVENTS, periodicManager.decayEventsPerSecond * seconds);
		for (const color of CHROMATIC_COLORS) currenciesManager.add(CHROMATIC[color].currency, periodicManager.lampLight[color] * this.lightGain[color] * seconds);
		periodicManager.neutrinos++;
		return periodicManager.tick(NEUTRINO_SKIP_MS);
	}

	/** Starts studying a Cosmos object and counts the level toward the daily quest as soon as it is paid. */
	studyCosmosObject(objectId: string): boolean {
		if (!cosmosManager.study(objectId)) return false;
		this.dailyStats.cosmosStudies = (this.dailyStats.cosmosStudies ?? 0) + 1;
		return true;
	}

	/** Reassigning unconditionally would invalidate the whole production chain on every tick a power-up is live. */
	private dropExpiredPowerUps() {
		if (this.activePowerUps.length === 0) return;
		const now = this.clock();
		const remaining = this.activePowerUps.filter(p => now - (p.startTime ?? 0) < p.duration);
		if (remaining.length !== this.activePowerUps.length) this.activePowerUps = remaining;
	}

	electronize() {
		if (this.protons < ELECTRONS_PROTONS_REQUIRED) return false;
		perfTracker.action('prestige:electronize');
		this.totalElectronizesAllTime++;
		this.totalElectronizesRun++;
		this.dailyStats.electronizes = (this.dailyStats.electronizes ?? 0) + 1;
		const gain = this.electronizeElectronsGain;
		this.prestige(LAYERS.ELECTRONIZE, { amount: gain, currency: CurrenciesTypes.ELECTRONS });
		this.autoPrestige.electronized(gain);
		this.save();
		return true;
	}

	/**
	 * Layer 4 prestige once the reactor held its ionization line for a minute. The core and the electrons are emptied here, no layer resets
	 * them, and a kept electron bank would refuel the reactor for another Ionize a minute later.
	 */
	ionize() {
		if (!radiationManager.ionizeReady) return false;
		perfTracker.action('prestige:ionize');
		const { flashCpm, ionizeCpm } = radiationManager;
		this.totalIonizesAllTime++;
		const flash = cosmosManager.flashFor(flashCpm, ionizeCpm, this.totalIonizesAllTime);
		currenciesManager.add(CurrenciesTypes.STARLIGHT, flash);
		this.dailyStats.starlightEarned = (this.dailyStats.starlightEarned ?? 0) + flash;
		this.prestige(LAYERS.RADIATION_REALM);
		currenciesManager.remove(CurrenciesTypes.ELECTRONS, this.electrons);
		this.totalElectronizesRun = 0;
		radiationManager.reset();
		this.autoPrestige.ionized();
		this.save();
		return true;
	}

	getCurrencyBoostMultiplier(currency: CurrencyName): number {
		return 1 + (this.currencyBoosts[currency] ?? 0) * 0.1;
	}

	/** What the server audits, it reads nothing from the daily stats, settings and tutorial. */
	auditedState(): Omit<GameState, 'dailyStats' | 'settings' | 'tutorial'> {
		const { dailyStats, settings, tutorial, ...state } = this.getCurrentState();
		return state;
	}

	getCurrentState(): GameState {
		return {
			achievements: this.achievements,
			activePowerUps: this.activePowerUps,
			balanceVersion: this.balanceVersion,
			chromatic: this.chromatic,
			chromaticUpgrades: this.chromaticUpgrades,
			cosmos: this.cosmos,
			currencies: this.currencies,
			currencyBoosts: this.currencyBoosts,
			dailyStats: this.dailyStats,
			galaxy: this.galaxy,
			generators: this.generators,
			highestAPS: this.highestAPS,
			highestAPSRun: this.highestAPSRun,
			inGameTime: this.inGameTime,
			integrityFlagged: this.integrityFlagged,
			keptGenerators: this.keptGenerators,
			lastInteractionTime: this.lastInteractionTime,
			lastSave: this.lastSave,
			overdrive: this.overdrive,
			periodic: this.periodic,
			photonUpgrades: this.photonUpgrades,
			powerUpsCollected: this.powerUpsCollected,
			radiation: radiationManager.getState(),
			radiationUpgrades: this.radiationUpgrades,
			realms: this.realms,
			runStartedAt: this.runStartedAt,
			selectedRealmId: this.selectedRealmId,
			settings: this.settings,
			skillUpgrades: this.skillUpgrades,
			startDate: this.startDate,
			totalClicksAllTime: this.totalClicksAllTime,
			totalClicksRun: this.totalClicksRun,
			totalElectronizesAllTime: this.totalElectronizesAllTime,
			totalElectronizesRun: this.totalElectronizesRun,
			totalGeneratorsPurchasedAllTime: this.totalGeneratorsPurchasedAllTime,
			totalIonizesAllTime: this.totalIonizesAllTime,
			totalProtonisesAllTime: this.totalProtonisesAllTime,
			totalProtonisesRun: this.totalProtonisesRun,
			totalUpgradesPurchasedAllTime: this.totalUpgradesPurchasedAllTime,
			totalXP: this.totalXP,
			tutorial: this.tutorialManager.state,
			upgrades: this.upgrades,
			version: SAVE_VERSION,
		};
	}

	getGeneratorCost(type: GeneratorType, amount: number): number {
		const r = GENERATOR_COST_MULTIPLIER;
		const next = GENERATORS[type].cost.amount * r ** (this.generators[type]?.count ?? 0);
		return Math.round((next * (r ** amount - 1)) / (r - 1));
	}

	getMaxAffordableGenerator(type: GeneratorType): number {
		const { cost } = GENERATORS[type];
		const r = GENERATOR_COST_MULTIPLIER;
		const next = cost.amount * r ** (this.generators[type]?.count ?? 0);
		const owned = currenciesManager.getAmount(cost.currency);
		let max = Math.floor(Math.log((owned * (r - 1)) / next + 1) / Math.log(r));
		if (!Number.isFinite(max)) return max;
		/** The log inverts the exact sum while getGeneratorCost charges it rounded, so the edges move to the count that rounded cost allows. */
		while (this.getGeneratorCost(type, max + 1) <= owned) max++;
		while (max > 0 && this.getGeneratorCost(type, max) > owned) max--;
		return max;
	}

	incrementBonusHiggsBosonClicks() {
		currenciesManager.add(CurrenciesTypes.HIGGS_BOSON, 1);
		if (this.currencies[CurrenciesTypes.ATOMS].earnedRun === 0) this.unlockAchievement('higgs_no_atoms');
		this.dailyStats.higgsBosonsCollected = (this.dailyStats.higgsBosonsCollected ?? 0) + 1;
		if (!this.features[FeatureTypes.STABLE_BONUS_CLICK]) this.lastInteractionTime = this.clock();
	}

	incrementClicks(isAuto = false, count = 1) {
		this.totalClicksRun += count;
		this.totalClicksAllTime += count;
		this.dailyStats.clicks += count;
		if (!this.features[isAuto ? FeatureTypes.STABLE_ATOM_AUTO_CLICK : FeatureTypes.STABLE_ATOM_CLICK]) this.lastInteractionTime = this.clock();
	}

	/** Feeds the reactor and counts the fuel toward the daily quest. */
	injectFuel(electrons: number): boolean {
		if (!radiationManager.bombardCore(electrons)) return false;
		this.dailyStats.fuelInjected = (this.dailyStats.fuelInjected ?? 0) + electrons * radiationManager.massPerElectron;
		return true;
	}

	initialize() {
		this.loadGame();
		this.setupInterval();
	}

	loadGame() {
		const result = loadSavedState();

		if (!result.success || !result.state) {
			if (result.success || !result.errorType) return;
			saveRecovery.setError(result.errorType, result.errorDetails || 'Unknown error loading save', result.rawData ?? null);
			console.error('Save load failed:', result.errorType, result.errorDetails);
			return;
		}

		this.loadSaveData(result.state);
		this.syncUnlocks();
		if (result.integrityTampered && !dev) this.integrityFlagged = true;
		this.reportIntegrity(result.integrityWarnings ?? []);
		this.catchUpOffline();
		this.save();
	}

	/** Replaces the game with a cloud save, syncing features and realms like a local load and writing it to this device at once. */
	loadCloudSave(state: GameState) {
		const flagged = this.integrityFlagged;
		this.loadSaveData(state);
		this.integrityFlagged ||= flagged;
		this.syncUnlocks();
		this.reportIntegrity(checkStatePlausibility(state));
		this.save();
	}

	/**
	 * Cuts the atoms of a run carried over from an older, more generous balance to what it could earn today (the bound the server checks),
	 * which the leaderboard would otherwise refuse until the next Protonize. The untouched save is kept aside.
	 */
	private rebaseRun() {
		const now = this.clock();
		const atoms = this.currencies[CurrenciesTypes.ATOMS];
		const backup = serializeSaveState(this.getCurrentState());
		this.balanceVersion = BALANCE_VERSION;
		/** Its purchases were priced by the old balance, so the server stops matching them against its earned total. */
		this.runStartedAt = 0;

		/** XP sets the level, which multiplies production, so a cut can lower the bound again: it repeats until both fit. */
		let trimmed = false;
		for (let pass = 0; pass < 10; pass++) {
			const seconds = runSeconds(this.runStartedAt, this.startDate, now);
			const bounds = measureRunBounds(this, now, seconds);
			const cap = maxRunAtoms(bounds, seconds, this.totalClicksRun);
			const xpCap = Math.min(atoms.earnedRun, cap) * bounds.xpPerAtom * RUN_BOUND_SLACK;
			if (atoms.earnedRun <= cap && this.totalXP <= xpCap) break;
			trimmed = true;
			atoms.amount = Math.min(atoms.amount, cap);
			atoms.earnedRun = Math.min(atoms.earnedRun, cap);
			this.totalXP = Math.min(this.totalXP, xpCap);
		}
		if (!trimmed) return;

		setItem(LEGACY_BACKUP_KEY, backup);
		toastStore.info({
			duration: 20_000,
			message: 'Your current run held atoms from an older balance, they were brought down to what your generators make today. Your next Protonize starts fresh.',
			title: 'Save updated',
		});
	}

	/** Dev saves are edited through the DevTools on purpose, and leaderboard submissions are off in dev. */
	private reportIntegrity(warnings: string[]) {
		if (dev) return;
		this.saveIntegrityWarnings = warnings;
		if (!this.integrityFlagged && warnings.length === 0) return;
		console.warn('Save integrity check flagged this save:', { flagged: this.integrityFlagged, warnings });
		toastStore.warning({
			message: 'This save looks like it was edited outside the game, so it no longer submits to the leaderboard.',
			title: 'Save check',
		});
	}

	loadSaveData(data: Partial<GameState>) {
		this.beforeLoad();
		for (const key of Object.keys(statsConfig)) {
			if (!(key in data)) continue;
			switch (key) {
				/** Retired tiers drop out here, the achievement multiplier counts this list. */
				case 'achievements':
					this.achievements = (data.achievements ?? []).filter(id => Object.hasOwn(ACHIEVEMENTS, id));
					break;
				case 'currencyBoosts':
					this.currencyBoosts = data.currencyBoosts ?? {};
					break;
				case 'radiation':
					if (data.radiation) radiationManager.loadState(data.radiation);
					break;
				case 'radiationUpgrades':
					this.radiationUpgrades = data.radiationUpgrades ?? {};
					break;
				case 'selectedRealmId':
					if (data.selectedRealmId && Object.hasOwn(REALMS, data.selectedRealmId) && this.realms[data.selectedRealmId]?.unlocked) {
						this.selectedRealmId = data.selectedRealmId;
					}
					break;
				case 'settings': {
					const defaults = statsConfig.settings.defaultValue;
					const saved = data.settings;
					this.settings = {
						...defaults,
						...saved,
						automation: { ...defaults.automation, ...saved?.automation },
						display: { ...defaults.display, ...saved?.display },
						gameplay: { ...defaults.gameplay, ...saved?.gameplay },
						upgrades: { ...defaults.upgrades, ...saved?.upgrades },
					};
					break;
				}
				case 'tutorial':
					this.tutorialManager.state = { ...statsConfig.tutorial.defaultValue, ...data.tutorial };
					break;
				default:
					Reflect.set(this, key, data[key as keyof GameState]);
			}
		}
		if (data.lastInteractionTime) this.lastInteractionTime = data.lastInteractionTime;
		if (this.balanceVersion < BALANCE_VERSION) this.rebaseRun();
		this.autoPrestige.loaded();

		if (this.activePowerUps.length === 0) return;
		const now = this.clock();
		this.activePowerUps = this.activePowerUps.filter(p => p.startTime && now < p.startTime + p.duration);
		for (const p of this.activePowerUps) scheduleExpiry(() => this.removePowerUp(p.id), p.startTime + p.duration - now);
	}

	/** Whether a prestige of `layer` leaves the generators standing, Ionize always resets them. */
	keepsGenerators(layer: LayerType): boolean {
		const [protonize, electronize] = KEEP_GENERATOR_UPGRADES;
		if (layer === LAYERS.PROTONIZER) return this.upgrades.includes(protonize) || this.upgrades.includes(electronize);
		return layer === LAYERS.ELECTRONIZE && this.upgrades.includes(electronize);
	}

	/** Upgrades paid in protons or electrons survive every prestige, like photon upgrades and skills which never reset. */
	private prestige(layer: LayerType, gain?: Price) {
		const upgrades = this.upgrades.filter(id => {
			const currency = UPGRADES[id]?.cost.currency;
			return currency === CurrenciesTypes.PROTONS || currency === CurrenciesTypes.ELECTRONS;
		});
		const generators = this.keepsGenerators(layer) ? this.generators : null;
		const { overdrive } = this;

		this.resetLayer(layer);
		this.upgrades = upgrades;
		if (generators) {
			this.generators = generators;
			this.overdrive = overdrive;
			this.keptGenerators = Object.fromEntries(GENERATOR_TYPES.flatMap(type => ((generators[type]?.count ?? 0) > 0 ? [[type, generators[type]?.count]] : [])));
		}
		if (gain) currenciesManager.add(gain.currency, gain.amount);
		this.lastInteractionTime = this.runStartedAt = this.clock();
	}

	protonise() {
		if (this.atoms < PROTONS_ATOMS_REQUIRED) return false;
		perfTracker.action('prestige:protonise');
		this.totalProtonisesAllTime++;
		this.totalProtonisesRun++;
		this.dailyStats.protonises++;
		const gain = this.protoniseProtonsGain;
		this.prestige(LAYERS.PROTONIZER, { amount: gain, currency: CurrenciesTypes.PROTONS });
		this.autoPrestige.protonized(gain);
		currenciesManager.add(CurrenciesTypes.ATOMS, this.effects.value('start_atoms', 0, this));
		this.save();
		return true;
	}

	/**
	 * Buys every affordable upgrade (only those paid in `currency` when given), cheapest first, like auto-upgrade does online and offline.
	 * Returns the purchased ids. Conditions are read once up front: a purchase only opens conditions (owned upgrades, skills, counters),
	 * never closes one, and none reads a balance, so this matches re-checking each one.
	 * Decisions follow a local balance and the state is written once, because every write walks all the reactions of its field.
	 */
	purchaseAffordableUpgrades(currency?: CurrencyName): string[] {
		const owned = new Set(this.upgrades);
		const candidates = Object.values(UPGRADES)
			.filter(upgrade => !owned.has(upgrade.id) && (!currency || upgrade.cost.currency === currency) && (upgrade.condition?.(this) ?? true))
			.sort((a, b) => a.cost.amount - b.cost.amount);
		const balances = new Map<CurrencyName, { remaining: number; spent: number }>();
		const purchased: string[] = [];
		for (const { cost, id } of candidates) {
			let balance = balances.get(cost.currency);
			if (!balance) balances.set(cost.currency, (balance = { remaining: currenciesManager.getAmount(cost.currency), spent: 0 }));
			if (!(balance.remaining >= cost.amount)) continue;
			balance.remaining -= cost.amount;
			balance.spent += cost.amount;
			purchased.push(id);
		}
		if (purchased.length === 0) return purchased;

		for (const [type, { spent }] of balances) currenciesManager.remove(type, spent);
		this.upgrades = [...this.upgrades, ...purchased];
		this.totalUpgradesPurchasedAllTime += purchased.length;
		if (!this.applyingOfflineProgress) this.dailyStats.upgradesPurchased += purchased.length;
		return purchased;
	}

	purchaseGenerator(type: GeneratorType, amount = 1) {
		/** An overflowed bank makes Max infinite, and Infinity - Infinity would store NaN atoms. */
		if (!Number.isSafeInteger(amount) || amount < 1) return false;
		if (!this.spendCurrency({ amount: this.getGeneratorCost(type, amount), currency: GENERATORS[type].cost.currency })) return false;

		const count = (this.generators[type]?.count ?? 0) + amount;
		this.generators = { ...this.generators, [type]: { count, level: Math.floor(count / GENERATOR_LEVEL_UP_COST), unlocked: true } };
		this.totalGeneratorsPurchasedAllTime += amount;
		if (!this.applyingOfflineProgress) this.dailyStats.generatorsPurchased += amount;
		return true;
	}

	purchasePhotonUpgrade(upgradeId: string) {
		const upgrade = ALL_PHOTON_UPGRADES[upgradeId];
		const level = this.photonUpgrades[upgradeId] ?? 0;
		if (!upgrade || level >= upgrade.maxLevel || !(upgrade.condition?.(this) ?? true)) return false;
		if (!this.spendCurrency({ amount: getPhotonUpgradeCost(upgrade, level), currency: upgrade.currency || CurrenciesTypes.PHOTONS })) return false;

		this.photonUpgrades = { ...this.photonUpgrades, [upgradeId]: level + 1 };
		return true;
	}

	purchaseSkill(skillId: string) {
		const skill = SKILL_UPGRADES[skillId];
		if (!skill || !this.canPurchaseSkill(skill) || !this.spendCurrency(skill.cost)) return false;

		this.skillUpgrades = [...this.skillUpgrades, skillId];
		this.syncUnlocks();
		return true;
	}

	purchaseUpgrade(id: string) {
		const upgrade = UPGRADES[id];
		if (!upgrade || this.upgrades.includes(id) || !(upgrade.condition?.(this) ?? true) || !this.spendCurrency(upgrade.cost)) return false;

		this.upgrades = [...this.upgrades, id];
		this.totalUpgradesPurchasedAllTime++;
		if (!this.applyingOfflineProgress) this.dailyStats.upgradesPurchased++;
		return true;
	}

	removeCurrencyBoost(currency: CurrencyName): boolean {
		const points = this.currencyBoosts[currency] ?? 0;
		if (points <= 0) return false;
		this.currencyBoosts = { ...this.currencyBoosts, [currency]: points - 1 };
		return true;
	}

	removePowerUp(id: string) {
		this.activePowerUps = this.activePowerUps.filter(p => p.id !== id);
	}

	/**
	 * Pays the next Overdrive period once `now` reaches the end of the paid one, and turns it off when the bank cannot pay.
	 * A gap longer than a period (frozen tab, time away) costs one Higgs Boson, never the skipped periods. A `paidUntil` that is not a
	 * number (edited save) counts as 0, so it is paid once and rewritten instead of charging every tick.
	 */
	renewOverdrive(type: GeneratorType, now: number) {
		const slot = this.overdrive[type];
		const until = slot?.paidUntil || 0;
		if (!slot?.active || now < until) return;
		const paid = this.spendCurrency({ amount: OVERDRIVE_COST, currency: CurrenciesTypes.HIGGS_BOSON });
		const paidUntil = (now - until > OVERDRIVE_PERIOD_MS ? now : until) + OVERDRIVE_PERIOD_MS;
		this.overdrive = { ...this.overdrive, [type]: paid ? { active: true, paidUntil } : { ...slot, active: false } };
	}

	reset() {
		this.resetAll();
		this.saveIntegrityWarnings = [];
		this.startDate = this.runStartedAt = Date.now();
		this.balanceVersion = BALANCE_VERSION;
		this.save();
	}

	resetAll() {
		for (const [key, config] of Object.entries(statsConfig)) this.resetStat(key, config.defaultValue);
		this.autoPrestige.loaded();
	}

	resetCurrencyBoosts() {
		this.currencyBoosts = {};
	}

	resetLayer(layer: LayerType) {
		const keepBoosts = this.quarkEntitlements.includes('convenience_keep_currency_boosts');
		for (const [key, config] of Object.entries(statsConfig)) {
			if (config.layer <= 0 || config.layer > layer || (key === 'currencyBoosts' && keepBoosts)) continue;
			this.resetStat(key, config.defaultValue);
		}
		currenciesManager.reset(layer);
	}

	private resetStat(key: string, defaultValue: unknown) {
		switch (key) {
			/** Its default of 0 is what a save from before it existed reads as, a reset state is already current. */
			case 'balanceVersion':
				this.balanceVersion = BALANCE_VERSION;
				break;
			case 'currencies':
				currenciesManager.hardReset();
				break;
			case 'radiation':
				radiationManager.loadState({ ...statsConfig.radiation.defaultValue });
				break;
			case 'tutorial':
				this.tutorialManager.reset();
				break;
			default:
				Reflect.set(this, key, structuredClone(defaultValue));
		}
	}

	save() {
		this.lastSave = Date.now();
		setItem(SAVE_KEY, serializeSaveState(this.getCurrentState()));
	}

	setupInterval() {
		this.cleanup();
		this.gameInterval = setInterval(() => {
			const start = performance.now();
			this.tick(1000, false, true);
			perfTracker.track('game:tick', start);
		}, 1000);
	}

	spendCurrency(price: Price): boolean {
		if (!this.canAfford(price)) return false;
		currenciesManager.remove(price.currency, price.amount);
		return true;
	}

	/** Reassigns every point round-robin over the given currencies so they end up within one point of each other. */
	splitCurrencyBoostsEvenly(currencies: readonly CurrencyName[]) {
		if (currencies.length === 0) return;
		const boosts: CurrencyBoosts = {};
		let remaining = this.boostPointsTotal;
		for (let i = 0; remaining > 0 && i < currencies.length * MAX_BOOST_POINTS; i++) {
			const currency = currencies[i % currencies.length];
			const points = boosts[currency] ?? 0;
			if (points >= MAX_BOOST_POINTS) continue;
			boosts[currency] = points + 1;
			remaining--;
		}
		this.currencyBoosts = boosts;
	}

	/** Realms and the reactor open once a skill grants their feature, so only skill purchases and loads need this. */
	syncUnlocks() {
		if (this.features[FeatureTypes.RADIATION_REALM]) radiationManager.unlock();
		for (const { condition, id } of Object.values(REALMS)) {
			this.realms[id] ??= { unlocked: false };
			if (!this.realms[id].unlocked && condition(this.features)) this.realms[id].unlocked = true;
		}
	}

	/**
	 * `skipProduction` is what the browser passes: generator and auto-click atoms are summed per commit in `+page.svelte` for a smooth
	 * counter and XP bar, so crediting them here too would pay them twice. The simulation has no commit loop and pays here.
	 */
	tick(deltaTime = 1000, skipAchievements = false, skipProduction = false) {
		const seconds = deltaTime / 1000;
		this.inGameTime += deltaTime;
		this.tickTime = this.clock();

		if (!skipProduction) {
			if (this.atomsPerSecond > 0) this.addAtoms(this.atomsPerSecond * seconds);
			if (this.autoClicksPerSecond > 0) this.addAtoms(this.clickPower * this.autoClicksPerSecond * seconds);
		}
		if (this.atomsPerSecond > this.highestAPS) this.highestAPS = this.atomsPerSecond;
		if (this.atomsPerSecond > this.highestAPSRun) this.highestAPSRun = this.atomsPerSecond;

		radiationManager.tick(deltaTime);
		if (this.features[FeatureTypes.REACTOR_AUTOPILOT] && this.settings.automation.reactor) steerReactor(this);
		const starlight = cosmosManager.tick(deltaTime);
		if (starlight > 0) this.dailyStats.starlightEarned = (this.dailyStats.starlightEarned ?? 0) + starlight;
		periodicManager.tick(deltaTime);
		galaxyManager.tick(this.tickTime, deltaTime);
		currenciesManager.add(CurrenciesTypes.DECAY_EVENTS, periodicManager.decayEventsPerSecond * seconds);
		for (const color of CHROMATIC_COLORS) currenciesManager.add(CHROMATIC[color].currency, this.passiveLight[color] * seconds);
		if (this.cherenkovLight > 0) currenciesManager.add(CurrenciesTypes.BLUE_LIGHT, this.cherenkovLight * seconds);

		if (!skipAchievements) {
			const unlocked = this.unlockedAchievementIds;
			for (const [id, achievement] of ACHIEVEMENT_ENTRIES) {
				if (!unlocked.has(id) && achievement.condition(this)) this.unlockAchievement(id);
			}
		}

		this.dropExpiredPowerUps();
		for (const type of this.overdriveActive) this.renewOverdrive(type, this.tickTime);
		this.autoPrestige.tick(this);
	}

	toggleAutoClick() {
		this.settings.automation.autoClick = !this.settings.automation.autoClick;
	}

	toggleAutoClickPhotons() {
		this.settings.automation.autoClickPhotons = !this.settings.automation.autoClickPhotons;
	}

	toggleAutomation(generatorType: GeneratorType) {
		const { automation } = this.settings;
		automation.generators =
			automation.generators.includes(generatorType) ?
				automation.generators.filter(type => type !== generatorType)
			:	[...automation.generators, generatorType];
	}

	/** On pays the first period unless the last one still runs, off keeps what was paid. Returns whether it changed. */
	toggleOverdrive(type: GeneratorType): boolean {
		const slot = this.overdrive[type];
		if (slot?.active) {
			this.overdrive = { ...this.overdrive, [type]: { ...slot, active: false } };
			return true;
		}
		if (!this.features[FeatureTypes.OVERDRIVE] || (this.generators[type]?.count ?? 0) < 1) return false;

		const now = this.clock();
		let paidUntil = slot?.paidUntil || 0;
		if (now >= paidUntil) {
			if (!this.spendCurrency({ amount: OVERDRIVE_COST, currency: CurrenciesTypes.HIGGS_BOSON })) return false;
			paidUntil = now + OVERDRIVE_PERIOD_MS;
		}
		this.overdrive = { ...this.overdrive, [type]: { active: true, paidUntil } };
		return true;
	}

	toggleUpgradeAutomation() {
		this.settings.automation.upgrades = !this.settings.automation.upgrades;
	}

	unlockAchievement(achievementId: string) {
		if (this.achievements.includes(achievementId)) return;
		this.achievements = [...this.achievements, achievementId];
		this.dailyStats.achievementsUnlocked = (this.dailyStats.achievementsUnlocked ?? 0) + 1;
		const achievement = ACHIEVEMENTS[achievementId];
		if (achievement) {
			toastStore.info({
				duration: 10000,
				icon: achievement.iconStack ?? achievement.icon ?? 'Trophy',
				message: `${achievement.name}\n${achievement.description}`,
				title: 'Achievement unlocked',
			});
		}
	}

	unlockGenerator(type: GeneratorType) {
		if (type in this.generators) return;
		this.generators = { ...this.generators, [type]: { count: 0, level: 0, unlocked: true } };
	}
}

export const gameManager = new GameManager();
galaxyManager.timeFactor = stat => gameManager.effects.value(stat, 1, gameManager);
cosmosManager.currencyBoost = () => gameManager.getCurrencyBoostMultiplier(CurrenciesTypes.STARLIGHT);
numberNotation.read = () => gameManager.settings.display.notation;
