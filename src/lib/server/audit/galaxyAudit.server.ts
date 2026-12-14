import { bodyStudyCost, STUDY_MS } from '#data/cosmos.js';
import { CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
import { isRodTier, reactorCeiling } from '#data/rods.js';
import { STARS_BY_ID } from '#data/stars.js';
import {
	bestDrive,
	chartPrice,
	CHARTS_PART,
	COLONY_COLONISTS,
	COLONY_PIECES,
	colonyPiecePrice,
	crossingOf,
	deepScanReadyAt,
	DRIVES,
	firstPassSurveyed,
	flightMs,
	frontier,
	hasGasGiant,
	HOP_MS,
	isBuilt,
	isDriveId,
	isPiece,
	isShieldId,
	isTime,
	measurableFrom,
	MOON_TRIP_MS,
	nextCrossing,
	PAID_PARTS,
	type PaidPartId,
	SHIELDS,
	SHIPYARD_ELEMENTS,
	STAR_CHART_TARGETS,
	survivableKinds,
} from '#data/starship.js';
import { generateSystem } from '#data/systems.js';
import { CLOCK_TOLERANCE_MS, DATE_TOLERANCE_MS, isAmount, isCount, isObject, isUnique, priced } from '#lib/server/audit/guards.server.js';
import type { GalaxyColony, GalaxyState, GameState } from '#lib/types/game.js';

/** The part of the saved shipyard the audit reads: `body`, `location`, `flight`, `trip` and `introSeen` move no bound. */
export type AuditedGalaxy = Pick<GalaxyState, 'charts' | 'colonies' | 'drives' | 'parts' | 'shields' | 'studies' | 'surveyed' | 'tested'>;

/**
 * Share of the base flight time left by every Pulse Yield and Drive Tuning level together (0.9^5 * 0.85^3 = 0.3626), a literal on purpose.
 * Proton and Electron prices need no budget: nothing bounds those currencies, so a forged owner only reaches this floor. A stronger level means
 * lowering it first, or honest saves are refused. `STUDY_MS` and `MOON_TRIP_MS` are read live and never go up.
 */
export const MIN_FLIGHT_FACTOR = 0.36;

/** The piece time with both Prefab Modules levels (300 s * 0.25 = 75 s), a literal on purpose: it never follows `COLONY_PIECE_MS` up. */
export const PIECE_MS_FLOOR = 60_000;

/** Frozen at the parts and chart targets that existed when colonies shipped: a later one never applies to colonies already founded. Prices are read live. */
const COLONY_PARTS: readonly PaidPartId[] = [
	'antenna',
	'battery',
	'cabin',
	'clock',
	'computer',
	'life',
	'plate',
	'pulse',
	'radiators',
	'rods',
	'rtg',
	'shadow',
	'shield',
	'telescope',
	'thrusters',
	'truss',
];
const COLONY_CHARTS: readonly string[] = ['alpha_centauri', 'barnards_star', 'sirius', 'epsilon_eridani', 'epsilon_indi', 'tau_ceti'];

/**
 * Fastest flight that can found one of this save's colonies, with its best drive and every speed-up: each founding flies from Sol or another
 * of its colonies to a star that was never a home, so it never takes `HOP_MS`. Infinity without a colony.
 */
export function minNewFlightMs({ colonies, drives }: AuditedGalaxy) {
	const stars = colonies.map(({ star }) => star);
	return Math.min(...stars.flatMap(to => ['sol', ...stars].filter(from => from !== to).map(from => flightMs(from, to, [], MIN_FLIGHT_FACTOR, bestDrive(drives)))));
}

/** `Object.hasOwn` because `STARS_BY_ID['constructor']` is truthy and `generateSystem` throws on an unknown star. */
const isColony = (colony: unknown): colony is GalaxyColony =>
	isObject(colony) &&
	isTime(colony.at) &&
	(colony.deepScanAt === undefined || isTime(colony.deepScanAt)) &&
	Array.isArray(colony.pieces) &&
	colony.pieces.length <= COLONY_PIECES.length &&
	colony.pieces.every(isPiece) &&
	typeof colony.settled === 'boolean' &&
	typeof colony.star === 'string' &&
	Object.hasOwn(STARS_BY_ID, colony.star);
const isShieldList = (ids: unknown) => Array.isArray(ids) && isUnique(ids) && ids.every(isShieldId);

/** The saved shipyard when it has the shape an honest `getState` writes, null otherwise. `sunFound` and `drives` may be missing (older pages), which counts as none. */
export function readGalaxy(value: unknown): AuditedGalaxy | null {
	if (!isObject(value)) return null;
	const { charts, colonies, drives = [], parts, studies, sunFound, surveyed } = value;
	const ok =
		Array.isArray(charts) &&
		isUnique(charts) &&
		charts.every(id => id !== 'sol' && Object.hasOwn(STARS_BY_ID, id)) &&
		Array.isArray(drives) &&
		isUnique(drives) &&
		drives.every(id => isDriveId(id) && DRIVES[id].price !== null) &&
		isObject(parts) &&
		Object.entries(parts).every(([id, paid]) => Object.hasOwn(PAID_PARTS, id) && isAmount(paid)) &&
		Array.isArray(colonies) &&
		colonies.every(isColony) &&
		isUnique(colonies.map(({ star }) => star)) &&
		(sunFound === undefined || (Array.isArray(sunFound) && isUnique(sunFound) && sunFound.every(star => colonies.some(colony => colony.star === star)))) &&
		isObject(surveyed) &&
		Object.values(surveyed).every(list => Array.isArray(list) && list.every(index => Number.isInteger(index))) &&
		isObject(studies) &&
		Object.values(studies).every(level => isCount(level) && level >= 1) &&
		isShieldList(value.shields) &&
		isShieldList(value.tested);
	return ok ? { ...(value as AuditedGalaxy), drives: drives as AuditedGalaxy['drives'] } : null;
}

/** The generated body behind a study id (`star:index`), only the canonical id counts: `tau_ceti:03` is none. */
function bodyOf(id: string) {
	const split = id.lastIndexOf(':');
	const star = id.slice(0, split);
	const body = Object.hasOwn(STARS_BY_ID, star) ? generateSystem(STARS_BY_ID[star]).bodies[Number(id.slice(split + 1))] : undefined;
	return body?.id === id ? body : undefined;
}

/** What the shipyard cost per currency at the lowest price the game has charged. A tampered study level stops pricing past `starlightLimit`, so it can't spin the loop. */
export function galaxySpending({ charts, colonies, parts, studies }: AuditedGalaxy, starlightLimit: number): Partial<Record<CurrencyName, number>> {
	const spent: Partial<Record<CurrencyName, number>> = {};
	const add = (currency: CurrencyName, amount: number) => (spent[currency] = (spent[currency] ?? 0) + amount);
	for (const [id, paid] of Object.entries(parts)) add(PAID_PARTS[id as PaidPartId].price.currency, paid);
	colonies.forEach(({ pieces }, colony) => {
		for (let piece = 0; piece < pieces.length; piece++) {
			const { amount, currency } = colonyPiecePrice(colony, piece);
			add(currency, amount);
		}
	});
	/** Every colony counts as an observatory, settled or not: the cheapest a measured star could have cost. */
	const observatories = ['sol', ...colonies.map(({ star }) => star)];
	for (const id of charts) if (!STAR_CHART_TARGETS.includes(id)) add(CurrenciesTypes.STARLIGHT, chartPrice(id, observatories));
	for (const [id, level] of Object.entries(studies)) {
		const body = bodyOf(id);
		if (body) add(CurrenciesTypes.STARLIGHT, priced(next => bodyStudyCost(body, next), level, starlightLimit - (spent[CurrenciesTypes.STARLIGHT] ?? 0)));
	}
	return spent;
}

/**
 * Reasons the submitted shipyard is impossible, `galaxy` being what `readGalaxy` made of `state.galaxy` (`['galaxy']` alone when the shape is
 * wrong). It reads the submitted state, never the loaded singleton: a load quietly drops what it can't hold but bounds no study level, survey
 * count or time.
 *
 * Every timestamp comes from the client clock. `latest` is the latest time any may name: the save's own clock plus a margin, or the server's
 * clock plus the date margin when the client clock was set back (`GalaxyManager.tick` moves pieces, flights, trips and studies to the new
 * time but never `colony.at`). A clock up to 24 h off either way is never refused. The real caps on speed are the system sizes, the budgets
 * and `coloniesGrowth` on server time.
 */
export function galaxyIssues(state: GameState, now: number, galaxy: AuditedGalaxy | null): string[] {
	if (galaxy === null) return ['galaxy'];
	const { charts, colonies, drives, parts, shields, studies, surveyed, tested } = galaxy;
	const drive = bestDrive(drives);
	const flight = (from: string, to: string) => flightMs(from, to, [], MIN_FLIGHT_FACTOR, drive);
	const issues: string[] = [];
	const check = (ok: boolean, issue: string) => {
		if (!ok && !issues.includes(issue)) issues.push(issue);
	};
	const latest = Math.max(Math.min(state.lastSave, now + DATE_TOLERANCE_MS) + CLOCK_TOLERANCE_MS, now + DATE_TOLERANCE_MS);
	const identified = new Set<unknown>(Array.isArray(state.periodic.identified) ? state.periodic.identified : []);
	const owns = (elements: readonly number[]) => elements.every(z => identified.has(z));
	const paidInFull = (id: PaidPartId) => (parts[id] ?? 0) >= PAID_PARTS[id].price.amount;

	for (const [id, paid] of Object.entries(parts)) {
		const part = PAID_PARTS[id as PaidPartId];
		check(owns(SHIPYARD_ELEMENTS) && owns(part.elements) && paid <= part.price.amount, 'ship');
	}
	check(charts.length === 0 || paidInFull(CHARTS_PART), 'ship');
	/** A star measured from the map waits for the ship's own charts and lies within range of Sol or a colony finished by now. */
	const observatories = ['sol', ...colonies.flatMap(({ pieces, star }) => (isBuilt(pieces, latest) ? [star] : []))];
	const measured = charts.filter(id => !STAR_CHART_TARGETS.includes(id));
	check(measured.length === 0 || (STAR_CHART_TARGETS.every(id => charts.includes(id)) && measured.every(id => measurableFrom(id, observatories))), 'ship');
	/** Daedalus burns helium 3: a gas giant surveyed. The drive the save owns flies every colony, the bound stays low whenever it was bought. */
	check(drives.length === 0 || hasGasGiant(surveyed), 'ship');

	const frontierStars = frontier(charts, survivableKinds(shields), drive.reach);
	check(colonies.length === 0 || (COLONY_PARTS.every(paidInFull) && COLONY_CHARTS.every(id => charts.includes(id))), 'systems');
	/** Fastest way to the next star: fly out of the previous colony, or hop home first (`HOP_MS`) to Sol or an earlier one. */
	const gap = (index: number, star: string) =>
		Math.min(...['sol', ...colonies.slice(0, index).map(colony => colony.star)].map(from => (from === colonies[index - 1].star ? 0 : HOP_MS) + flight(from, star)));
	const colonyStars = new Set(colonies.map(({ star }) => star));
	check(Object.keys(surveyed).length === colonyStars.size && Object.keys(surveyed).every(star => colonyStars.has(star)), 'bodies');
	/** Colonists the surveyed worlds and the settled colonies paid, the most an honest save has earned. */
	let exact = 0;
	colonies.forEach(({ at, deepScanAt, pieces, settled, star }, i) => {
		check(frontierStars.includes(star), 'systems');
		/** The date margin, not the clock one: a clock set back after a founding makes the next look earlier, and `at` never moves with it. */
		const earliest = i === 0 ? state.startDate + flight('sol', star) : colonies[i - 1].at + gap(i, star);
		check(at >= earliest - DATE_TOLERANCE_MS && at <= latest, 'systems');
		/** A piece follows the one under it only, not the founding: a clock set back moves pieces, `colony.at` stays. */
		pieces.forEach((piece, k) => {
			check((k === 0 || piece.at >= pieces[k - 1].at + pieces[k - 1].ms - CLOCK_TOLERANCE_MS) && piece.ms >= PIECE_MS_FLOOR && piece.at <= latest, 'systems');
		});
		const built = isBuilt(pieces, latest);
		check(!settled || built, 'systems');
		if (built) exact += COLONY_COLONISTS;

		const list = surveyed[star] ?? [];
		const system = generateSystem(STARS_BY_ID[star]);
		const { bodies, colony } = system;
		const located = (index: number) => crossingOf(system, index, { deepScanAt, pieces }, nextCrossing);
		const ready = deepScanReadyAt(system, pieces);
		check(
			deepScanAt === undefined || (ready !== null && deepScanAt >= ready - DATE_TOLERANCE_MS && deepScanAt <= latest && firstPassSurveyed(system, list)),
			'bodies',
		);
		/** A body is surveyed only once located: moons, asteroids and the rest wait for the deep scan. */
		check(
			list.length <= bodies.length &&
				isUnique(list) &&
				list[0] === colony &&
				list.every(index => {
					if (index === colony) return true;
					const at = bodies[index] === undefined ? null : located(index);
					return at !== null && at <= latest;
				}),
			'bodies',
		);
		/** Each survey past the colony world takes a trip of `MOON_TRIP_MS` at least, from the first located body on. */
		const first = Math.min(...bodies.flatMap(({ index }) => (index === colony ? [] : (located(index) ?? []))));
		check(list.length <= 1 || list.length - 1 <= Math.floor((latest - first) / MOON_TRIP_MS), 'bodies');
		for (const index of list) exact += bodies[index]?.colonists ?? 0;
	});

	const surveyedIds = new Set(Object.entries(surveyed).flatMap(([star, list]) => list.map(index => `${star}:${index}`)));
	/** One study at a time from the first founding, and the one still running is saved as done, hence the extra level. */
	const slots = colonies.length === 0 ? 0 : Math.floor((latest - colonies[0].at) / STUDY_MS) + 1;
	check(Object.keys(studies).every(id => surveyedIds.has(id)) && Object.values(studies).reduce((sum, level) => sum + level, 0) <= slots, 'bodies');

	const colonists = state.currencies[CurrenciesTypes.COLONISTS];
	const amount = colonists?.amount ?? 0;
	const earnedAllTime = colonists?.earnedAllTime ?? 0;
	check(earnedAllTime <= exact * (1 + 1e-9) + 1, 'colonists');
	const spent = shields.reduce((sum, id) => sum + SHIELDS[id].colonists, 0) + drives.reduce((sum, id) => sum + (DRIVES[id].price ?? 0), 0);
	check(amount + spent <= earnedAllTime * (1 + 1e-9) + 1, 'colonists');

	/** A rod tier that isn't valid counts as steel here, the 'rods' check names it. */
	const ceiling = reactorCeiling(isRodTier(state.radiation.rods) ? state.radiation.rods : 0);
	check(shields.every(id => tested.includes(id)) && tested.every(id => identified.has(SHIELDS[id].element) && ceiling >= SHIELDS[id].cpm), 'shields');
	return issues;
}
