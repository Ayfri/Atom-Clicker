import { bodyStudyCost, STUDY_MS } from '#data/cosmos.js';
import { CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
import { isRodTier, reactorCeiling } from '#data/rods.js';
import { STARS_BY_ID } from '#data/stars.js';
import {
	CHARTS_PART,
	COLONY_COLONISTS,
	COLONY_PIECES,
	flightMs,
	frontier,
	HOP_MS,
	MOON_TRIP_MS,
	nextCrossing,
	PAID_PARTS,
	type PaidPartId,
	SHIELD_IDS,
	SHIELDS,
	SHIPYARD_ELEMENTS,
	STAR_CHART_TARGETS,
	SUPPORTED_BY_HULL,
} from '#data/starship.js';
import { generateSystem, passOf } from '#data/systems.js';
import { CLOCK_TOLERANCE_MS, DATE_TOLERANCE_MS, isAmount, isCount, isObject, isUnique, priced } from '#lib/server/audit/guards.server.js';
import type { GalaxyColony, GalaxyColonyPiece, GalaxyState, GameState } from '#lib/types/game.js';

/**
 * The part of the saved shipyard the audit reads. `body`, `location`, `flight`, `trip` and `introSeen` move no bound, and a load copes with
 * whatever they hold.
 */
export type AuditedGalaxy = Pick<GalaxyState, 'charts' | 'colonies' | 'parts' | 'shields' | 'studies' | 'surveyed' | 'tested'>;

/**
 * The shortest piece time the game ever gave, a literal on purpose: it never follows `COLONY_PIECE_MS` up, and the saved `ms` is only
 * checked against it. A future speed upgrade lowers it to the fastest duration that upgrade can give, it never goes up. `STUDY_MS` and
 * `MOON_TRIP_MS` are read live instead and follow the same rule (they never go up), because the survey and study bounds divide by them.
 */
const PIECE_MS_FLOOR = 5 * 60_000;

/**
 * What a colony needs, frozen at the parts and chart targets that existed when colonies shipped: a part or target added later never
 * applies to colonies already founded, or it would refuse honest saves. Part prices are still read live.
 */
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

const flight = (from: string, to: string) => flightMs(from, to, []);

/**
 * Fastest flight that can found a colony from any chart target, the origin being Sol or another target. Every founding is a flight to a
 * star that was never a home before, so it never takes `HOP_MS`.
 */
export const MIN_NEW_FLIGHT_MS = Math.min(
	...STAR_CHART_TARGETS.flatMap(to => ['sol', ...STAR_CHART_TARGETS].filter(from => from !== to).map(from => flight(from, to))),
);

const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isPiece = (piece: unknown): piece is GalaxyColonyPiece => isObject(piece) && isTime(piece.at) && isTime(piece.ms) && piece.ms > 0;
/** `Object.hasOwn` because `STARS_BY_ID['constructor']` is truthy and `generateSystem` throws on an unknown star. */
const isColony = (colony: unknown): colony is GalaxyColony =>
	isObject(colony) &&
	isTime(colony.at) &&
	Array.isArray(colony.pieces) &&
	colony.pieces.length <= COLONY_PIECES.length &&
	colony.pieces.every(isPiece) &&
	typeof colony.settled === 'boolean' &&
	typeof colony.star === 'string' &&
	Object.hasOwn(STARS_BY_ID, colony.star);
const isShieldList = (ids: unknown) => Array.isArray(ids) && isUnique(ids) && ids.every(id => (SHIELD_IDS as readonly unknown[]).includes(id));

/**
 * The saved shipyard when it has the shape an honest `getState` writes, null otherwise. Nothing past this reads an unchecked field.
 * `sunFound` may be missing: a page opened before the colony sky shipped still submits states without it, which count as none.
 */
export function readGalaxy(value: unknown): AuditedGalaxy | null {
	if (!isObject(value)) return null;
	const { charts, colonies, parts, studies, sunFound, surveyed } = value;
	const ok =
		Array.isArray(charts) &&
		isUnique(charts) &&
		charts.every(id => STAR_CHART_TARGETS.includes(id)) &&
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
	return ok ? (value as AuditedGalaxy) : null;
}

/** The generated body behind a study id (`star:index`), undefined when it names none. Only the canonical id counts, `tau_ceti:03` is none. */
function bodyOf(id: string) {
	const split = id.lastIndexOf(':');
	const star = id.slice(0, split);
	const body = Object.hasOwn(STARS_BY_ID, star) ? generateSystem(STARS_BY_ID[star]).bodies[Number(id.slice(split + 1))] : undefined;
	return body?.id === id ? body : undefined;
}

/**
 * What the shipyard cost, in the currency of each price, at the lowest price the game has charged: the part amounts poured, the pieces paid
 * and the body studies. A tampered study level stops pricing once it passes `starlightLimit`, so it can't spin the loop.
 */
export function galaxySpending({ colonies, parts, studies }: AuditedGalaxy, starlightLimit: number): Partial<Record<CurrencyName, number>> {
	const spent: Partial<Record<CurrencyName, number>> = {};
	const add = (currency: CurrencyName, amount: number) => (spent[currency] = (spent[currency] ?? 0) + amount);
	for (const [id, paid] of Object.entries(parts)) add(PAID_PARTS[id as PaidPartId].price.currency, paid);
	for (const { pieces } of colonies) for (const { price } of COLONY_PIECES.slice(0, pieces.length)) add(price.currency, price.amount);
	for (const [id, level] of Object.entries(studies)) {
		const body = bodyOf(id);
		if (body) add(CurrenciesTypes.STARLIGHT, priced(next => bodyStudyCost(body, next), level, starlightLimit - (spent[CurrenciesTypes.STARLIGHT] ?? 0)));
	}
	return spent;
}

/**
 * Reasons the submitted shipyard is impossible, `galaxy` being what `readGalaxy` made of `state.galaxy`. It reads the submitted state and
 * never the loaded singleton: a load quietly drops what it can't hold but bounds no study level, survey count or time. `['galaxy']` alone
 * when the shape is wrong.
 *
 * Every timestamp comes from the client clock. `latest` is the latest time any of them may name: the save's own clock plus a margin, or
 * the server's clock plus the date margin when the client clock was set back (`GalaxyManager.tick` moves pieces, flights, trips and
 * studies to the new time but never `colony.at`). So a clock up to 24 h off in either direction is never refused, and a jump of more
 * than 24 h is not forgiven. The real caps on speed are the system sizes, the budgets and `coloniesGrowth` on server time.
 */
export function galaxyIssues(state: GameState, now: number, galaxy: AuditedGalaxy | null): string[] {
	if (galaxy === null) return ['galaxy'];
	const { charts, colonies, parts, shields, studies, surveyed, tested } = galaxy;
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

	const kinds = [...SUPPORTED_BY_HULL, ...shields.map(id => SHIELDS[id].kind)];
	const frontierStars = frontier(charts, kinds);
	check(colonies.length === 0 || (COLONY_PARTS.every(paidInFull) && COLONY_CHARTS.every(id => charts.includes(id))), 'systems');
	/** Fastest way from a founding to the next star: fly out of the previous colony, or hop home first (`HOP_MS`) to Sol or an earlier one. */
	const gap = (index: number, star: string) =>
		Math.min(...['sol', ...colonies.slice(0, index).map(colony => colony.star)].map(from => (from === colonies[index - 1].star ? 0 : HOP_MS) + flight(from, star)));
	const colonyStars = new Set(colonies.map(({ star }) => star));
	check(Object.keys(surveyed).length === colonyStars.size && Object.keys(surveyed).every(star => colonyStars.has(star)), 'bodies');
	/** Colonists the surveyed worlds and the settled colonies paid, the most an honest save has earned. */
	let exact = 0;
	colonies.forEach(({ at, pieces, settled, star }, i) => {
		check(frontierStars.includes(star), 'systems');
		/** The date margin, not the clock one: a clock set back after a founding makes the next look earlier, and `at` never moves with it. */
		const earliest = i === 0 ? state.startDate + flight('sol', star) : colonies[i - 1].at + gap(i, star);
		check(at >= earliest - DATE_TOLERANCE_MS && at <= latest, 'systems');
		/** A piece is ordered after the one under it only, not after the founding: a clock set back moves pieces, `colony.at` stays. */
		pieces.forEach((piece, k) => {
			check((k === 0 || piece.at >= pieces[k - 1].at + pieces[k - 1].ms - CLOCK_TOLERANCE_MS) && piece.ms >= PIECE_MS_FLOOR && piece.at <= latest, 'systems');
		});
		const built = pieces.length === COLONY_PIECES.length && pieces.every(piece => piece.at + piece.ms <= latest);
		check(!settled || built, 'systems');
		if (built) exact += COLONY_COLONISTS;

		const list = surveyed[star] ?? [];
		const system = generateSystem(STARS_BY_ID[star]);
		const { bodies, colony } = system;
		/** @see GalaxyManager.passStart */
		const starts = [pieces[0], pieces[COLONY_PIECES.length - 1]].map(piece => (piece === undefined ? null : piece.at + piece.ms));
		const located = (index: number) => {
			const start = starts[passOf(bodies[index]) - 1];
			return start === null ? null : nextCrossing(system, index, start);
		};
		/** A body is surveyed only once located: moons, asteroids and the rest wait for the Comms mast's sweep. */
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
	/** One study at a time from the founding of the first colony, and the one still running is saved as done, hence the extra level. */
	const slots = colonies.length === 0 ? 0 : Math.floor((latest - colonies[0].at) / STUDY_MS) + 1;
	check(Object.keys(studies).every(id => surveyedIds.has(id)) && Object.values(studies).reduce((sum, level) => sum + level, 0) <= slots, 'bodies');

	const colonists = state.currencies[CurrenciesTypes.COLONISTS];
	const amount = colonists?.amount ?? 0;
	const earnedAllTime = colonists?.earnedAllTime ?? 0;
	check(earnedAllTime <= exact * (1 + 1e-9) + 1, 'colonists');
	check(amount + shields.reduce((sum, id) => sum + SHIELDS[id].colonists, 0) <= earnedAllTime * (1 + 1e-9) + 1, 'colonists');

	/** A rod tier that isn't valid counts as steel here, the 'rods' check names it. */
	const ceiling = reactorCeiling(isRodTier(state.radiation.rods) ? state.radiation.rods : 0);
	check(shields.every(id => tested.includes(id)) && tested.every(id => identified.has(SHIELDS[id].element) && ceiling >= SHIELDS[id].cpm), 'shields');
	return issues;
}
