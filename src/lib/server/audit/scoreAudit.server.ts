import { ACHIEVEMENTS } from '#data/achievements.js';
import { CHROMATIC_UPGRADES } from '#data/chromatic.js';
import { colliderBonus } from '#data/collider.js';
import {
	APERTURE_STEP,
	apertureCost,
	CLICKABLE_OBJECTS,
	COSMOS_INSTRUMENTS,
	COSMOS_OBJECTS_BY_ID,
	type CosmosInstrument,
	IONIZE_FLASH_SECONDS,
	ionizeStarlightMultiplier,
	SKY_CLICK_STARLIGHT_SECONDS,
	SPECTROSCOPE_ID,
	studyCost,
} from '#data/cosmos.js';
import { CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
import { decayCost, ELEMENTS, lightCost, TUNING, type LightColor } from '#data/elements.js';
import { GENERATOR_LEVEL_UP_COST, GENERATOR_TYPES, GENERATORS, type GeneratorType } from '#data/generators.js';
import { GUEST_STAR_INTERVAL_MS, GUEST_STAR_REWARD_SECONDS } from '#data/guestStars.js';
import { NEUTRINO_MIN_INTERVAL_MS } from '#data/neutrinos.js';
import { ALL_PHOTON_UPGRADES } from '#data/photonUpgrades.js';
import { QUARK_SHOP } from '#data/quarkShop.js';
import { RADIATION_UPGRADES } from '#data/radiationUpgrades.js';
import { isRodTier, ROD_TIERS, RODS_ELEMENT, rodsSpending } from '#data/rods.js';
import { FORGE_MILESTONES, SITE_IDS, siteStudyCost } from '#data/sites.js';
import { SKILL_UPGRADES, SYSTEM_SKILLS } from '#data/skillTree.js';
import { KEEP_GENERATOR_UPGRADES, UPGRADES } from '#data/upgrades.js';
import { findImplausible } from '#helpers/audit/plausibility.js';
import { BALANCE_VERSION, MAX_CLICKS_PER_SECOND, maxRunAtoms, measureRunBounds, RUN_BOUND_SLACK, runSeconds, type RunBounds } from '#helpers/audit/runBounds.js';
import { EffectTable } from '#helpers/effects.js';
import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { IONIZE_CPM, IONIZE_CPM_STEP, IONIZE_HOLD_SECONDS, radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
import { SAVE_VERSION, validateAndRepairGameState } from '#helpers/save/saves.js';
import { statsConfig } from '#helpers/stats.js';
import { levelFromTotalXP } from '#helpers/xp.js';
import { GENERATOR_COST_MULTIPLIER, MAX_BOOST_POINTS } from '#lib/constants.js';
import { type AuditedGalaxy, galaxyIssues, galaxySpending, minNewFlightMs, readGalaxy } from '#lib/server/audit/galaxyAudit.server.js';
import { CLOCK_TOLERANCE_MS, DATE_TOLERANCE_MS, isAmount, isCount, isObject, isUnique, priced } from '#lib/server/audit/guards.server.js';
import type { AuditCheck } from '#lib/types/audit.js';
import type { EffectSource, GameState } from '#lib/types/game.js';

/** Past the production limit by this much the state is forged: an honest one can reach about 1e7, months of play credited as minutes. */
const FORGED_FACTOR = 1e9;
/** Least limit `forged` is measured against, a run just started can have next to none. */
const FORGED_MIN_LIMIT = 1e6;
/** Sustained manual clicking past this, on top of the auto-clicker, is a macro. */
const HUMAN_CLICKS_PER_SECOND = 30;
/** Clicks per second of play over a whole save that nothing reaches, auto clicker software included. */
const MAX_TOTAL_CLICKS_PER_SECOND = 1000;
const MAX_GENERATORS = 1_000_000;
/** Auto Protonize fires at doubled gains, far under this: one every two seconds for minutes on end is a script. */
const MAX_PROTONISES_PER_SECOND = 0.5;
/** Rate warnings need a window this long, a burst of clicks between two close submissions means nothing. */
const MIN_RATE_WINDOW_SECONDS = 300;
/** The client leaves these out of the payload, they never move a score. */
const OMITTED_KEYS = new Set(['dailyStats', 'settings', 'tutorial']);

const COUNTERS = [
	'powerUpsCollected',
	'totalClicksAllTime',
	'totalClicksRun',
	'totalElectronizesAllTime',
	'totalElectronizesRun',
	'totalGeneratorsPurchasedAllTime',
	'totalIonizesAllTime',
	'totalProtonisesAllTime',
	'totalProtonisesRun',
	'totalUpgradesPurchasedAllTime',
] as const satisfies readonly (keyof GameState)[];

/** Readable names of the structure issue ids, an id missing here (`currency:Atoms`, `generator:blackHole`) is shown as is. */
const STRUCTURE_LABELS: Record<string, string> = {
	achievementClaims: 'Achievements claimed without the progress behind them',
	achievements: 'Duplicate achievements',
	bodies: 'Surveyed worlds or body studies out of order, past the time since the station was ready, a far body surveyed before the Comms mast, or studies on worlds the ship never surveyed',
	boosts: 'Currency boosts out of range',
	chromaticUpgrades: 'Chromatic upgrade levels out of range',
	colonists: 'Colonists earned or held vs the worlds surveyed, the colonies settled and the shields and drives bought',
	cosmos: 'Cosmos discoveries, instruments, Aperture, study levels, clicks or guest stars duplicated or out of range',
	counters: 'Counters not whole numbers',
	dates: 'Dates in the future',
	decay: 'Decay events the identified elements, the ship parts and the colony skills cost vs Decay events earned',
	discoveries: "Cosmos objects discovered without an owned instrument of their era or past the Aperture's reach",
	galaxy: 'Shipyard, colonies, surveys, studies or shields duplicated, unknown or not shaped like a saved shipyard',
	guestStars: 'Guest stars caught vs time since the save start',
	keptGenerators: 'Kept generators out of range',
	light: 'Light the identified elements, the ship parts and the control rods cost vs Light earned',
	neutrinos: 'Neutrinos caught vs time since the save start',
	periodic: 'Periodic Table elements, forges, neutrinos or source studies out of range, or elements identified without the spectroscope',
	photonUpgrades: 'Photon upgrade levels out of range',
	radiation: 'Control rod level out of range',
	radiationUpgrades: 'Radiation upgrade levels out of range',
	rods: 'Control rods fitted past the last tier or without Lead and the absorbers of their tiers identified',
	runStart: 'Run start date out of range',
	shields: 'Shields bought without their reactor test, tested without their element identified or with rods whose maxed ceiling is under its CPM',
	ship: 'Ship parts or star charts paid without the elements or the telescope, or past their price, stars measured out of range, or a drive without its fuel',
	skills: 'Duplicate skills',
	skyClicks: 'Cosmos clicks vs time since the save start',
	starlight: 'Starlight the studies, instruments, Aperture levels, ship parts, colony pieces and body studies cost vs Starlight earned',
	stats: 'Stats negative or not finite',
	systems:
		'Colonies founded faster than the ship flies, without the ship, an unmeasured or out-of-reach star or its shield, or after the save clock, ' +
		'colony pieces out of order or built too fast, a colony settled before its pieces, and a colony skill without the settled Systems it needs',
	upgrades: 'Duplicate upgrades',
};

/** Every Quark boost at once, the server bounds the best case instead of reading which ones the player owns. */
const QUARK_SOURCES: EffectSource[] = Object.values(QUARK_SHOP).flatMap(item => (item.effects ? [{ effects: item.effects, id: item.id, name: item.name }] : []));

/** Auto-click rate with everything that raises it owned. The save's own rate drops back after a prestige, its past clicks do not. */
const MAX_AUTO_CLICKS_PER_SECOND = new EffectTable([...Object.values(UPGRADES), ...Object.values(SKILL_UPGRADES), ...QUARK_SOURCES]).value('auto_click', 0, gameManager);

/** What the server keeps of an accepted submission to check the next one against. A type alias, not an interface, so it is assignable to the `Json` column. */
export type ScoreSnapshot = {
	atomsEarnedRun: number;
	clicksAllTime: number;
	clicksRun: number;
	/** Colonies founded, absent from snapshots stored before the galaxy. Settled ones are not bounded by flights, foundings are. */
	colonies?: number;
	electronizes: number;
	inGameTime: number;
	ionizes: number;
	/** Atoms the kept generators cost, absent from snapshots stored before retention existed. */
	keptCost?: number;
	protonises: number;
	/** Run start the server credited, never earlier than the client's own claim allowed. */
	runStartedAt: number;
	startDate: number;
};

export interface PreviousScore {
	receivedAt: number;
	snapshot: ScoreSnapshot;
}

export interface AuditContext {
	/** Creation time of the player's account, null when unknown. */
	accountCreatedAt: number | null;
	colliderTotal: number;
	now: number;
	/** Ids of the Quark items the player owns, their boosts apply to the achievement conditions. None when left out. */
	ownedQuarkItems?: string[];
	previous: PreviousScore | null;
	/** Every account, the community upgrade scales with it. */
	totalUsers: number;
}

export interface ScoreInspection extends ScoreAudit {
	checks: AuditCheck[];
	/** The most atoms the run could have earned, null when the audit stopped before measuring. */
	maxEarnedRun: number | null;
}

export interface ScoreAudit {
	atoms: number;
	/** Claimed achievements whose condition holds on the state, the ones an achievement Quark claim can pay for. Not part of the stored `snapshot`. */
	earnedAchievements: string[];
	/** Reasons the state is impossible, any of them keeps the score off the leaderboard. */
	issues: string[];
	level: number;
	snapshot: ScoreSnapshot;
	/** Superhuman input rates, kept for review without touching the score. */
	warnings: string[];
}

/**
 * Relative rounding error left to totals built from millions of additions. A purchase under 1e-16 of the bank doesn't even change it, so
 * without this margin a huge bank reads as nothing spent and nothing earned before the run.
 */
const FLOAT_DRIFT = 1e-9;

const LIGHTS: Record<LightColor, CurrencyName> = { blue: CurrenciesTypes.BLUE_LIGHT, green: CurrenciesTypes.GREEN_LIGHT, red: CurrenciesTypes.RED_LIGHT };

/**
 * Spending must fit what was earned, at lower-bound prices so honest states pass (no forge price nor instrument in construction, cheapest tuning).
 * Starlight pays studies, instruments, Aperture, colony pieces, body studies and some ship parts, Light and Decay the elements and other parts,
 * Decay the colony skills, Light the rods. `galaxy` is null when its shape is unsound, `since` is the seconds since the save start.
 */
function discoveryIssues(state: GameState, since: number, galaxy: AuditedGalaxy | null): string[] {
	const issues: string[] = [];
	const check = (ok: boolean, issue: string) => {
		if (!ok) issues.push(issue);
	};
	const { discovered, instruments, studies } = state.cosmos;
	const aperture = state.cosmos.aperture ?? 0;
	const clicks = state.cosmos.clicks ?? {};
	const guestStars = state.cosmos.guestStars ?? 0;
	const { forges, identified, sites } = state.periodic;
	const neutrinos = state.periodic.neutrinos ?? 0;
	check(
		Array.isArray(discovered) &&
			Array.isArray(instruments) &&
			isUnique(discovered) &&
			isUnique(instruments) &&
			isObject(studies) &&
			Object.values(studies).every(isCount) &&
			isObject(clicks) &&
			Object.values(clicks).every(isCount) &&
			isCount(guestStars) &&
			isCount(aperture),
		'cosmos',
	);
	check(
		Array.isArray(identified) &&
			isUnique(identified) &&
			isObject(sites) &&
			Object.values(sites).every(site => isCount(site?.level ?? 0)) &&
			isCount(forges ?? 1) &&
			isCount(neutrinos) &&
			(forges ?? 1) <= 1 + FORGE_MILESTONES.filter(milestone => identified.length >= milestone).length,
		'periodic',
	);
	if (issues.length > 0) return issues;

	check(identified.length === 0 || instruments.includes(SPECTROSCOPE_ID), 'periodic');
	check(CLICKABLE_OBJECTS.reduce((sum, { id }) => sum + (clicks[id] ?? 0), 0) <= MAX_CLICKS_PER_SECOND * since, 'skyClicks');
	check(guestStars <= since / (GUEST_STAR_INTERVAL_MS[0] / 1000) + 1, 'guestStars');
	check(neutrinos <= Math.floor(since / (NEUTRINO_MIN_INTERVAL_MS / 1000)) + 1, 'neutrinos');

	const earned = (currency: CurrencyName) => (state.currencies[currency]?.earnedAllTime ?? 0) * (1 + FLOAT_DRIFT) + 1;
	const starlightLimit = earned(CurrenciesTypes.STARLIGHT);
	const shipyard =galaxy ? galaxySpending(galaxy, starlightLimit) : {};
	let starlight = shipyard[CurrenciesTypes.STARLIGHT] ?? 0;
	for (const [id, level] of Object.entries(studies)) {
		const object = COSMOS_OBJECTS_BY_ID[id];
		if (object) starlight += priced(next => studyCost(object, next), level, starlightLimit - starlight);
	}
	for (const id of SITE_IDS) starlight += priced(siteStudyCost, sites[id]?.level ?? 0, starlightLimit - starlight);
	/** Instruments, tools included, are only bought in list order (`nextInstrument`), so the latest owned one implies every earlier one was paid. */
	const latestInstrument = COSMOS_INSTRUMENTS.findLastIndex(instrument => instruments.includes(instrument.id));
	for (const instrument of COSMOS_INSTRUMENTS.slice(0, latestInstrument + 1)) starlight += instrument.cost;
	starlight += priced(apertureCost, aperture, starlightLimit - starlight);
	check(starlight <= starlightLimit, 'starlight');

	/** Mirrors `CosmosManager`: the latest owned telescope sets the sight limit and the Aperture only widens it, so an honest save's limit never drops below an earlier one. */
	const owns = (instrument: CosmosInstrument) => instrument.cost === 0 || instruments.includes(instrument.id);
	const telescope = COSMOS_INSTRUMENTS.findLast(instrument => !instrument.tool && owns(instrument)) ?? COSMOS_INSTRUMENTS[0];
	const limit = Math.min(telescope.reach, telescope.limit + APERTURE_STEP * aperture);
	check(
		discovered.every(id => {
			const object = COSMOS_OBJECTS_BY_ID[id];
			return !object || object.given || (object.magnitude <= limit && COSMOS_INSTRUMENTS.some(instrument => instrument.era === object.era && owns(instrument)));
		}),
		'discoveries',
	);

	const read = identified.flatMap(z => ELEMENTS[z - 1] ?? []);
	const skills = [...new Set(state.skillUpgrades)].reduce((sum, id) => {
		const { cost } = SKILL_UPGRADES[id] ?? {};
		return cost?.currency === CurrenciesTypes.DECAY_EVENTS ? sum + cost.amount : sum;
	}, shipyard[CurrenciesTypes.DECAY_EVENTS] ?? 0);
	check(read.reduce((sum, element) => sum + decayCost(element), skills) <= earned(CurrenciesTypes.DECAY_EVENTS), 'decay');
	const rods = rodsSpending(state.radiation.rods ?? 0);
	check(
		(Object.entries(LIGHTS) as [LightColor, CurrencyName][]).every(
			([color, currency]) =>
				read.reduce((sum, element) => sum + lightCost(element)[color] * TUNING.factorIn, (shipyard[currency] ?? 0) + (rods[currency] ?? 0)) <= earned(currency),
		),
		'light',
	);
	return issues;
}

function structureIssues(state: GameState, now: number, saveSeconds: number): string[] {
	const issues: string[] = [];
	const check = (ok: boolean, issue: string) => {
		if (!ok) issues.push(issue);
	};
	const currencies = new Set<string>(Object.values(CurrenciesTypes));
	for (const [name, currency] of Object.entries(state.currencies)) {
		check(currencies.has(name) && isAmount(currency?.amount) && isAmount(currency.earnedRun) && isAmount(currency.earnedAllTime), `currency:${name}`);
	}
	for (const [type, generator] of Object.entries(state.generators)) {
		check(
			GENERATOR_TYPES.includes(type as GeneratorType) &&
				isCount(generator?.count) &&
				generator.count <= MAX_GENERATORS &&
				generator.level === Math.floor(generator.count / GENERATOR_LEVEL_UP_COST),
			`generator:${type}`,
		);
	}
	/** Legacy ids are inert, so only what changes a stat is checked: duplicates and levels past the cap. */
	check(isUnique(state.upgrades), 'upgrades');
	check(isUnique(state.skillUpgrades), 'skills');
	check(isUnique(state.achievements), 'achievements');
	const leveled = [
		['photonUpgrades', state.photonUpgrades, ALL_PHOTON_UPGRADES],
		['chromaticUpgrades', state.chromaticUpgrades, CHROMATIC_UPGRADES],
		['radiationUpgrades', state.radiationUpgrades, RADIATION_UPGRADES],
	] as const;
	for (const [name, levels, registry] of leveled) {
		check(Object.entries(levels).every(([id, level]) => isCount(level) && level <= (registry[id]?.maxLevel ?? Infinity)), name);
	}
	const kept = Object.entries(state.keptGenerators);
	check(
		kept.every(([type, count]) => GENERATOR_TYPES.includes(type as GeneratorType) && isCount(count) && count <= (state.generators[type as GeneratorType]?.count ?? 0)) &&
			(kept.length === 0 || KEEP_GENERATOR_UPGRADES.some(id => state.upgrades.includes(id))),
		'keptGenerators',
	);
	check(COUNTERS.every(key => isCount(state[key])), 'counters');
	check([state.totalXP, state.highestAPS, state.highestAPSRun, state.inGameTime, state.radiation.mass].every(isAmount), 'stats');
	check(state.radiation.controlRodLevel >= 0 && state.radiation.controlRodLevel <= 1, 'radiation');
	/** Rods missing from the state of a page opened before they shipped count as steel. A tier needs Lead and the absorbers of every tier up to it. */
	const rods = state.radiation.rods ?? 0;
	const identified = new Set<unknown>(Array.isArray(state.periodic.identified) ? state.periodic.identified : []);
	check(isRodTier(rods) && (rods === 0 || [RODS_ELEMENT, ...ROD_TIERS.slice(0, rods).flatMap(({ elements }) => elements)].every(z => identified.has(z))), 'rods');
	check(Object.values(state.currencyBoosts).every(points => isCount(points) && points <= MAX_BOOST_POINTS), 'boosts');
	const latest = now + DATE_TOLERANCE_MS;
	check(state.startDate <= latest && state.lastSave <= latest, 'dates');
	check(state.runStartedAt === 0 || (state.runStartedAt >= state.startDate - DATE_TOLERANCE_MS && state.runStartedAt <= latest), 'runStart');
	const galaxy = readGalaxy(state.galaxy);
	issues.push(...discoveryIssues(state, saveSeconds, galaxy));
	issues.push(...galaxyIssues(state, now, galaxy));
	/** Read from the raw `galaxy`, a colony is never lost, so a skill owned needs its Systems for good. */
	const settled = Array.isArray(state.galaxy.colonies) ? state.galaxy.colonies.filter(colony => colony?.settled === true).length : 0;
	check(SYSTEM_SKILLS.every(({ id, systems }) => settled >= systems || !state.skillUpgrades.includes(id)), 'systems');
	return issues;
}

/** Atoms the generators from number `from` up to `to` cost, `Infinity` for counts past the float range and never NaN. */
function generatorSpend(type: GeneratorType, from: number, to: number): number {
	if (to <= from) return 0;
	const r = GENERATOR_COST_MULTIPLIER;
	return (GENERATORS[type].cost.amount * r ** from * (r ** (to - from) - 1)) / (r - 1);
}

/** Atoms the kept generators cost, which earlier runs paid. */
export function keptSpending(state: GameState): number {
	return GENERATOR_TYPES.reduce((cost, type) => {
		const count = state.keptGenerators[type];
		return isCount(count) ? cost + generatorSpend(type, 0, count) : cost;
	}, 0);
}

/** Atoms the generators and atom-priced upgrades bought in the current run cost, both reset on every Protonize unless retention kept the generators. */
export function runSpending(state: GameState): number {
	let cost = 0;
	for (const type of GENERATOR_TYPES) cost += generatorSpend(type, state.keptGenerators[type] ?? 0, state.generators[type]?.count ?? 0);
	for (const id of state.upgrades) {
		const price = UPGRADES[id]?.cost;
		if (price?.currency === CurrenciesTypes.ATOMS) cost += price.amount;
	}
	return cost;
}

const atMaxLevel = (registry: Record<string, { maxLevel: number }>): Record<string, number> =>
	Object.fromEntries(Object.entries(registry).map(([id, { maxLevel }]) => [id, maxLevel]));

/**
 * Most Starlight earned in `saveSeconds`: nothing behind the rate goes down, so today's rate bounds the past, and Ionize flashes use the maxed
 * reactor cap. Leaves the loaded singleton forced to the best case, `measure` wipes it.
 */
function maxStarlightEarned(saveSeconds: number): number {
	gameManager.currencyBoosts = { [CurrenciesTypes.STARLIGHT]: MAX_BOOST_POINTS };
	gameManager.radiationUpgrades = atMaxLevel(RADIATION_UPGRADES);
	gameManager.chromaticUpgrades = atMaxLevel(CHROMATIC_UPGRADES);
	/** `maxCpm` carries the save's own rod tier, which never goes down, the 'rods' and 'light' checks hold its elements and its price, and `maxIonizes` follows it (about 153 at the last tier). */
	const { maxCpm } = radiationManager;
	/** An Ionize past the maxed reactor cap, or faster than one per IONIZE_HOLD_SECONDS, can't happen under today's rules, so the count only clamps the bound. */
	const maxIonizes = Math.max(0, Math.floor((maxCpm - IONIZE_CPM) / IONIZE_CPM_STEP) + 1);
	gameManager.totalIonizesAllTime = Math.min(gameManager.totalIonizesAllTime, maxIonizes, Math.floor(saveSeconds / IONIZE_HOLD_SECONDS) + 1);
	const { baseStarlight, clicks, guestStars, starlightBoost, starlightPerSecond } = cosmosManager;
	let flash = 0;
	for (let ionize = 1; ionize <= gameManager.totalIonizesAllTime; ionize++) {
		flash += ionizeStarlightMultiplier(ionize) * (maxCpm / (IONIZE_CPM + IONIZE_CPM_STEP * (ionize - 1))) ** 2;
	}
	const taps = Object.values(clicks).reduce((sum, count) => sum + count, 0);
	const online = starlightPerSecond * (saveSeconds + SKY_CLICK_STARLIGHT_SECONDS * taps + GUEST_STAR_REWARD_SECONDS * guestStars);
	return RUN_BOUND_SLACK * (online + baseStarlight * starlightBoost * IONIZE_FLASH_SECONDS * flash) + 1;
}

/**
 * Measures a copy (server `$state` keeps the objects it is given) in the game singleton, then wipes it. Achievements are read with the owned
 * Quark items only, not the full pool of the bounds. `earned` holds those whose condition holds, `unearned` the failing `audited` ones.
 */
function measure(
	state: GameState,
	{ colliderTotal, ownedQuarkItems = [], totalUsers }: AuditContext,
	now: number,
	seconds: number,
	saveSeconds: number,
): { bounds: RunBounds; earned: string[]; starlightCap: number; unearned: string[] } {
	gameManager.resetAll();
	gameManager.loadSaveData(structuredClone({ ...state, activePowerUps: [] }));
	/** Server runes never cache a derived, so one effect table is pinned (again for the bounds). A caching build (tests) is never pinned. */
	const uncached = gameManager.effects !== gameManager.effects;
	const pinEffects = () => Object.defineProperty(gameManager, 'effects', { configurable: true, value: new EffectTable(gameManager.allEffectSources) });
	try {
		gameManager.colliderBonus = colliderBonus(colliderTotal);
		gameManager.quarkBoostSources = QUARK_SOURCES.filter(({ id }) => ownedQuarkItems.includes(id));
		gameManager.totalUsers = totalUsers;
		if (uncached) pinEffects();
		const earned: string[] = [];
		const unearned: string[] = [];
		for (const id of gameManager.achievements) {
			if (ACHIEVEMENTS[id].condition(gameManager)) earned.push(id);
			else if (ACHIEVEMENTS[id].audited) unearned.push(id);
		}
		gameManager.quarkBoostSources = QUARK_SOURCES;
		if (uncached) pinEffects();
		const bounds = measureRunBounds(gameManager, now, seconds);
		return { bounds, earned, starlightCap: maxStarlightEarned(saveSeconds), unearned };
	} finally {
		if (uncached) Reflect.deleteProperty(gameManager, 'effects');
		gameManager.colliderBonus = 0;
		gameManager.quarkBoostSources = [];
		gameManager.totalUsers = 0;
		gameManager.resetAll();
	}
}

/** Audits a submitted state against the balance and the previous accepted one. 'outdated' is an older client, 'malformed' no game state. */
export function auditScore(raw: unknown, context: AuditContext): ScoreAudit | 'malformed' | 'outdated' {
	const inspection = inspectScore(raw, context);
	if (typeof inspection === 'string') return inspection;
	const { checks, maxEarnedRun, ...audit } = inspection;
	return audit;
}

/** The audit with the number behind each failed check, `auditScore` is this minus the extras. */
export function inspectScore(raw: unknown, context: AuditContext): ScoreInspection | 'malformed' | 'outdated' {
	const { accountCreatedAt, now, previous } = context;
	if (!isObject(raw)) return 'malformed';
	if (raw.version !== SAVE_VERSION || raw.balanceVersion !== BALANCE_VERSION) return 'outdated';

	const input = structuredClone(raw);
	const sent = { ...input };
	const { state } = validateAndRepairGameState(input);
	if (!state) return 'malformed';

	const checks: AuditCheck[] = [];
	const issues: string[] = [];
	const fail = (id: string, value: number | null, limit: number | null, label: string) => {
		checks.push({ id, label, limit, value });
		if (!issues.includes(id)) issues.push(id);
	};

	/** The repair swaps a missing or broken stat for a fresh default, so a changed reference is a stat the client got wrong. */
	const repaired = Object.keys(statsConfig).filter(key => !OMITTED_KEYS.has(key) && input[key] !== sent[key]);
	if (repaired.length > 0) {
		for (const key of repaired) fail(`malformed:${key}`, null, null, `${key} is missing or broken`);
		return { ...emptyAudit(state), checks, issues, maxEarnedRun: null };
	}

	/** The client sets the save start, but no click predates it and `runSeconds` clamps a forged epoch. A device clock running ahead stamps a later start, so the margin is the date tolerance. */
	const saveSeconds = runSeconds(0, state.startDate, now + DATE_TOLERANCE_MS);
	for (const issue of structureIssues(state, now, saveSeconds)) fail(issue, null, null, STRUCTURE_LABELS[issue] ?? issue);
	for (const { label, limit, limitLabel, value } of findImplausible(state)) fail('plausibility', value, limit, `${label} vs ${limitLabel}`);
	if (issues.length > 0) return { ...emptyAudit(state), checks, issues, maxEarnedRun: null };

	const warnings: string[] = [];
	const atoms = state.currencies[CurrenciesTypes.ATOMS];
	const previousSnapshot = previous?.snapshot;
	const colonies = foundedColonies(state);
	const samePrestiges =
		previousSnapshot !== undefined &&
		state.totalElectronizesAllTime === previousSnapshot.electronizes &&
		state.totalIonizesAllTime === previousSnapshot.ionizes &&
		state.totalProtonisesAllTime === previousSnapshot.protonises;
	/**
	 * Every prestige restarts the run clock. A save with more of them whose run is older than the last submission means that submission came
	 * from a stale copy, such as one left on another computer, so it says nothing about this one.
	 */
	const sameLineage =
		previousSnapshot !== undefined &&
		previousSnapshot.startDate === state.startDate &&
		colonies >= (previousSnapshot.colonies ?? 0) &&
		state.totalClicksAllTime >= previousSnapshot.clicksAllTime &&
		state.totalElectronizesAllTime >= previousSnapshot.electronizes &&
		state.totalIonizesAllTime >= previousSnapshot.ionizes &&
		state.totalProtonisesAllTime >= previousSnapshot.protonises &&
		(samePrestiges || state.runStartedAt === 0 || state.runStartedAt >= previous!.receivedAt - CLOCK_TOLERANCE_MS);
	const sameRun = sameLineage && samePrestiges;
	const sinceLast = previous ? (now - previous.receivedAt) / 1000 : 0;

	/**
	 * The same run keeps its credited start and a new run of the same save began after the last submission. Any other save only has to fit
	 * the account: a new browser submits its empty game before the cloud save arrives, and two devices can alternate.
	 */
	const runStart = sameRun ? previousSnapshot.runStartedAt : state.runStartedAt > 0 ? Math.min(state.runStartedAt, now) - CLOCK_TOLERANCE_MS : 0;
	const knownSince = sameRun ? null : sameLineage ? previous!.receivedAt : accountCreatedAt;
	let seconds = runSeconds(runStart, state.startDate, now);
	if (knownSince !== null) seconds = Math.min(seconds, Math.max(0, now - knownSince + CLOCK_TOLERANCE_MS) / 1000);
	const { bounds, earned, starlightCap, unearned } = measure(state, context, now, seconds, saveSeconds);
	if (unearned.length > 0) fail('achievementClaims', unearned.length, 0, `${STRUCTURE_LABELS.achievementClaims}: ${unearned.join(', ')}`);
	const starlightEarned = state.currencies[CurrenciesTypes.STARLIGHT]?.earnedAllTime ?? 0;
	if (starlightEarned > starlightCap) fail('starlightEarned', starlightEarned, starlightCap, 'Starlight earned all time vs what the Cosmos could radiate since the save start');
	const cap = maxRunAtoms(bounds, seconds, state.totalClicksRun);
	if (atoms.earnedRun > cap) fail('production', atoms.earnedRun, cap, 'Atoms earned this run');
	/** The duration is floored too: a device clock ahead of the server can credit a long run with no time at all. */
	const flooredCap = maxRunAtoms(bounds, Math.max(seconds, CLOCK_TOLERANCE_MS / 1000), state.totalClicksRun);
	const forgedLimit = FORGED_FACTOR * Math.max(FORGED_MIN_LIMIT, flooredCap);
	if (atoms.earnedRun > forgedLimit) fail('forged', atoms.earnedRun, forgedLimit, 'Atoms earned this run vs a billion times what it could make');
	/** Offline auto-clicks count without adding play time, so the fastest auto-click over the whole save comes on top. */
	const clickLimit = MAX_TOTAL_CLICKS_PER_SECOND * ((state.inGameTime + CLOCK_TOLERANCE_MS) / 1000) + MAX_AUTO_CLICKS_PER_SECOND * saveSeconds;
	if (state.totalClicksAllTime > clickLimit) fail('clickRate', state.totalClicksAllTime, clickLimit, 'Clicks all time vs 1,000 a second of play plus the auto clicker');
	const heldLimit = atoms.earnedRun * (1 + FLOAT_DRIFT) + 1;
	if (atoms.amount > heldLimit) fail('atoms', atoms.amount, heldLimit, 'Atoms held vs earned this run');
	const xpLimit = atoms.earnedRun * bounds.xpPerAtom * RUN_BOUND_SLACK + 1;
	if (state.totalXP > xpLimit) fail('xp', state.totalXP, xpLimit, 'Total XP vs XP from atoms earned this run');
	/** Only a run started since runStartedAt exists has an earned total that counts every purchase from zero. */
	if (state.runStartedAt > 0) {
		const spent = runSpending(state);
		const spendingLimit = (atoms.earnedRun * (1 + FLOAT_DRIFT) - atoms.amount) * RUN_BOUND_SLACK + 1e4;
		if (spent > spendingLimit) fail('spending', spent, spendingLimit, 'Atoms spent this run vs earned minus held');
	}
	/** Generators carried in from earlier runs were paid with atoms earned before this one, so they fit what it did not earn. */
	const keptCost = keptSpending(state);
	if (keptCost > 0) {
		const keptLimit = (atoms.earnedAllTime * (1 + FLOAT_DRIFT) - atoms.earnedRun) * RUN_BOUND_SLACK + 1e4;
		if (keptCost > keptLimit) fail('kept', keptCost, keptLimit, 'Kept generators vs atoms earned before this run');
	}

	if (sameRun) {
		const growth = atoms.earnedRun - previousSnapshot.atomsEarnedRun;
		const growthLimit = maxRunAtoms(bounds, sinceLast, state.totalClicksRun - previousSnapshot.clicksRun);
		if (growth > growthLimit) fail('growth', growth, growthLimit, 'Atoms gained since the previous submission');
		/** Within a run the kept generators only ever stay the same, so a rising cost means the client added to them. */
		if (typeof previousSnapshot.keptCost === 'number') {
			const keptGrowthLimit = previousSnapshot.keptCost * (1 + FLOAT_DRIFT) + 1;
			if (keptCost > keptGrowthLimit) fail('kept', keptCost, keptGrowthLimit, 'Kept generators vs the previous submission');
		}
	}
	/** Foundings only grow, each no faster than `minNewFlightMs`, measured on server time. */
	if (sameLineage && typeof previousSnapshot.colonies === 'number') {
		const growth = colonies - previousSnapshot.colonies;
		const growthLimit = Math.floor((sinceLast * 1000 + CLOCK_TOLERANCE_MS) / minNewFlightMs(readGalaxy(state.galaxy)!)) + 1;
		if (growth > growthLimit) fail('coloniesGrowth', growth, growthLimit, 'Colonies founded since the previous submission vs the flights that fit the time between');
	}
	if (sameLineage && sinceLast >= MIN_RATE_WINDOW_SECONDS) {
		if (state.totalClicksAllTime - previousSnapshot.clicksAllTime > (bounds.autoClicksPerSecond + HUMAN_CLICKS_PER_SECOND) * sinceLast) warnings.push('clicks');
		if (state.totalProtonisesAllTime - previousSnapshot.protonises > MAX_PROTONISES_PER_SECOND * sinceLast) warnings.push('protonise_rate');
		if (state.inGameTime - previousSnapshot.inGameTime > sinceLast * 1000 + CLOCK_TOLERANCE_MS) warnings.push('play_time');
	}

	const audit = emptyAudit(state);
	return { ...audit, checks, earnedAchievements: earned, issues, maxEarnedRun: cap, snapshot: { ...audit.snapshot, runStartedAt: now - seconds * 1000 }, warnings };
}

/** A broken shipyard reads as none, the audit that stops on it never reaches the growth check. */
const foundedColonies = (state: GameState) => (Array.isArray(state.galaxy.colonies) ? state.galaxy.colonies.length : 0);

function emptyAudit(state: GameState): ScoreAudit {
	const atoms = state.currencies[CurrenciesTypes.ATOMS] ?? { amount: 0, earnedAllTime: 0, earnedRun: 0 };
	const snapshot: ScoreSnapshot = {
		atomsEarnedRun: atoms.earnedRun,
		clicksAllTime: state.totalClicksAllTime,
		clicksRun: state.totalClicksRun,
		colonies: foundedColonies(state),
		electronizes: state.totalElectronizesAllTime,
		inGameTime: state.inGameTime,
		ionizes: state.totalIonizesAllTime,
		keptCost: keptSpending(state),
		protonises: state.totalProtonisesAllTime,
		runStartedAt: state.runStartedAt,
		startDate: state.startDate,
	};
	return { atoms: atoms.amount, earnedAchievements: [], issues: [], level: levelFromTotalXP(state.totalXP), snapshot, warnings: [] };
}
