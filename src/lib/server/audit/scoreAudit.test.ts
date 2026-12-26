import { beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { ACHIEVEMENTS } from '#data/achievements.js';
import { CHROMATIC_UPGRADES } from '#data/chromatic.js';
import { apertureCost, bodyStudyCost, COSMOS_INSTRUMENTS, COSMOS_OBJECTS_BY_ID, SPECTROSCOPE_ID, STUDY_MS, studyCost } from '#data/cosmos.js';
import { CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
import { decayCost, ELEMENTS, lightCost, TUNING, type LightColor, zs } from '#data/elements.js';
import { GENERATOR_TYPES, GENERATORS } from '#data/generators.js';
import { GUEST_STAR_INTERVAL_MS } from '#data/guestStars.js';
import { QUARK_SHOP } from '#data/quarkShop.js';
import { RADIATION_UPGRADES } from '#data/radiationUpgrades.js';
import { reactorCeiling, ROD_MATERIALS, ROD_TIERS, RODS_ELEMENT, rodsSpending, TOP_RODS } from '#data/rods.js';
import { FORGE_MILESTONES, siteStudyCost } from '#data/sites.js';
import { SKILL_UPGRADES } from '#data/skillTree.js';
import { STARS_BY_ID } from '#data/stars.js';
import {
	COLONY_COLONISTS,
	COLONY_PIECE_MS,
	COLONY_PIECES,
	deepScanReadyAt,
	DRIVES,
	FIRST_FLIGHT_MS,
	flightMs,
	HOP_MS,
	MOON_TRIP_MS,
	PAID_PART_IDS,
	PAID_PARTS,
	SHIELD_HOLD_MS,
	SHIELDS,
	STAR_CHART_TARGETS,
	SWEEP_MS,
} from '#data/starship.js';
import { generateSystem, passOf } from '#data/systems.js';
import { UPGRADES } from '#data/upgrades.js';
import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { EffectTable } from '#helpers/effects.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
import { IONIZE_CPM, IONIZE_CPM_STEP, IONIZE_HOLD_SECONDS, radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
import { measureRunBounds } from '#helpers/audit/runBounds.js';
import { statsConfig } from '#helpers/stats.js';
import { GENERATOR_COST_MULTIPLIER, PROTONS_ATOMS_REQUIRED } from '#lib/constants.js';
import { type AuditedGalaxy, galaxySpending, MIN_FLIGHT_FACTOR, minNewFlightMs, PIECE_MS_FLOOR, readGalaxy } from '#lib/server/audit/galaxyAudit.server.js';
import { CLOCK_TOLERANCE_MS, DATE_TOLERANCE_MS } from '#lib/server/audit/guards.server.js';
import { auditScore, inspectScore, keptSpending, type PreviousScore, runSpending, type ScoreAudit, type ScoreInspection } from '#lib/server/audit/scoreAudit.server.js';
import type { EffectStat, GalaxyColony, GameState } from '#lib/types/game.js';
import { floodReactor, payEveryPart } from '../../../../tests/galaxyFixtures.js';
import { playHonestRun } from '../../../../tests/simulatedRun.js';

/** The flight time the audit allows, with every speed-up owned. */
const fast = (from: string, to: string) => flightMs(from, to, [], MIN_FLIGHT_FACTOR);

/** The bot plays on a clock starting at 0, its states are moved to a real date so the date checks see a plausible save. */
const OFFSET = Date.UTC(2026, 0, 1);

interface Capture {
	now: number;
	state: GameState;
}

let captures: Capture[] = [];
/** The client holds an ended run 5 minutes at most, and submits again a minute after sending it. */
const HELD_MS = 5 * 60_000;
const NEXT_MS = HELD_MS + 60_000;
/** The state just before each prestige, and the first snapshot at least `NEXT_MS` after it. */
const endedRuns: { ended: Capture; next?: Capture }[] = [];

/** What the client sends: its current state without the settings, tutorial and daily stats. */
function capture(): Capture {
	const clock = gameManager.clock();
	const state = JSON.parse(JSON.stringify(gameManager.auditedState())) as GameState;
	state.startDate += OFFSET;
	state.lastSave = OFFSET + clock;
	state.lastInteractionTime += OFFSET;
	if (state.runStartedAt > 0) state.runStartedAt += OFFSET;
	return { now: OFFSET + clock, state: state as GameState };
}

/** The bot signs up as it starts playing. */
const context = (now: number, previous: PreviousScore | null = null, totalUsers = 0) => ({ accountCreatedAt: OFFSET, colliderTotal: 0, now, previous, totalUsers });
const audit = ({ now, state }: Capture, previous: PreviousScore | null = null, totalUsers = 0) => auditScore(state, context(now, previous, totalUsers)) as ScoreAudit;
const atomsOf = (state: GameState) => state.currencies[CurrenciesTypes.ATOMS];
const runId = ({ state }: Capture) => `${state.totalProtonisesAllTime}:${state.totalElectronizesAllTime}:${state.totalIonizesAllTime}`;
/** A late state with a known run start, past the first Protonize. */
const lateRun = () => captures.findLast(({ state }) => state.runStartedAt > 0 && atomsOf(state).earnedRun > 1e12)!;
const earn = (state: GameState, currency: CurrencyName, amount: number) => {
	state.currencies[currency] = { amount: 0, earnedAllTime: amount, earnedRun: amount };
};
/** Starlight the instruments up to `id` cost together, they are only bought in list order. */
const instrumentsCost = (id: string) => COSMOS_INSTRUMENTS.slice(0, COSMOS_INSTRUMENTS.findIndex(instrument => instrument.id === id) + 1).reduce((sum, { cost }) => sum + cost, 0);
/** Issues the audit finds on the late state after `edit`. */
const edited = (edit: (state: GameState) => void) => {
	const entry = structuredClone(lateRun());
	edit(entry.state);
	return audit(entry).issues;
};
const atMaxLevel = (registry: Record<string, { maxLevel: number }>) => Object.fromEntries(Object.entries(registry).map(([id, { maxLevel }]) => [id, maxLevel]));
/** The limit of the `starlightEarned` check on `base` after `edit`, with an earned amount no bound reaches so the check always reports it. */
const starlightLimit = (edit: (state: GameState) => void, base: Capture = lateRun()) => {
	const entry = structuredClone(base);
	entry.state.runStartedAt = 0;
	edit(entry.state);
	earn(entry.state, CurrenciesTypes.STARLIGHT, 1e300);
	const inspection = inspectScore(entry.state, context(entry.now));
	if (typeof inspection === 'string') throw new Error(inspection);
	const check = inspection.checks.find(({ id }) => id === 'starlightEarned');
	expect(check, inspection.issues.join(', ')).toBeDefined();
	return check!.limit!;
};

/** Playing six hours takes several seconds, past the default hook timeout on a busy machine. */
beforeAll(() => {
	gameManager.beforePrestige = () => endedRuns.push({ ended: capture() });
	playHonestRun('balanced', 6, () => {
		const entry = capture();
		captures.push(entry);
		for (const run of endedRuns) if (entry.now >= run.ended.now + NEXT_MS) run.next ??= entry;
	});
	gameManager.beforePrestige = () => {};
	captures = captures.filter((_, i) => i % 6 === 0);
}, 60_000);

beforeEach(() => gameManager.resetAll());

describe('honest states', () => {
	test('pass on their own', () => {
		for (const entry of captures) expect(audit(entry).issues, `at ${entry.now - OFFSET} ms`).toEqual([]);
	});

	test('pass against the previous submission of the same run', () => {
		let pairs = 0;
		for (let i = 1; i < captures.length; i++) {
			if (runId(captures[i]) !== runId(captures[i - 1])) continue;
			const previous = { receivedAt: captures[i - 1].now, snapshot: audit(captures[i - 1]).snapshot };
			const result = audit(captures[i], previous);
			expect(result.issues).toEqual([]);
			expect(result.warnings).toEqual([]);
			pairs++;
		}
		expect(pairs).toBeGreaterThan(5);
	});

	test('pass when the end of a run arrives as late as the client holds it, then the new run after it', () => {
		const followed = endedRuns.filter(run => run.next);
		expect(followed.length).toBeGreaterThan(2);
		for (const { ended, next } of followed) {
			const late = audit({ ...ended, now: ended.now + HELD_MS });
			expect(late.issues).toEqual([]);
			const result = audit(next!, { receivedAt: next!.now - 60_000, snapshot: late.snapshot });
			expect(result.issues).toEqual([]);
			expect(result.warnings).toEqual([]);
		}
	});

	test('read the score from the state, never from the client', () => {
		const entry = lateRun();
		const result = audit(entry);
		gameManager.loadSaveData(entry.state);
		expect(result.atoms).toBe(gameManager.atoms);
		expect(result.level).toBe(gameManager.playerLevel);
	});

	/** The Worker's server-compiled runes never cache `effects`, so `measure` pins a table for each pass: it must audit like the caching build and leave no pin behind. */
	test('give the same verdict when the effect table is never cached', () => {
		const entry = lateRun();
		const cached = audit(entry);
		expect(cached.earnedAchievements.length).toBeGreaterThan(0);
		Object.defineProperty(gameManager, 'effects', { configurable: true, get: () => new EffectTable(gameManager.allEffectSources) });
		try {
			expect(audit(entry)).toEqual(cached);
		} finally {
			Reflect.deleteProperty(gameManager, 'effects');
		}
		expect(Object.hasOwn(gameManager, 'effects')).toBe(false);
		expect(gameManager.effects).toBeInstanceOf(EffectTable);
	});

	test('leave the shared game singleton empty', () => {
		audit(lateRun());
		expect(gameManager.atoms).toBe(0);
		expect(gameManager.upgrades).toEqual([]);
		expect(Object.hasOwn(gameManager, 'effects')).toBe(false);
		/** The Starlight bound forces these to their best case while it measures. */
		expect(gameManager.totalIonizesAllTime).toBe(0);
		expect(gameManager.currencyBoosts).toEqual({});
		expect(gameManager.radiationUpgrades).toEqual({});
		expect(gameManager.chromaticUpgrades).toEqual({});
	});
});

describe('edited states', () => {
	test('atoms far past what the generators make are rejected', () => {
		const entry = structuredClone(lateRun());
		const atoms = atomsOf(entry.state);
		atoms.amount *= 1e30;
		atoms.earnedRun *= 1e30;
		atoms.earnedAllTime *= 1e30;
		expect(audit(entry).issues).toContain('production');
	});

	test('generators the run never paid for are rejected', () => {
		const entry = structuredClone(lateRun());
		const count = (entry.state.generators.blackHole?.count ?? 0) + 400;
		entry.state.generators.blackHole = { count, level: Math.floor(count / 100), unlocked: true };
		expect(audit(entry).issues).toContain('spending');
	});

	test('a jump since the previous submission is rejected', () => {
		const entry = lateRun();
		const previous = { receivedAt: entry.now - 30_000, snapshot: audit(entry).snapshot };
		const jumped = structuredClone(entry);
		const atoms = atomsOf(jumped.state);
		atoms.amount *= 1e6;
		atoms.earnedRun *= 1e6;
		atoms.earnedAllTime *= 1e6;
		expect(audit(jumped, previous).issues).toContain('growth');
	});

	test('duplicated ids, broken generators and missing stats are rejected, inert legacy ids are not', () => {
		const legacy = structuredClone(lateRun());
		legacy.state.upgrades = [...legacy.state.upgrades, 'xpBoost0'];
		legacy.state.achievements = [...legacy.state.achievements, 'first_atom'];
		expect(audit(legacy).issues).toEqual([]);

		const entry = structuredClone(lateRun());
		entry.state.upgrades = [...entry.state.upgrades, entry.state.upgrades[0]];
		entry.state.generators.molecule = { count: 500, level: 99, unlocked: true };
		expect(audit(entry).issues).toEqual(expect.arrayContaining(['upgrades', 'generator:molecule']));

		const missing = structuredClone(lateRun());
		delete (missing.state as Partial<GameState>).generators;
		expect(audit(missing).issues).toEqual(['malformed:generators']);
	});

	describe('Cosmos and Periodic Table', () => {
		const jupiter = COSMOS_OBJECTS_BY_ID.jupiter;
		const firstTwoStudies = studyCost(jupiter, 0) + studyCost(jupiter, 1);

		test('study levels past the Starlight earned are rejected, the exact price passes', () => {
			expect(edited(state => (state.cosmos.studies = { jupiter: 1e6 }))).toEqual(expect.arrayContaining(['starlight']));
			expect(edited(state => (state.cosmos.studies = { jupiter: 1.5 }))).toContain('cosmos');
			expect(
				edited(state => {
					state.cosmos.studies = { jupiter: 2 };
					earn(state, CurrenciesTypes.STARLIGHT, firstTwoStudies);
				}),
			).not.toContain('starlight');
			expect(
				edited(state => {
					state.cosmos.studies = { jupiter: 2 };
					earn(state, CurrenciesTypes.STARLIGHT, firstTwoStudies * 0.99);
				}),
			).toContain('starlight');
		});

		test('Periodic source studies share the Starlight budget with the Cosmos studies', () => {
			const issues = (starlight: number) =>
				edited(state => {
					state.cosmos.studies = { jupiter: 1 };
					state.periodic.sites = { bigbang: { index: 0, level: 1, progress: 0 } };
					earn(state, CurrenciesTypes.STARLIGHT, starlight);
				});
			expect(issues(studyCost(jupiter, 0) + siteStudyCost(0))).not.toContain('starlight');
			expect(issues(siteStudyCost(0))).toContain('starlight');
		});

		test('duplicated discoveries, instruments and elements are rejected', () => {
			expect(edited(state => (state.cosmos.discovered = ['mira', 'mira']))).toContain('cosmos');
			expect(edited(state => (state.cosmos.instruments = ['eye', 'eye']))).toContain('cosmos');
			expect(edited(state => (state.periodic.identified = [1, 1]))).toContain('periodic');
		});

		test('sky clicks must be whole counts that fit the time since the save start', () => {
			expect(edited(state => (state.cosmos.clicks = { sun: 1.5 }))).toContain('cosmos');
			expect(edited(state => (state.cosmos.clicks = { sun: 1e12 }))).toContain('skyClicks');
			expect(edited(state => (state.cosmos.clicks = { sun: 10_000 }))).toEqual([]);
		});

		test('a device clock running an hour ahead of the server does not refuse the clicks of a save that just started', () => {
			const entry = structuredClone(lateRun());
			entry.state.startDate = entry.now + 3_600_000;
			entry.state.cosmos.clicks = { sun: 1000 };
			expect(audit(entry).issues).not.toContain('skyClicks');
		});

		test('sky achievements need the clicks behind them', () => {
			const claimed = (clicks: number) =>
				edited(state => {
					state.cosmos.clicks = { sun: clicks };
					state.achievements = [...state.achievements, 'cosmos_clicks_sun_10', 'cosmos_clicks_sun_500'];
				});
			expect(claimed(499)).toContain('achievementClaims');
			expect(claimed(500)).toEqual([]);
		});

		test('guest stars must be whole counts that fit the time since the save start', () => {
			expect(edited(state => (state.cosmos.guestStars = 1e6))).toContain('guestStars');
			expect(edited(state => (state.cosmos.guestStars = 2.5))).toContain('cosmos');
			expect(edited(state => (state.cosmos.guestStars = 80))).toEqual([]);
		});

		test('guest star achievements need the catches behind them', () => {
			const claimed = (guestStars: number) =>
				edited(state => {
					state.cosmos.guestStars = guestStars;
					state.achievements = [...state.achievements, 'cosmos_guest_stars_1', 'cosmos_guest_stars_25'];
				});
			expect(claimed(3)).toContain('achievementClaims');
			expect(claimed(25)).toEqual([]);
		});

		test('neutrinos must be whole counts that fit the time since the save start', () => {
			expect(edited(state => (state.periodic.neutrinos = 1.5))).toContain('periodic');
			expect(edited(state => (state.periodic.neutrinos = 1e9))).toContain('neutrinos');
			expect(edited(state => (state.periodic.neutrinos = 80))).toEqual([]);
		});

		test('neutrino achievements need the catches behind them', () => {
			const claimed = (neutrinos: number) =>
				edited(state => {
					state.periodic.neutrinos = neutrinos;
					state.achievements = [...state.achievements, 'table_neutrinos_1', 'table_neutrinos_25'];
				});
			expect(claimed(24)).toContain('achievementClaims');
			expect(claimed(25)).toEqual([]);
		});

		test('every element identified with no Light or Decay events earned is rejected, the cheapest tuning passes', () => {
			const all = ELEMENTS.map(({ z }) => z);
			expect(edited(state => (state.periodic.identified = all))).toEqual(expect.arrayContaining(['decay', 'light']));

			const cheapest = (color: LightColor) => ELEMENTS.reduce((sum, element) => sum + lightCost(element)[color] * TUNING.factorIn, 0);
			const decay = ELEMENTS.reduce((sum, element) => sum + decayCost(element), 0);
			/** The Cosmos behind the spectroscope's Starlight is not played, so `starlightEarned` is expected and only the Periodic Table checks are asserted. */
			const honest = edited(state => {
				state.cosmos.instruments = [SPECTROSCOPE_ID];
				state.periodic.identified = all;
				state.periodic.forges = 5;
				earn(state, CurrenciesTypes.STARLIGHT, instrumentsCost(SPECTROSCOPE_ID));
				earn(state, CurrenciesTypes.DECAY_EVENTS, decay);
				earn(state, CurrenciesTypes.BLUE_LIGHT, cheapest('blue'));
				earn(state, CurrenciesTypes.GREEN_LIGHT, cheapest('green'));
				earn(state, CurrenciesTypes.RED_LIGHT, cheapest('red'));
			});
			expect(honest).not.toEqual(expect.arrayContaining(['decay']));
			expect(honest).not.toEqual(expect.arrayContaining(['light']));
			expect(honest).not.toEqual(expect.arrayContaining(['periodic']));
		});

		test('forges past what the identified elements unlock are rejected', () => {
			expect(edited(state => (state.periodic.forges = 2))).toContain('periodic');
			expect(
				edited(state => {
					state.cosmos.instruments = [SPECTROSCOPE_ID];
					state.periodic.identified = ELEMENTS.slice(0, FORGE_MILESTONES[0]).map(({ z }) => z);
					state.periodic.forges = 2;
					earn(state, CurrenciesTypes.STARLIGHT, instrumentsCost(SPECTROSCOPE_ID));
				}),
			).not.toContain('periodic');
		});
	});

	describe('achievement claims', () => {
		const claimOwning = (ownedQuarkItems: string[] | undefined, edit: (state: GameState) => void, ...ids: string[]) => {
			for (const id of ids) expect(ACHIEVEMENTS[id], id).toBeDefined();
			const entry = structuredClone(lateRun());
			entry.state.achievements = [...entry.state.achievements.filter(id => !ACHIEVEMENTS[id]?.audited), ...ids];
			edit(entry.state);
			const inspection = inspectScore(entry.state, { ...context(entry.now), ownedQuarkItems });
			if (typeof inspection === 'string') throw new Error(inspection);
			return inspection;
		};
		const claim = (edit: (state: GameState) => void, ...ids: string[]) => claimOwning(undefined, edit, ...ids);

		test('a counter tier claimed past its counter is rejected, naming that tier only', () => {
			const refused = claim(state => (state.totalIonizesAllTime = 4), 'ionizes_1', 'ionizes_5');
			expect(refused.issues).toContain('achievementClaims');
			const label = refused.checks.find(({ id }) => id === 'achievementClaims')!.label;
			expect(label).toContain('ionizes_5');
			expect(label).not.toContain('ionizes_1');
			expect(claim(state => (state.totalIonizesAllTime = 5), 'ionizes_1', 'ionizes_5').issues).not.toContain('achievementClaims');
		});

		test('a currency tier claimed past the amount earned all time is rejected', () => {
			const earned = (amount: number) => (state: GameState) => {
				state.currencies[CurrenciesTypes.RED_LIGHT] = { amount: 0, earnedAllTime: amount, earnedRun: amount };
			};
			expect(claim(earned(99), 'red_light_100').issues).toContain('achievementClaims');
			expect(claim(earned(100), 'red_light_100').issues).not.toContain('achievementClaims');
		});

		test('Spectrum tiers need the breaks of the weakest color', () => {
			const kills = (green: number) => (state: GameState) => {
				state.chromatic.kills = { blue: 50, green, red: 50 };
			};
			expect(claim(kills(49), 'spectrum_5').issues).toContain('achievementClaims');
			expect(claim(kills(50), 'spectrum_5').issues).not.toContain('achievementClaims');
		});

		test('achievements whose progress can drop or reset are never refused', () => {
			const unchecked = [
				Object.keys(ACHIEVEMENTS).findLast(id => id.startsWith('aps_'))!,
				Object.keys(ACHIEVEMENTS).findLast(id => id.startsWith('levels_'))!,
				'1500_blackHole',
				'higgs_no_atoms',
			];
			expect(claim(() => {}, ...unchecked).issues).not.toContain('achievementClaims');
		});

		/** The late state may already own the tier a test claims, and a duplicated id stops the audit before the conditions are read. */
		const unique = (state: GameState) => {
			state.achievements = [...new Set(state.achievements)];
		};

		test('earned achievements are the claimed ones whose condition holds, run-scoped tiers included', () => {
			const tiers = Object.keys(ACHIEVEMENTS).filter(id => id.startsWith('levels_'));
			const level = audit(lateRun()).level;
			const reached = tiers.findLast(id => Number(id.slice('levels_'.length)) <= level)!;
			const beyond = tiers.find(id => Number(id.slice('levels_'.length)) > level)!;
			const { earnedAchievements, issues } = claim(unique, reached, beyond);
			expect(issues).toEqual([]);
			expect(earnedAchievements).toContain(reached);
			expect(earnedAchievements).not.toContain(beyond);
		});

		test('conditions count the Quark boosts the player owns and not the rest of the pool the bounds are measured with', () => {
			gameManager.loadSaveData(structuredClone({ ...lateRun().state, activePowerUps: [] }));
			const base = gameManager.atomsPerSecond;
			const boost = QUARK_SHOP.boost_global_production;
			gameManager.quarkBoostSources = [{ effects: boost.effects!, id: boost.id, name: boost.name }];
			const boosted = gameManager.atomsPerSecond;
			gameManager.quarkBoostSources = [];
			gameManager.resetAll();

			const reachable = 'test_aps_reachable';
			const onlyBoosted = 'test_aps_only_boosted';
			const threshold = Math.sqrt(base * boosted);
			expect(boosted).toBeGreaterThan(base);
			ACHIEVEMENTS[reachable] = { condition: manager => manager.atomsPerSecond >= base * 0.99, description: '', id: reachable, name: '' };
			ACHIEVEMENTS[onlyBoosted] = { condition: manager => manager.atomsPerSecond >= threshold, description: '', id: onlyBoosted, name: '' };
			try {
				const unowned = claim(unique, reachable, onlyBoosted).earnedAchievements;
				expect(unowned).toContain(reachable);
				expect(unowned).not.toContain(onlyBoosted);
				expect(claimOwning([], unique, reachable, onlyBoosted).earnedAchievements).not.toContain(onlyBoosted);
				expect(claimOwning(['convenience_auto_buy_speed'], unique, reachable, onlyBoosted).earnedAchievements).not.toContain(onlyBoosted);
				expect(claimOwning([boost.id], unique, reachable, onlyBoosted).earnedAchievements).toEqual(expect.arrayContaining([reachable, onlyBoosted]));
			} finally {
				delete ACHIEVEMENTS[reachable];
				delete ACHIEVEMENTS[onlyBoosted];
			}
		});
	});

	describe('client-set counters and dates', () => {
		/** Atoms multiplied by `factor`, after `edit` changed what the client claims about the run. */
		function inflated(entry: Capture, factor: number, edit: (state: GameState) => void = () => {}): Capture {
			const copy = structuredClone(entry);
			edit(copy.state);
			const atoms = atomsOf(copy.state);
			atoms.amount *= factor;
			atoms.earnedRun *= factor;
			atoms.earnedAllTime *= factor;
			return copy;
		}
		/** Smallest power of two the audit refuses as more atoms than the run could make. */
		function rejectedFrom(run: (factor: number) => ScoreAudit): number {
			for (let factor = 2; factor < 1e30; factor *= 2) if (run(factor).issues.includes('production')) return factor;
			return Infinity;
		}
		const inflateClicks = (times: number) => (state: GameState) => {
			state.totalClicksAllTime += state.totalClicksRun * (times - 1);
			state.totalClicksRun *= times;
		};
		const backdate = (state: GameState) => {
			state.startDate = Date.UTC(2024, 9, 31);
			state.runStartedAt = 0;
		};

		test('clicks past human speed raise the bound no further', () => {
			const entry = lateRun();
			/** Both stay safe integers, which the counter check needs, and both are past what a human clicks in the run. */
			const humanCap = rejectedFrom(factor => audit(inflated(entry, factor, inflateClicks(1e4))));
			expect(humanCap).toBeLessThan(Infinity);
			expect(rejectedFrom(factor => audit(inflated(entry, factor, inflateClicks(1e8))))).toBe(humanCap);
		});

		test('a save start moved back before the account buys no run time', () => {
			const entry = lateRun();
			const limit = rejectedFrom(factor => audit(inflated(entry, factor)));
			expect(rejectedFrom(factor => audit(inflated(entry, factor, backdate)))).toBeLessThanOrEqual(limit);
		});

		test('the account count comes from the server, a total claimed by the client is ignored', () => {
			const entry = structuredClone(lateRun());
			if (!entry.state.upgrades.includes('proton_community_power')) entry.state.upgrades.push('proton_community_power');
			const forged = structuredClone(entry);
			(forged.state as GameState & { totalUsers: number }).totalUsers = 1e12;

			const plain = rejectedFrom(factor => audit(inflated(entry, factor)));
			expect(plain).toBeLessThan(Infinity);
			expect(rejectedFrom(factor => audit(inflated(forged, factor)))).toBe(plain);
			expect(rejectedFrom(factor => audit(inflated(forged, factor), null, 1e12))).toBeGreaterThan(plain);
			expect(rejectedFrom(factor => audit(inflated(entry, factor), null, 100_000))).toBeGreaterThan(plain);
		});

		test('the credited run start never predates what the server saw', () => {
			const entry = lateRun();
			const tolerance = 10 * 60_000;
			const firstAfterSignUp = auditScore(entry.state, { ...context(entry.now), accountCreatedAt: entry.now - 60_000 }) as ScoreAudit;
			expect(firstAfterSignUp.snapshot.runStartedAt).toBeCloseTo(entry.now - 60_000 - tolerance, -2);

			const { snapshot } = audit(entry);
			const olderRun = { receivedAt: entry.now - 120_000, snapshot: { ...snapshot, protonises: snapshot.protonises - 1 } };
			/** A run the client reports late starts a few minutes before that submission arrived, within the clock margin. */
			const prestiged = structuredClone(entry);
			prestiged.state.runStartedAt = entry.now - 7 * 60_000;
			expect(audit(prestiged, olderRun).snapshot.runStartedAt).toBeCloseTo(entry.now - 120_000 - tolerance, -2);

			const otherSave = { receivedAt: entry.now - 120_000, snapshot: { ...snapshot, startDate: entry.state.startDate + 1 } };
			expect(audit(entry, otherSave).snapshot.runStartedAt).toBe(snapshot.runStartedAt);
			const recent = auditScore(entry.state, { ...context(entry.now, otherSave), accountCreatedAt: entry.now - 60_000 }) as ScoreAudit;
			expect(recent.snapshot.runStartedAt).toBe(firstAfterSignUp.snapshot.runStartedAt);

			const credited = audit(entry).snapshot;
			expect(credited.runStartedAt).toBeCloseTo(entry.state.runStartedAt - tolerance, -2);
			const movedBack = structuredClone(entry);
			movedBack.state.runStartedAt -= 24 * 3_600_000;
			expect(audit(movedBack, { receivedAt: entry.now - 60_000, snapshot: credited }).snapshot.runStartedAt).toBe(credited.runStartedAt);
		});
	});

	test('superhuman clicking is only a warning', () => {
		const entry = lateRun();
		const { snapshot } = audit(entry);
		const previous = { receivedAt: entry.now - 600_000, snapshot: { ...snapshot, clicksAllTime: snapshot.clicksAllTime - 1e7, clicksRun: snapshot.clicksRun } };
		const result = audit(entry, previous);
		expect(result.warnings).toContain('clicks');
		expect(result.issues).toEqual([]);
	});
});

const DAY_MS = 24 * 3_600_000;

describe('a save the server did not see last', () => {
	/** A two-month run that earned half of the most the audit allows it, and the empty game a new browser submitted just before. */
	function cloudSave() {
		const entry = structuredClone(lateRun());
		const { now, state } = entry;
		state.startDate = state.runStartedAt = now - 60 * DAY_MS;
		const limit = (inspectScore(state, { ...context(now), accountCreatedAt: state.startDate }) as ScoreInspection).maxEarnedRun!;
		/** Holding none, so the run's purchases fit what it spent. */
		Object.assign(atomsOf(state), { amount: 0, earnedAllTime: limit / 2, earnedRun: limit / 2 });

		const fresh = capture();
		fresh.state.startDate = fresh.state.lastSave = fresh.state.lastInteractionTime = now - 60_000;
		fresh.state.runStartedAt = 0;
		const empty = audit({ now: now - 30_000, state: fresh.state });
		expect(empty.issues).toEqual([]);
		return { entry, previous: { receivedAt: now - 30_000, snapshot: empty.snapshot } };
	}
	const submit = ({ now, state }: Capture, previous: PreviousScore, accountCreatedAt: number) =>
		auditScore(state, { ...context(now, previous), accountCreatedAt }) as ScoreAudit;

	test('a months-old cloud save passes after the empty game of a new browser', () => {
		const { entry, previous } = cloudSave();
		expect(submit(entry, previous, entry.state.startDate).issues).toEqual([]);
	});

	test('it also passes after a stale copy of it, left on another computer, was submitted first', () => {
		const { entry } = cloudSave();
		const { snapshot } = audit(entry);
		const stale = { receivedAt: entry.now - 30_000, snapshot: { ...snapshot, protonises: snapshot.protonises - 1 } };
		expect(submit(entry, stale, entry.state.startDate).issues).toEqual([]);
	});

	test('the same save on a recent account is still refused', () => {
		const { entry, previous } = cloudSave();
		expect(submit(entry, previous, entry.now - 60_000).issues).toContain('production');
	});

	test('its next submission is held to what fits since the last one', () => {
		const { entry, previous } = cloudSave();
		const accepted = { receivedAt: entry.now, snapshot: submit(entry, previous, entry.state.startDate).snapshot };
		const next = { now: entry.now + 60_000, state: structuredClone(entry.state) };
		const atoms = atomsOf(next.state);
		atoms.earnedRun *= 1.9;
		atoms.earnedAllTime *= 1.9;
		expect(submit(next, accepted, entry.state.startDate).issues).toEqual(['growth']);
	});
});

describe('click rate', () => {
	/** The late state as a save `days` old, played for `playSeconds` and holding `clicks` clicks. */
	const clicked = (days: number, playSeconds: number, clicks: number) =>
		edited(state => {
			state.startDate = lateRun().now - days * DAY_MS;
			state.inGameTime = playSeconds * 1000;
			state.totalClicksAllTime = clicks;
		});

	test('an auto clicker at 950 clicks a second of play passes', () => {
		expect(clicked(1, 36_000, 950 * 36_000)).not.toContain('clickRate');
	});

	/** Offline auto-clicks raise the counter and no play time: 9 a second is the fastest auto-click sold, here over every second of the save. */
	test('a save almost never open keeps the auto-clicks credited while away', () => {
		expect(clicked(90, 90 * 60, 9 * 90 * 86_400)).not.toContain('clickRate');
	});

	test('hundreds of millions of clicks over 18 hours of play are refused', () => {
		expect(clicked(90, 65_000, 900_000_000)).toContain('clickRate');
	});
});

describe('forged saves', () => {
	/** The late state holding `factor` times the atoms the audit allows its run. */
	function past(factor: number, edit: (state: GameState) => void = () => {}) {
		const entry = structuredClone(lateRun());
		edit(entry.state);
		const limit = (inspectScore(entry.state, context(entry.now)) as ScoreInspection).maxEarnedRun!;
		/** A limit of zero still has to be passed. */
		const earned = Math.max(limit, 1) * factor;
		Object.assign(atomsOf(entry.state), { amount: earned, earnedAllTime: earned, earnedRun: earned });
		return audit(entry).issues;
	}

	test('atoms far past any clock or duration error are tagged forged, an error that size is not', () => {
		expect(past(1e11)).toEqual(expect.arrayContaining(['forged', 'production']));
		const durationError = past(1e7);
		expect(durationError).toContain('production');
		expect(durationError).not.toContain('forged');
	});

	test('a run credited with no time at all, its device clock ahead, is refused without being tagged', () => {
		const ahead = (state: GameState) => {
			state.startDate = state.lastSave = lateRun().now + 3_600_000;
			state.inGameTime = 0;
			state.runStartedAt = 0;
		};
		const issues = past(1e11, ahead);
		expect(issues).toContain('production');
		expect(issues).not.toContain('forged');
	});
});

describe('Starlight and Cosmos purchases', () => {
	const HOURS = 24;
	const TICK_MS = 60_000;
	const TAPS_PER_TICK = 300;
	const GUEST_STAR_TICKS = GUEST_STAR_INTERVAL_MS[0] / TICK_MS;
	const IONIZE_TICKS = (6 * 3_600_000) / TICK_MS;
	const sum = (price: (level: number) => number, count: number) => Array.from({ length: count }, (_, level) => price(level)).reduce((total, cost) => total + cost, 0);
	const cost = (id: string) => COSMOS_INSTRUMENTS.find(instrument => instrument.id === id)!.cost;
	const issuesOf = (entry: Capture, edit: (state: GameState) => void) => {
		const copy = structuredClone(entry);
		edit(copy.state);
		return audit(copy).issues;
	};

	/** The reactor held at its cap for the whole minute, with every upgrade a late reactor owns: the Ionize that pays the biggest flash. */
	function ionizeAtCap() {
		gameManager.radiationUpgrades = atMaxLevel(RADIATION_UPGRADES);
		gameManager.chromaticUpgrades = atMaxLevel(CHROMATIC_UPGRADES);
		radiationManager.unlock();
		radiationManager.peakCpm = radiationManager.maxCpm;
		radiationManager.ionizeHold = IONIZE_HOLD_SECONDS;
		expect(radiationManager.maxCpm).toBeGreaterThanOrEqual(radiationManager.ionizeCpm);
		expect(gameManager.ionize()).toBe(true);
	}

	/** Plays the Cosmos like a player: taps the Sun, catches every guest star, observes, widens the Aperture, builds instruments and studies what is cheap next to the goal. */
	function playCosmos(): Capture {
		let nowMs = 0;
		gameManager.resetAll();
		gameManager.clock = () => nowMs;
		try {
			gameManager.startDate = 0;
			ionizeAtCap();
			for (let tick = 1; tick <= (HOURS * 3_600_000) / TICK_MS; tick++) {
				nowMs += TICK_MS;
				for (let tap = 0; tap < TAPS_PER_TICK; tap++) cosmosManager.click('sun');
				if (tick % GUEST_STAR_TICKS === 0) cosmosManager.catchGuestStar();
				gameManager.tick(TICK_MS, true);

				while (cosmosManager.canObserve) cosmosManager.discover(cosmosManager.nextDiscovery?.id ?? '');
				cosmosManager.purchaseAperture();
				const instrument = cosmosManager.nextInstrument;
				if (instrument) cosmosManager.purchaseInstrument(instrument.id);
				const goal = cosmosManager.apertureMaxed ? (instrument?.cost ?? Infinity) : cosmosManager.nextApertureCost;
				const cheapest = cosmosManager.objects.reduce((best, object) => (studyCost(object, cosmosManager.level(object.id)) < studyCost(best, cosmosManager.level(best.id)) ? object : best));
				if (studyCost(cheapest, cosmosManager.level(cheapest.id)) * 20 <= goal) cosmosManager.study(cheapest.id);
				if (tick % IONIZE_TICKS === 0) ionizeAtCap();
			}
			return capture();
		} finally {
			gameManager.clock = () => Date.now();
			gameManager.resetAll();
		}
	}

	let honest: Capture;
	beforeAll(() => {
		honest = playCosmos();
	}, 60_000);

	test('a Cosmos played for a day through the real managers passes', () => {
		const { cosmos, currencies } = honest.state;
		expect(currencies[CurrenciesTypes.STARLIGHT].earnedAllTime).toBeGreaterThan(0);
		expect(cosmos.discovered.length).toBeGreaterThan(0);
		expect(cosmos.instruments.length).toBeGreaterThan(0);
		expect(cosmos.aperture).toBeGreaterThan(0);
		expect(audit(honest).issues).toEqual([]);
	});

	test('Starlight earned past what the Cosmos could radiate is rejected', () => {
		expect(issuesOf(honest, state => (state.currencies[CurrenciesTypes.STARLIGHT].earnedAllTime *= 1e6))).toContain('starlightEarned');
	});

	test('a discovery without the instrument of its era is rejected, so is an instrument dropped from an honest save', () => {
		const { discovered, instruments } = honest.state.cosmos;
		/** The kilonova belongs to the LIGO era, an instrument a day of play does not afford. */
		expect(instruments).not.toContain('ligo');
		expect(discovered).not.toContain('kilonova');
		expect(issuesOf(honest, state => (state.cosmos.discovered = [...state.cosmos.discovered, 'kilonova']))).toContain('discoveries');
		const used = COSMOS_INSTRUMENTS.findLast(instrument => !instrument.tool && instruments.includes(instrument.id) && discovered.some(id => COSMOS_OBJECTS_BY_ID[id].era === instrument.era));
		expect(used).toBeDefined();
		expect(issuesOf(honest, state => (state.cosmos.instruments = instruments.filter(id => id !== used!.id)))).toContain('discoveries');
	});

	test('study levels bought with Starlight earned only by a forged Ionize count are rejected', () => {
		const sun = COSMOS_OBJECTS_BY_ID.sun;
		const sixty = (state: GameState) => {
			state.totalIonizesAllTime = 1;
			state.cosmos.studies = { sun: 60 };
			earn(state, CurrenciesTypes.STARLIGHT, sum(level => studyCost(sun, level), 60));
		};
		const issues = edited(sixty);
		expect(issues).toContain('starlightEarned');
		expect(issues).not.toContain('starlight');

		const honestTwo = edited(state => {
			state.totalIonizesAllTime = 1;
			state.cosmos.studies = { sun: 2 };
			earn(state, CurrenciesTypes.STARLIGHT, studyCost(sun, 0) + studyCost(sun, 1));
		});
		expect(honestTwo).not.toContain('starlightEarned');
		expect(honestTwo).not.toContain('starlight');
	});

	test('an Ionize count past one per minute of the save is clamped, so Starlight earned beyond it is rejected', () => {
		expect(
			edited(state => {
				state.totalIonizesAllTime = 1e9;
				earn(state, CurrenciesTypes.STARLIGHT, 1e12);
			}),
		).toContain('starlightEarned');
	});

	test('the time since the save start widens the Starlight bound, a start in the future gets the date margin only', () => {
		/** The date margin is 24 h: a start one hour ahead leaves 23 h of income, a start a full margin ahead leaves none. */
		const withStart = (ahead: number) =>
			starlightLimit(state => {
				state.startDate = state.lastSave = lateRun().now + ahead;
				state.inGameTime = 0;
				state.totalIonizesAllTime = 1;
			});
		expect(withStart(3_600_000)).toBeGreaterThan(withStart(24 * 3_600_000));
	});

	test('an Ionize count past the maxed reactor cap does not widen the Starlight bound, however far back the save starts', () => {
		gameManager.radiationUpgrades = atMaxLevel(RADIATION_UPGRADES);
		gameManager.chromaticUpgrades = atMaxLevel(CHROMATIC_UPGRADES);
		const maxIonizes = Math.floor((radiationManager.maxCpm - IONIZE_CPM) / IONIZE_CPM_STEP) + 1;
		gameManager.resetAll();
		expect(maxIonizes).toBeGreaterThan(1);
		/** Before the first commit of the game, so the run bounds clamp it to that date: well over the minutes an Ionize count of 1e9 needs. */
		const backdated = (ionizes: number) =>
			starlightLimit(state => {
				state.startDate = Date.UTC(2020, 0, 1);
				state.totalIonizesAllTime = ionizes;
			});
		expect(backdated(1e9)).toBeLessThanOrEqual(backdated(maxIonizes));
		expect(backdated(maxIonizes)).toBeGreaterThan(backdated(1));
	});

	test('the last control rods lift the Ionize count the Starlight bound allows past the steel wall', () => {
		const steelWall = Math.floor((reactorCeiling(0) - IONIZE_CPM) / IONIZE_CPM_STEP) + 1;
		const topWall = Math.floor((reactorCeiling(TOP_RODS) - IONIZE_CPM) / IONIZE_CPM_STEP) + 1;
		expect(topWall).toBeGreaterThan(steelWall * 2);
		const backdated = (rods: number, ionizes: number) =>
			starlightLimit(state => {
				state.startDate = Date.UTC(2020, 0, 1);
				state.totalIonizesAllTime = ionizes;
				state.radiation.rods = rods;
				/** The rods check wants Lead, their absorbers and the Light that paid them, the Spectroscope is what opens the Table. */
				state.cosmos.instruments = COSMOS_INSTRUMENTS.slice(0, COSMOS_INSTRUMENTS.findIndex(({ id }) => id === SPECTROSCOPE_ID) + 1).map(({ id }) => id);
				state.periodic.identified = [RODS_ELEMENT, ...ROD_MATERIALS.flatMap(({ elements }) => elements)].sort((a, b) => a - b);
				for (const currency of [CurrenciesTypes.BLUE_LIGHT, CurrenciesTypes.DECAY_EVENTS, CurrenciesTypes.GREEN_LIGHT, CurrenciesTypes.RED_LIGHT]) earn(state, currency, 1e300);
			});
		expect(backdated(0, steelWall * 2)).toBe(backdated(0, steelWall));
		expect(backdated(TOP_RODS, steelWall * 2)).toBeGreaterThan(backdated(0, steelWall * 2));
		expect(backdated(TOP_RODS, topWall * 2)).toBe(backdated(TOP_RODS, topWall));
	});

	test('a state from a tab opened before the rods, with no rods field, counts as steel and raises no rods, light or shields issue', () => {
		const issues = edited(state => delete state.radiation.rods);
		for (const id of ['light', 'rods', 'shields']) expect(issues).not.toContain(id);
	});

	test('an instrument is only bought after every earlier one, so owning the last alone is priced as the whole chain', () => {
		const last = COSMOS_INSTRUMENTS.at(-1)!;
		const alone = (starlight: number) =>
			edited(state => {
				state.cosmos.instruments = [last.id];
				earn(state, CurrenciesTypes.STARLIGHT, starlight);
			});
		expect(alone(last.cost)).toContain('starlight');
		expect(alone(instrumentsCost(last.id))).not.toContain('starlight');
	});

	test('instruments and Aperture levels are paid with Starlight, whole levels only', () => {
		expect(edited(state => (state.cosmos.instruments = ['refractor']))).toContain('starlight');
		expect(
			edited(state => {
				state.cosmos.instruments = ['refractor'];
				earn(state, CurrenciesTypes.STARLIGHT, cost('refractor'));
			}),
		).not.toContain('starlight');

		const widened = (starlight: number) =>
			edited(state => {
				state.cosmos.aperture = 5;
				earn(state, CurrenciesTypes.STARLIGHT, starlight);
			});
		const five = sum(apertureCost, 5);
		expect(widened(0)).toContain('starlight');
		expect(widened(five)).not.toContain('starlight');
		expect(widened(five * 0.99)).toContain('starlight');
		expect(edited(state => (state.cosmos.aperture = 1.5))).toContain('cosmos');
	});

	test('a discovery needs an owned instrument of its era and an Aperture that reaches its magnitude', () => {
		const observed = (id: string, aperture: number, instruments: string[] = []) =>
			edited(state => {
				state.cosmos.aperture = aperture;
				state.cosmos.discovered = [id];
				state.cosmos.instruments = instruments;
				earn(state, CurrenciesTypes.STARLIGHT, sum(apertureCost, aperture) + instruments.reduce((total, id) => total + cost(id), 0));
			});
		/** The naked eye sees down to -5 and gains half a magnitude per level, Jupiter at -2.4 needs six. */
		expect(observed('moon', 0)).not.toContain('discoveries');
		expect(observed('jupiter', 5)).toContain('discoveries');
		expect(observed('jupiter', 6)).not.toContain('discoveries');
		/** The refractor starts at -1.5 and takes over from level 11, Ganymede at 4.6 needs 13 and the refractor itself. */
		expect(observed('ganymede', 13)).toContain('discoveries');
		expect(observed('ganymede', 12, ['refractor'])).toContain('discoveries');
		expect(observed('ganymede', 13, ['refractor'])).not.toContain('discoveries');
		/** Ceres is within the refractor's sight at 17 but belongs to the reflector's era. */
		expect(observed('ceres', 17, ['refractor'])).toContain('discoveries');
		expect(observed('removed_object', 0)).not.toContain('discoveries');
	});

	test('elements identified without the Spectroscope are rejected', () => {
		expect(edited(state => (state.periodic.identified = [1]))).toContain('periodic');
		expect(
			edited(state => {
				state.cosmos.instruments = [SPECTROSCOPE_ID];
				state.periodic.identified = [1];
			}),
		).not.toContain('periodic');
	});
});

describe('galaxy', () => {
	const START = Date.UTC(2025, 0, 1);
	const HOUR = 3_600_000;
	const LIGHTS = { blue: CurrenciesTypes.BLUE_LIGHT, green: CurrenciesTypes.GREEN_LIGHT, red: CurrenciesTypes.RED_LIGHT } as const satisfies Record<LightColor, CurrencyName>;
	const TAU_CETI = generateSystem(STARS_BY_ID.tau_ceti);
	const INDI = generateSystem(STARS_BY_ID.epsilon_indi);

	/**
	 * A shipyard played through the real managers on explicit clock times: parts and rods, Tau Ceti and Epsilon Indi colonies, a shield, then
	 * Epsilon Eridani. A `rewind` sets the clock back that long once Tau Ceti's station is bought.
	 */
	function playGalaxy(rewind = 0): Capture {
		let now = Date.UTC(2026, 5, 1);
		gameManager.resetAll();
		gameManager.startDate = START;
		try {
			const grant = (currency: CurrencyName, amount: number) => currenciesManager.add(currency, amount);
			/** The Cosmos, whose Starlight pays most of the ship, opens with the first Ionize. */
			gameManager.totalIonizesAllTime = 1;
			const elements = [...new Set([...PAID_PART_IDS.flatMap(id => PAID_PARTS[id].elements), ...ROD_MATERIALS.flatMap(({ elements }) => elements)])].sort((a, b) => a - b);
			periodicManager.identified = elements;
			cosmosManager.instruments = COSMOS_INSTRUMENTS.slice(0, COSMOS_INSTRUMENTS.findIndex(({ id }) => id === SPECTROSCOPE_ID) + 1)
				.filter(({ cost }) => cost > 0)
				.map(({ id }) => id);
			grant(CurrenciesTypes.STARLIGHT, instrumentsCost(SPECTROSCOPE_ID));
			for (const element of elements.map(z => ELEMENTS[z - 1])) {
				grant(CurrenciesTypes.DECAY_EVENTS, decayCost(element));
				for (const [color, currency] of Object.entries(LIGHTS) as [LightColor, CurrencyName][]) grant(currency, lightCost(element)[color] * TUNING.factorIn);
			}
			payEveryPart();
			expect(PAID_PART_IDS.every(id => galaxyManager.progress[id] === 1)).toBe(true);
			for (const id of STAR_CHART_TARGETS) expect(galaxyManager.chart(id)).toBe(true);
			for (const { price } of ROD_TIERS) {
				grant(price.currency, price.amount);
				expect(periodicManager.fitRods()).toBe(true);
			}
			expect(radiationManager.rods).toBe(TOP_RODS);

			const go = (star: string) => {
				expect(galaxyManager.launch(star, now)).toBe(true);
				now = galaxyManager.flight!.arrivesAt;
				galaxyManager.tick(now);
				expect(galaxyManager.location).toBe(star);
			};
			const fly = (star: string) => {
				go(star);
				expect(galaxyManager.foundColony(now)).toBe(true);
			};
			const pay = (piece: number) => {
				grant(CurrenciesTypes.STARLIGHT, COLONY_PIECES[piece].price.amount);
				expect(galaxyManager.buildPiece(now)).toBe(true);
				now += COLONY_PIECE_MS;
				galaxyManager.tick(now);
			};
			const sweep = () => {
				/** Two turns of every beam locate every body it hears. */
				now += 2 * SWEEP_MS;
				galaxyManager.tick(now);
				for (let next = galaxyManager.signals(now).located[0]; next !== undefined; next = galaxyManager.signals(now).located[0]) {
					expect(galaxyManager.sendShip(next, now)).toBe(true);
					now = galaxyManager.trip!.arrivesAt;
					galaxyManager.tick(now);
					expect(galaxyManager.survey(next)).toBe(true);
				}
			};
			/** The planets first, then the faint bodies once the deep scan can be launched (a colony with its station only has none). */
			const surveyAll = () => {
				sweep();
				if (galaxyManager.startDeepScan(now)) sweep();
			};

			fly('tau_ceti');
			expect(galaxyManager.findSun('tau_ceti')).toBe(true);
			COLONY_PIECES.forEach((_, piece) => {
				pay(piece);
				if (piece > 0 || rewind === 0) return;
				/** The tick moves the station to the new time, `colony.at` stays, and the next piece waits for the station again. */
				now -= rewind;
				galaxyManager.tick(now);
				now += COLONY_PIECE_MS;
				galaxyManager.tick(now);
			});
			surveyAll();
			const studied = TAU_CETI.bodies[3];
			grant(CurrenciesTypes.STARLIGHT, bodyStudyCost(studied, 0));
			expect(galaxyManager.study(studied.id, now)).toBe(true);
			now += STUDY_MS;
			galaxyManager.tick(now);

			fly('epsilon_indi');
			pay(0);
			surveyAll();

			floodReactor();
			for (let second = 0; second < SHIELD_HOLD_MS / 1000; second++) {
				now += 1000;
				galaxyManager.tick(now, 1000);
			}
			expect(galaxyManager.buyShield('flare_1')).toBe(true);

			go('tau_ceti');
			fly('epsilon_eridani');
			pay(0);

			const state = JSON.parse(JSON.stringify(gameManager.auditedState())) as GameState;
			state.startDate = START;
			state.lastSave = state.lastInteractionTime = now;
			return { now: now + 60_000, state };
		} finally {
			gameManager.resetAll();
		}
	}

	let fixture: Capture;
	beforeAll(() => {
		fixture = playGalaxy();
	});

	const issuesOf = (edit: (state: GameState) => void) => {
		const copy = structuredClone(fixture);
		edit(copy.state);
		return audit(copy).issues;
	};
	const inspected = (edit: (state: GameState) => void) => {
		const copy = structuredClone(fixture);
		edit(copy.state);
		return inspectScore(copy.state, context(copy.now)) as ScoreInspection;
	};
	/** The latest time the audit takes a client timestamp for: the server clock plus the date margin outruns the save clock plus its margin. */
	const latest = () => fixture.now + DATE_TOLERANCE_MS;
	/** Moves a colony and its pieces together, so only the founding time changes. */
	const shift = (colony: GalaxyColony, to: number) => {
		const delta = to - colony.at;
		colony.at = to;
		for (const piece of colony.pieces) piece.at += delta;
	};
	const studySlots = (state: GameState) => Math.floor((latest() - state.galaxy.colonies[0].at) / STUDY_MS) + 1;
	const currency = (state: GameState, name: CurrencyName) => state.currencies[name];
	/**
	 * Leaves the first colony with its station only, which has no second-sweep body surveyed, and takes the settlement Colonists and those
	 * of the second-sweep bodies back out of what was earned and held.
	 */
	const unsettle = (state: GameState, stationReady: number) => {
		const [colony] = state.galaxy.colonies;
		colony.pieces = [{ at: stationReady - COLONY_PIECE_MS, ms: COLONY_PIECE_MS }];
		colony.settled = false;
		delete colony.deepScanAt;
		const deep = state.galaxy.surveyed.tau_ceti.filter(index => passOf(TAU_CETI.bodies[index]) === 2);
		state.galaxy.surveyed.tau_ceti = state.galaxy.surveyed.tau_ceti.filter(index => !deep.includes(index));
		const lost = COLONY_COLONISTS + deep.reduce((sum, index) => sum + TAU_CETI.bodies[index].colonists, 0);
		const colonists = currency(state, CurrenciesTypes.COLONISTS);
		colonists.amount -= lost;
		colonists.earnedAllTime -= lost;
		colonists.earnedRun -= lost;
	};

	describe('honest play', () => {
		test('a shipyard with three colonies, a shield, surveyed bodies and a study passes, and the audit leaves the shipyard empty', () => {
			const { colonies, shields, studies, surveyed, tested } = fixture.state.galaxy;
			expect(colonies.map(({ settled, star }) => [star, settled])).toEqual([
				['tau_ceti', true],
				['epsilon_indi', false],
				['epsilon_eridani', false],
			]);
			expect(colonies.map(({ pieces }) => pieces.length)).toEqual([COLONY_PIECES.length, 1, 1]);
			expect(shields).toEqual(['flare_1']);
			expect(tested).toEqual(['flare_1']);
			expect(surveyed.tau_ceti).toHaveLength(TAU_CETI.bodies.length);
			/** Epsilon Indi has its station only, so the bodies of the mast's sweep wait for it. */
			expect(surveyed.epsilon_indi).toHaveLength(INDI.bodies.filter(body => body.index === INDI.colony || passOf(body) === 1).length);
			expect(Object.values(surveyed).flat().length).toBeGreaterThan(4);
			expect(studies).toEqual({ [TAU_CETI.bodies[3].id]: 1 });
			expect(audit(fixture).issues).toEqual([]);
			expect(galaxyManager.getState()).toEqual(statsConfig.galaxy.defaultValue);
		});

		/** The audit refuses what a load would drop, so the two agree on an honest shipyard. */
		test('the shipyard the audit passes loads back unchanged', () => {
			expect(audit(fixture).issues).toEqual([]);
			galaxyManager.loadState(structuredClone(fixture.state.galaxy));
			expect(galaxyManager.getState()).toEqual(fixture.state.galaxy);
		});

		test('a state from a page opened before the colony sky has no sunFound and counts as none', () => {
			expect(fixture.state.galaxy.sunFound).toEqual(['tau_ceti']);
			expect(issuesOf(state => Reflect.deleteProperty(state.galaxy, 'sunFound'))).toEqual([]);
		});

		test('a clock set back an hour after the station was bought refuses no honest save', () => {
			const rewound = playGalaxy(HOUR);
			const [tau] = rewound.state.galaxy.colonies;
			/** The founding moves back with the station, so the two keep their order. */
			expect(tau.pieces[0].at).toBeGreaterThanOrEqual(tau.at);
			expect(audit(rewound).issues).toEqual([]);
		});

		test('the Starlight of surveyed worlds and their studies widens the Starlight bound, so honest body income is never refused', () => {
			const bare = (state: GameState) => {
				state.totalIonizesAllTime = 1;
				state.galaxy = structuredClone(statsConfig.galaxy.defaultValue);
				earn(state, CurrenciesTypes.COLONISTS, 0);
			};
			const worlds = (withStudies: boolean) => (state: GameState) => {
				state.totalIonizesAllTime = 1;
				if (!withStudies) state.galaxy.studies = {};
			};
			const none = starlightLimit(bare, fixture);
			const bodies = starlightLimit(worlds(false), fixture);
			const studied = starlightLimit(worlds(true), fixture);
			expect(bodies).toBeGreaterThan(none);
			expect(studied).toBeGreaterThan(bodies);

			/** An amount between the two limits is only honest with the worlds, the audit reads them from the state. */
			const earned = (none + bodies) / 2;
			const issuesWith = (edit: (state: GameState) => void) => {
				const entry = structuredClone(fixture);
				edit(entry.state);
				earn(entry.state, CurrenciesTypes.STARLIGHT, earned);
				return audit(entry).issues;
			};
			expect(issuesWith(bare)).toContain('starlightEarned');
			expect(issuesWith(worlds(false))).not.toContain('starlightEarned');
		});
	});

	describe('forgeries', () => {
		const forgeries: [name: string, id: string, edit: (state: GameState) => void][] = [
			['a colony list that is an object', 'galaxy', state => (state.galaxy.colonies = {} as never)],
			['a fractional study level', 'galaxy', state => (state.galaxy.studies['tau_ceti:1'] = 1.5)],
			['an unknown shield id', 'galaxy', state => (state.galaxy.shields = [...state.galaxy.shields, 'ghost' as never])],
			['a colony at "constructor"', 'galaxy', state => (state.galaxy.colonies[0].star = 'constructor')],
			['two colonies at one star', 'galaxy', state => (state.galaxy.colonies[1].star = state.galaxy.colonies[0].star)],
			['a Sun found from a star without a colony', 'galaxy', state => state.galaxy.sunFound.push('sirius')],
			['a Sun found twice from one star', 'galaxy', state => state.galaxy.sunFound.push('tau_ceti')],
			['a found Sun that is a string', 'galaxy', state => (state.galaxy.sunFound = 'tau_ceti' as never)],
			['a galaxy that is left out', 'malformed:galaxy', state => Reflect.deleteProperty(state, 'galaxy')],
			['a galaxy that is a string', 'malformed:galaxy', state => Object.assign(state, { galaxy: 'x' })],

			['a truss paid without Titanium', 'ship', state => (state.periodic.identified = state.periodic.identified.filter(z => z !== zs('Ti')[0]))],
			['a part paid past its price', 'ship', state => (state.galaxy.parts.truss = PAID_PARTS.truss.price.amount + 1)],
			['charts with the telescope half paid', 'ship', state => (state.galaxy.parts.telescope = PAID_PARTS.telescope.price.amount / 2)],

			['Starlight earned below the parts, pieces and studies', 'starlight', state => (currency(state, CurrenciesTypes.STARLIGHT).earnedAllTime *= 0.99)],
			['Decay events earned below the pulse units', 'decay', state => (currency(state, CurrenciesTypes.DECAY_EVENTS).earnedAllTime -= PAID_PARTS.pulse.price.amount / 2)],
			['Blue Light earned below the antenna', 'light', state => (currency(state, CurrenciesTypes.BLUE_LIGHT).earnedAllTime -= PAID_PARTS.antenna.price.amount / 2)],

			['a colony with one part unpaid', 'systems', state => delete state.galaxy.parts.rtg],
			['a colony without every chart', 'systems', state => (state.galaxy.charts = state.galaxy.charts.slice(1))],
			['an active star without its shield', 'systems', state => (state.galaxy.shields = state.galaxy.tested = [])],
			['a colony at a hot star', 'systems', state => (state.galaxy.colonies[2].star = 'sirius')],
			['a piece started before the one under it is ready', 'systems', state => {
				const [first, second] = state.galaxy.colonies[0].pieces;
				second.at = first.at + first.ms - CLOCK_TOLERANCE_MS - 1;
			}],
			['a piece built faster than the floor', 'systems', state => (state.galaxy.colonies[0].pieces[0].ms = PIECE_MS_FLOOR - 1)],
			['a colony settled with three pieces', 'systems', state => {
				const colony = state.galaxy.colonies[0];
				colony.pieces = colony.pieces.slice(0, 3);
			}],

			['an index past the system', 'bodies', state => state.galaxy.surveyed.tau_ceti.push(99)],
			['a planet surveyed before the station beam could locate it', 'bodies', state => {
				const [station] = state.galaxy.colonies[0].pieces;
				station.at = latest() - SWEEP_MS + 1000 - station.ms;
			}],
			['a comet surveyed while the mast is still building', 'bodies', state => {
				const mast = state.galaxy.colonies[0].pieces[COLONY_PIECES.length - 1];
				mast.at = latest() - mast.ms + 1;
			}],
			['a comet surveyed at a colony without its mast', 'bodies', state => (state.galaxy.colonies[0].pieces = state.galaxy.colonies[0].pieces.slice(0, 3))],
			['a comet surveyed without a deep scan launched', 'bodies', state => delete state.galaxy.colonies[0].deepScanAt],
			['a deep scan launched in the future', 'bodies', state => (state.galaxy.colonies[0].deepScanAt = latest() + 1)],
			['a deep scan time that is a string', 'galaxy', state => (state.galaxy.colonies[0].deepScanAt = '5' as never)],
			['a deep scan launched at a colony without its mast', 'bodies', state => (state.galaxy.colonies[1].deepScanAt = latest())],
			['a deep scan launched with a planet never surveyed', 'bodies', state => (state.galaxy.surveyed.tau_ceti = state.galaxy.surveyed.tau_ceti.filter(index => index !== 1))],
			['a list at a star without a colony', 'bodies', state => (state.galaxy.surveyed.sirius = [2])],
			['a colony world missing from its list', 'bodies', state => (state.galaxy.surveyed.tau_ceti = [0, 1, 3, 4])],
			['a survey with the station unpaid', 'bodies', state => (state.galaxy.colonies[1].pieces = [])],
			['a study on a world never surveyed', 'bodies', state => (state.galaxy.studies['tau_ceti:99'] = 1)],
			['study levels past the time since the first colony', 'bodies', state => (state.galaxy.studies[TAU_CETI.bodies[3].id] = studySlots(state) + 1)],

			['Colonists earned past the worlds', 'colonists', state => (currency(state, CurrenciesTypes.COLONISTS).earnedAllTime += 1000)],
			['Colonists held that the shield already took', 'colonists', state => {
				const colonists = currency(state, CurrenciesTypes.COLONISTS);
				colonists.amount = colonists.earnedAllTime;
			}],

			['a shield without its reactor test', 'shields', state => (state.galaxy.tested = [])],
			['a shield tested without its element', 'shields', state => (state.periodic.identified = state.periodic.identified.filter(z => z !== SHIELDS.flare_1.element))],
			['a shield tested with the rods one tier short of its CPM', 'shields', state => (state.radiation.rods = TOP_RODS - 1)],

			['rods past the last tier', 'rods', state => (state.radiation.rods = TOP_RODS + 1)],
			['rods that are a fraction of a tier', 'rods', state => (state.radiation.rods = 2.5)],
			['rods without Lead', 'rods', state => (state.periodic.identified = state.periodic.identified.filter(z => z !== RODS_ELEMENT))],
			['rods without the absorber of their tier', 'rods', state => (state.periodic.identified = state.periodic.identified.filter(z => !ROD_MATERIALS[TOP_RODS].elements.includes(z)))],
		];

		test.each(forgeries)('%s is refused as %s', (_, id, edit) => {
			expect(issuesOf(edit)).toContain(id);
		});

		test('the rods are paid in Light that was earned, so Light earned short of them is refused only with them fitted', () => {
			const red = rodsSpending(TOP_RODS)[CurrenciesTypes.RED_LIGHT]!;
			const short = (rods: number) => (state: GameState) => {
				currency(state, CurrenciesTypes.RED_LIGHT).earnedAllTime -= red;
				state.radiation.rods = rods;
			};
			expect(issuesOf(short(TOP_RODS))).toContain('light');
			expect(issuesOf(short(0))).not.toContain('light');
		});	});

	/** Each rule refuses one step past its limit and passes at it. */
	describe('limits', () => {
		test('the first colony may predate the flight by the date margin and no more', () => {
			const first = (offset: number) => (state: GameState) => shift(state.galaxy.colonies[0], state.startDate + fast('sol', 'tau_ceti') - DATE_TOLERANCE_MS + offset);
			expect(issuesOf(first(0))).toEqual([]);
			expect(issuesOf(first(-1))).toContain('systems');
		});

		test('the first flight may be as short as every speed-up makes it, and no shorter', () => {
			expect(fast('sol', 'tau_ceti')).toBe(Math.round(FIRST_FLIGHT_MS * MIN_FLIGHT_FACTOR));
			const flown = (ms: number) => (state: GameState) => shift(state.galaxy.colonies[0], state.startDate + ms - DATE_TOLERANCE_MS);
			expect(issuesOf(flown(Math.round(FIRST_FLIGHT_MS * 0.3626)))).toEqual([]);
			expect(issuesOf(flown(Math.round(FIRST_FLIGHT_MS * 0.3)))).toContain('systems');
		});

		test('a piece may take the time of both Prefab Modules levels, down to the audit floor', () => {
			const piece = (ms: number) => (state: GameState) => (state.galaxy.colonies[0].pieces[0].ms = ms);
			expect(issuesOf(piece(COLONY_PIECE_MS * 0.25))).toEqual([]);
			expect(issuesOf(piece(PIECE_MS_FLOOR))).toEqual([]);
			expect(issuesOf(piece(PIECE_MS_FLOOR - 1))).toContain('systems');
		});

		/** The floors hold the product of every speed-up level, a stronger level or a new one has to lower them first. */
		test('the floors sit under the strongest speed-ups the game sells', () => {
			const product = (stat: EffectStat) =>
				Object.values(UPGRADES)
					.flatMap(({ effects }) => effects)
					.filter(effect => effect.stat === stat)
					.reduce((total, { amount }) => total * (amount as number), 1);
			expect(product('flight_time')).toBeGreaterThanOrEqual(MIN_FLIGHT_FACTOR);
			expect(COLONY_PIECE_MS * product('colony_build_time')).toBeGreaterThanOrEqual(PIECE_MS_FLOOR);
		});

		test('a colony may be founded up to the date margin past the server clock and no later', () => {
			const last = (offset: number) => (state: GameState) => shift(state.galaxy.colonies[2], latest() + offset);
			expect(issuesOf(last(0))).toEqual([]);
			expect(issuesOf(last(1))).toContain('systems');
		});

		test('a colony follows the previous one by the fastest way out of it, a hop home first included', () => {
			const [, indi] = fixture.state.galaxy.colonies;
			const direct = fast('epsilon_indi', 'epsilon_eridani');
			const viaTau = HOP_MS + fast('tau_ceti', 'epsilon_eridani');
			/** The test only tells the two ways apart when the hop home is the faster one. */
			expect(viaTau).toBeLessThan(direct);
			const third = (offset: number) => (state: GameState) => shift(state.galaxy.colonies[2], indi.at + viaTau - DATE_TOLERANCE_MS + offset);
			expect(issuesOf(third(0))).toEqual([]);
			expect(issuesOf(third(-1))).toContain('systems');

			const second = (offset: number) => (state: GameState) =>
				shift(state.galaxy.colonies[1], state.galaxy.colonies[0].at + fast('tau_ceti', 'epsilon_indi') -DATE_TOLERANCE_MS + offset);
			expect(issuesOf(second(0))).toEqual([]);
			expect(issuesOf(second(-1))).toContain('systems');
		});

		test('every survey past the colony world takes a whole trip after the first body is located', () => {
			const { length } = fixture.state.galaxy.surveyed.tau_ceti.filter(index => passOf(TAU_CETI.bodies[index]) === 1);
			const stationReady = (ready: number) => (state: GameState) => unsettle(state, ready);
			/** Located bodies are one to two turns after the station: this start leaves every trip its time, the next one locates all of them in time but not the trips. */
			expect(issuesOf(stationReady(latest() - (length - 1) * MOON_TRIP_MS - 2 * SWEEP_MS))).toEqual([]);
			expect(issuesOf(stationReady(latest() - 2 * SWEEP_MS))).toContain('bodies');
		});

		test('the deep scan is launched no earlier than the mast is ready and the last planet is located, less the date margin', () => {
			const [{ pieces }] = fixture.state.galaxy.colonies;
			const earliest = deepScanReadyAt(TAU_CETI, pieces)! - DATE_TOLERANCE_MS;
			const launched = (offset: number) => (state: GameState) => (state.galaxy.colonies[0].deepScanAt = earliest + offset);
			expect(issuesOf(launched(0))).toEqual([]);
			expect(issuesOf(launched(-1))).toContain('bodies');
		});

		/** The Starlight budget stops a study level long before this bound does, so only the `bodies` verdict is read. */
		test('study levels fit one study per STUDY_MS from the first colony, the one running counted', () => {
			const levels = (offset: number) => (state: GameState) => (state.galaxy.studies = { [TAU_CETI.bodies[3].id]: studySlots(state) + offset });
			expect(issuesOf(levels(0))).not.toContain('bodies');
			expect(issuesOf(levels(1))).toContain('bodies');
		});
	});

	describe('a forged shipyard stops the audit before it loads', () => {
		test('a study level of 9e15 is priced up to the Starlight earned only', () => {
			const inspection = inspected(state => (state.galaxy.studies[TAU_CETI.bodies[3].id] = 9e15));
			expect(inspection.issues).toContain('starlight');
			expect(inspection.maxEarnedRun).toBeNull();
		});

		test('every body surveyed at a colony with no piece paid is refused', () => {
			const inspection = inspected(state => {
				state.galaxy.colonies[0].pieces = [];
				state.galaxy.colonies[0].settled = false;
			});
			expect(inspection.issues).toContain('bodies');
			expect(inspection.maxEarnedRun).toBeNull();
		});

		test('a study under another spelling of a body id is no body, so it is never priced', () => {
			const inspection = inspected(state => (state.galaxy.studies = { 'tau_ceti:03': 1e6, 'tau_ceti:': 1e6, 'tau_ceti:3.0': 1e6 }));
			expect(inspection.issues).toContain('bodies');
			expect(inspection.issues).not.toContain('starlight');
		});
	});

	test('a colony founded past the first three is charged the listed pieces once more than the one before it', () => {
		const built = (star: string) => ({ at: 0, pieces: COLONY_PIECES.map(() => ({ at: 0, ms: 1 })), settled: true, star });
		const stars = ['tau_ceti', 'epsilon_indi', 'epsilon_eridani', 'omicron2_eridani', '82_g_eridani'];
		const galaxy: AuditedGalaxy = { charts: [], colonies: stars.map(built), drives: [], parts: {}, shields: [], studies: {}, surveyed: {}, tested: [] };
		const full = COLONY_PIECES.reduce((sum, { price }) => sum + price.amount, 0);
		expect(galaxySpending(galaxy, Infinity)[CurrenciesTypes.STARLIGHT]).toBe(8 * full);
	});

	describe('drives and measured stars', () => {
		const colonists = (state: GameState) => state.currencies[CurrenciesTypes.COLONISTS];
		/** Only the colony worlds surveyed: no gas giant, so no helium 3. */
		const worldsOnly = (state: GameState) => {
			state.galaxy.surveyed = Object.fromEntries(Object.keys(state.galaxy.surveyed).map(star => [star, [generateSystem(STARS_BY_ID[star]).colony]]));
			state.galaxy.studies = {};
		};

		test('Daedalus counts its price in the Colonists spent, past what the worlds paid', () => {
			expect(colonists(fixture.state).earnedAllTime - SHIELDS.flare_1.colonists).toBeLessThan(DRIVES.daedalus.price);
			expect(
				issuesOf(state => {
					state.galaxy.drives = ['daedalus'];
					colonists(state).amount = 0;
				}),
			).toContain('colonists');
		});

		test('Daedalus needs a gas giant surveyed', () => {
			expect(issuesOf(worldsOnly)).not.toContain('ship');
			expect(
				issuesOf(state => {
					worldsOnly(state);
					state.galaxy.drives = ['daedalus'];
				}),
			).toContain('ship');
		});

		test('a save from before drives counts none, an unknown or built-in drive is a broken shape', () => {
			expect(issuesOf(state => delete (state.galaxy as Partial<GameState['galaxy']>).drives)).toEqual([]);
			expect(issuesOf(state => (state.galaxy.drives = ['orion']))).toContain('galaxy');
			expect(issuesOf(state => (state.galaxy.drives = ['warp' as 'daedalus']))).toContain('galaxy');
		});

		test('a star measured from the map waits for the ship charts and is paid in Starlight', () => {
			const measured = (state: GameState) => state.galaxy.charts.push('wolf_359');
			expect(inspected(measured).issues).not.toContain('ship');
			expect(
				issuesOf(state => {
					measured(state);
					state.galaxy.charts = state.galaxy.charts.filter(id => id !== 'alpha_centauri');
				}),
			).toContain('ship');
			expect(issuesOf(state => (state.galaxy.charts = [...state.galaxy.charts, 'sol']))).toContain('galaxy');
		});
	});

	describe('colonies since the previous submission', () => {
		const previous = (colonies: number | undefined, ago: number): PreviousScore => {
			const snapshot = { ...audit(fixture).snapshot, colonies };
			return { receivedAt: fixture.now - ago, snapshot };
		};

		test('the snapshot counts the colonies founded', () => {
			expect(audit(fixture).snapshot.colonies).toBe(3);
		});

		test('three foundings in an hour are faster than any flight, two days leave the time for them', () => {
			expect(audit(fixture, previous(0, HOUR)).issues).toContain('coloniesGrowth');
			expect(audit(fixture, previous(0, 2 * 24 * HOUR)).issues).toEqual([]);
		});

		test('the limit is one founding on top of the flights that fit between the submissions, on server time', () => {
			/** The clock margin plus this time fits exactly one shortest flight, so the limit is 2 and one millisecond less makes it 1. */
			const fits = minNewFlightMs(readGalaxy(fixture.state.galaxy)!) - CLOCK_TOLERANCE_MS;
			expect(audit(fixture, previous(1, fits)).issues).toEqual([]);
			expect(audit(fixture, previous(0, fits)).issues).toContain('coloniesGrowth');
			expect(audit(fixture, previous(1, fits - 1)).issues).toContain('coloniesGrowth');
		});

		test('a snapshot from before the galaxy runs no growth check', () => {
			expect(audit(fixture, previous(undefined, HOUR)).issues).toEqual([]);
		});

		test('a previous submission with more colonies is another lineage, so no growth is measured', () => {
			expect(audit(fixture, previous(5, HOUR)).issues).toEqual([]);
		});
	});

	describe('colony skills', () => {
		const owning = (id: string, decayEarned: number) => (state: GameState) => {
			state.skillUpgrades = [...state.skillUpgrades, id];
			currency(state, CurrenciesTypes.DECAY_EVENTS).earnedAllTime += decayEarned;
		};
		const price = (id: string) => SKILL_UPGRADES[id].cost.amount;

		test('a skill whose Systems are settled and whose Decay events were earned passes', () => {
			expect(fixture.state.galaxy.colonies.filter(({ settled }) => settled)).toHaveLength(1);
			expect(issuesOf(owning('colonyAutoProtonize', price('colonyAutoProtonize')))).toEqual([]);
		});

		test('Decay events earned short of the price are refused as decay, the Systems are not at fault', () => {
			const issues = issuesOf(owning('colonyAutoProtonize', price('colonyAutoProtonize') / 2));
			expect(issues).toContain('decay');
			expect(issues).not.toContain('systems');
		});

		test('a skill past the settled Systems is refused as systems even with the Decay events earned', () => {
			const issues = issuesOf(owning('colonyAutoElectronize', price('colonyAutoElectronize')));
			expect(issues).toContain('systems');
			expect(issues).not.toContain('decay');
		});

		test('a colony list that is not a list counts no Systems', () => {
			expect(issuesOf(state => {
				owning('colonyAutoProtonize', price('colonyAutoProtonize'))(state);
				state.galaxy.colonies = {} as never;
			})).toContain('systems');
		});
	});

	describe('achievement claims', () => {
		const surveyedCount = () => Object.values(fixture.state.galaxy.surveyed).flat().length;
		const claiming = (ids: string[], edit: (state: GameState) => void = () => {}) =>
			inspected(state => {
				state.achievements = [...state.achievements.filter(id => !ACHIEVEMENTS[id]?.audited), ...ids];
				edit(state);
			});

		test('the claims the shipyard earned pass, and the audit remembers all of them', () => {
			const honest = ['galaxy_systems_1', 'galaxy_bodies_5', 'galaxy_bodies_10', 'galaxy_bodies_15', 'galaxy_shield_flare_1', 'galaxy_sun_found'];
			expect(surveyedCount()).toBeGreaterThanOrEqual(15);
			const { earnedAchievements, issues } = claiming(honest);
			expect(issues).toEqual([]);
			expect(earnedAchievements).toEqual(expect.arrayContaining(honest));
		});

		test('a system or surveyed tier past the progress is refused', () => {
			expect(fixture.state.galaxy.colonies.filter(({ settled }) => settled)).toHaveLength(1);
			expect(surveyedCount()).toBeLessThan(30);
			expect(claiming(['galaxy_systems_2']).issues).toContain('achievementClaims');
			expect(claiming(['galaxy_bodies_30']).issues).toContain('achievementClaims');
		});

		test('a colony settled with one piece is refused before the claim it would back can be earned', () => {
			const { earnedAchievements, issues } = claiming(['galaxy_systems_2'], state => (state.galaxy.colonies[1].settled = true));
			expect(issues).toContain('systems');
			expect(earnedAchievements).not.toContain('galaxy_systems_2');
		});

		test('a Sun claim backed by a forged sunFound is refused and never remembered', () => {
			const { earnedAchievements, issues } = claiming(['galaxy_sun_found'], state => (state.galaxy.sunFound = ['sirius']));
			expect(issues).toContain('galaxy');
			expect(earnedAchievements).not.toContain('galaxy_sun_found');
		});
	});
});

describe('Overdrive', () => {
	const maxEarned = (entry: Capture) => (inspectScore(entry.state, context(entry.now)) as { maxEarnedRun: number }).maxEarnedRun;

	test('slots only raise what the run could earn once the skill is owned', () => {
		const entry = structuredClone(lateRun());
		entry.state.skillUpgrades = entry.state.skillUpgrades.filter(id => id !== 'higgsOverdrive');
		const plain = maxEarned(entry);
		expect(plain).toBeGreaterThan(0);

		entry.state.overdrive = Object.fromEntries(GENERATOR_TYPES.map(type => [type, { active: true, paidUntil: entry.now }]));
		expect(maxEarned(entry)).toBe(plain);

		entry.state.skillUpgrades = [...entry.state.skillUpgrades, 'higgsOverdrive'];
		const doubled = maxEarned(entry);
		expect(doubled).toBeGreaterThan(plain);
		entry.state.overdrive = {};
		expect(maxEarned(entry)).toBe(doubled);
	});
});

describe('Overdrive on the Worker', () => {
	/** The Worker pins one effect table before measuring, the all-active override must still reach it when no slot is active. */
	test('a pinned effect table still sees the bound grow with the skill and no active slot', () => {
		const entry = structuredClone(lateRun());
		const pinnedRate = (skills: string[]) => {
			gameManager.resetAll();
			gameManager.loadSaveData(structuredClone({ ...entry.state, activePowerUps: [], overdrive: {}, skillUpgrades: skills }));
			Object.defineProperty(gameManager, 'effects', { configurable: true, value: new EffectTable(gameManager.allEffectSources) });
			try {
				return measureRunBounds(gameManager, entry.now, 3600).rate;
			} finally {
				Reflect.deleteProperty(gameManager, 'effects');
				gameManager.resetAll();
			}
		};
		const without = entry.state.skillUpgrades.filter(id => id !== 'higgsOverdrive');
		const plain = pinnedRate(without);
		expect(pinnedRate([...without, 'higgsOverdrive'])).toBeGreaterThan(plain * 1.5);
	});
});

describe('kept generators', () => {
	const MATTER = 'electron_keep_generators';

	/** The late state as it reads right after a Protonize that kept every generator: a fresh run holding earlier runs' machines. */
	function retained(entry: Capture): Capture {
		const copy = structuredClone(entry);
		const { state } = copy;
		const atoms = atomsOf(state);
		state.keptGenerators = Object.fromEntries(GENERATOR_TYPES.flatMap(type => (state.generators[type]?.count ? [[type, state.generators[type].count]] : [])));
		atoms.earnedAllTime += keptSpending(state);
		atoms.amount = atoms.earnedRun = 0;
		state.totalXP = 0;
		state.upgrades = [...state.upgrades.filter(id => UPGRADES[id]?.cost.currency !== CurrenciesTypes.ATOMS), MATTER];
		return copy;
	}

	test('a normal save reads exactly as before: no kept cost and the whole generator bill as run spending', () => {
		const { state } = lateRun();
		expect(audit(lateRun()).snapshot.keptCost).toBe(0);
		const generators = GENERATOR_TYPES.reduce(
			(sum, type) => sum + (GENERATORS[type].cost.amount * (GENERATOR_COST_MULTIPLIER ** (state.generators[type]?.count ?? 0) - 1)) / (GENERATOR_COST_MULTIPLIER - 1),
			0,
		);
		const upgrades = state.upgrades.reduce((sum, id) => sum + (UPGRADES[id]?.cost.currency === CurrenciesTypes.ATOMS ? UPGRADES[id].cost.amount : 0), 0);
		expect(runSpending(state) / (generators + upgrades)).toBeCloseTo(1, 12);
	});

	test('everything kept passes with the kept record and fails the spending check without it', () => {
		const entry = retained(lateRun());
		expect(audit(entry).issues).toEqual([]);

		const unrecorded = structuredClone(entry);
		unrecorded.state.keptGenerators = {};
		expect(audit(unrecorded).issues).toContain('spending');
	});

	test('a bank too large for a float to show what was spent is not refused, spending it could show still is', () => {
		const huge = (entry: Capture) => {
			const copy = structuredClone(entry);
			Object.assign(atomsOf(copy.state), { amount: 3.7354e100, earnedAllTime: 3.7354e100, earnedRun: 3.7354e100 });
			return copy;
		};
		expect(runSpending(lateRun().state)).toBeGreaterThan(1e5);
		expect(audit(huge(lateRun())).issues).not.toContain('spending');
		expect(keptSpending(retained(lateRun()).state)).toBeGreaterThan(1e5);
		expect(audit(huge(retained(lateRun()))).issues).not.toContain('kept');

		const forged = huge(lateRun());
		forged.state.generators.blackHole = { count: 1500, level: 15, unlocked: true };
		expect(audit(forged).issues).toContain('spending');
		forged.state.keptGenerators = { blackHole: 1500 };
		forged.state.upgrades.push(MATTER);
		expect(audit(forged).issues).toContain('kept');
	});

	test('a run that keeps its generators passes end to end', () => {
		let nowMs = 0;
		gameManager.clock = () => nowMs;
		try {
			gameManager.startDate = 0;
			gameManager.upgrades = [MATTER];
			currenciesManager.add(CurrenciesTypes.ATOMS, 100);
			/** Twelve hours of buying whatever half the bank pays for, then waiting for the Protonize threshold. */
			for (let i = 0; i < 8640; i++) {
				nowMs += 5000;
				gameManager.tick(5000, true);
				for (const type of GENERATOR_TYPES) {
					while (gameManager.getGeneratorCost(type, 1) <= gameManager.atoms / 2) gameManager.purchaseGenerator(type);
				}
			}
			while (gameManager.atoms < PROTONS_ATOMS_REQUIRED && nowMs < 300 * 3_600_000) {
				nowMs += 10_000;
				gameManager.tick(10_000, true);
			}
			expect(gameManager.protonise()).toBe(true);
			expect(Object.keys(gameManager.keptGenerators).length).toBeGreaterThan(0);

			for (let i = 0; i < 12; i++) {
				nowMs += 5000;
				gameManager.tick(5000, true);
				for (const type of GENERATOR_TYPES) if (gameManager.getGeneratorCost(type, 1) <= gameManager.atoms) gameManager.purchaseGenerator(type);
			}
			const entry = capture();
			expect(entry.state.keptGenerators).toEqual(gameManager.keptGenerators);
			const result = audit(entry);
			expect(result.issues).toEqual([]);
			expect(result.snapshot.keptCost).toBeGreaterThan(0);
		} finally {
			gameManager.clock = () => Date.now();
		}
	});

	test('generators costing more than the earlier runs earned are rejected', () => {
		const entry = retained(lateRun());
		atomsOf(entry.state).earnedAllTime = 0;
		expect(audit(entry).issues).toContain('kept');
	});

	test('a kept record above the generators owned, or without a retention upgrade, is rejected', () => {
		const above = retained(lateRun());
		above.state.keptGenerators.molecule = (above.state.generators.molecule?.count ?? 0) + 1;
		expect(audit(above).issues).toContain('keptGenerators');

		const unowned = retained(lateRun());
		unowned.state.upgrades = unowned.state.upgrades.filter(id => id !== MATTER);
		expect(audit(unowned).issues).toContain('keptGenerators');
	});

	test('a million kept generators fail the kept check with an infinite cost, never NaN', () => {
		const entry = retained(lateRun());
		entry.state.generators.molecule = { count: 1_000_000, level: 10_000, unlocked: true };
		entry.state.keptGenerators.molecule = 1_000_000;
		const result = inspectScore(entry.state, context(entry.now));
		if (typeof result === 'string') throw new Error(result);
		const check = result.checks.find(({ id }) => id === 'kept');
		expect(check?.value).toBe(Infinity);
		expect(result.issues).toContain('kept');
	});

	test('a kept cost that grew since the previous submission of the same run is rejected', () => {
		const entry = retained(lateRun());
		const { snapshot } = audit(entry);
		expect(snapshot.keptCost).toBeGreaterThan(0);
		const receivedAt = entry.now - 60_000;
		expect(audit(entry, { receivedAt, snapshot }).issues).toEqual([]);
		expect(audit(entry, { receivedAt, snapshot: { ...snapshot, keptCost: snapshot.keptCost! / 2 } }).issues).toContain('kept');
		expect(audit(entry, { receivedAt, snapshot: { ...snapshot, keptCost: undefined } }).issues).toEqual([]);
	});
});

describe('payloads', () => {
	test('an older client is told to reload, junk is refused', () => {
		const { now, state } = lateRun();
		expect(auditScore({ ...state, version: state.version - 1 }, context(now))).toBe('outdated');
		expect(auditScore({ ...state, balanceVersion: 0 }, context(now))).toBe('outdated');
		expect(auditScore('atoms', context(now))).toBe('malformed');
		expect(auditScore(null, context(now))).toBe('malformed');
	});
});
