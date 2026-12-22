import { CurrenciesTypes } from '#data/currencies.js';
import { zs } from '#data/elements.js';
import { NEARBY_STARS, starDistance, type StarKind, STARS_BY_ID } from '#data/stars.js';
import { bearingAt, rangeAt } from '#data/systemLayout.js';
import { type GeneratedSystem, generateSystem, passOf } from '#data/systems.js';
import { TURN, wrap } from '#helpers/kepler.js';
import type { GalaxyColony, GalaxyColonyPiece, GalaxyFlight, Price } from '#lib/types/game.js';

/** In build order, which follows the order their elements get identified: the shipyard lists the parts and the 3D ship grows in it. */
export const PART_IDS = [
	'truss',
	'life',
	'computer',
	'battery',
	'cabin',
	'telescope',
	'charts',
	'shield',
	'radiators',
	'thrusters',
	'clock',
	'rods',
	'plate',
	'shadow',
	'antenna',
	'pulse',
	'rtg',
] as const;
export type PartId = (typeof PART_IDS)[number];

/** The star charts are measured stars, not a payment. */
export type PaidPartId = Exclude<PartId, 'charts'>;

interface PaidPart {
	/** Atomic numbers that must be identified in the Periodic Table before the part takes any payment. */
	elements: readonly number[];
	name: string;
	price: Price;
}

export const CHARTS_NAME = 'Star charts';
/** Ids from `stars.ts`, nearest first: the nearest stars all turn out too harsh, which is why the first flight goes 12 light-years out. */
export const STAR_CHART_TARGETS: readonly string[] = ['alpha_centauri', 'barnards_star', 'sirius', 'epsilon_eridani', 'epsilon_indi', 'tau_ceti'];
export const CHARTS_NEEDED = STAR_CHART_TARGETS.length;
export const SUPPORTED_BY_HULL: readonly StarKind[] = ['sunlike'];

interface Shield {
	colonists: number;
	cpm: number;
	element: number;
	kind: StarKind;
	name: string;
}

/**
 * Every shield holds 300,000 CPM for `SHIELD_HOLD_MS`, which only Europium oxide rods reach (ceiling 315,000), so later shields gate on
 * their element and a growing Colonists price. Tested in this fixed order, saved by id.
 */
export const SHIELDS = {
	flare_1: { colonists: 450, cpm: 300_000, element: zs('Pb')[0], kind: 'active', name: 'Flare shield I' },
	flare_2: { colonists: 900, cpm: 300_000, element: zs('B')[0], kind: 'reddwarf', name: 'Flare shield II' },
	binary: { colonists: 1500, cpm: 300_000, element: zs('Cs')[0], kind: 'binary', name: 'Binary navigation' },
	uv: { colonists: 2500, cpm: 300_000, element: zs('Au')[0], kind: 'hot', name: 'UV plating' },
	heat: { colonists: 4000, cpm: 300_000, element: zs('W')[0], kind: 'giant', name: 'Heat shield' },
	xray: { colonists: 6000, cpm: 300_000, element: zs('Bi')[0], kind: 'whitedwarf', name: 'X-ray shield' },
} as const satisfies Record<string, Shield>;
export type ShieldId = keyof typeof SHIELDS;
export const SHIELD_IDS = Object.keys(SHIELDS) as ShieldId[];
export const isShieldId = (id: unknown): id is ShieldId => (SHIELD_IDS as readonly unknown[]).includes(id);
/** Kinds of star the ship survives: the hull's own and those of the shields bought. */
export const survivableKinds = (shields: readonly ShieldId[]): StarKind[] => [...SUPPORTED_BY_HULL, ...shields.map(id => SHIELDS[id].kind)];
export const SHIELD_HOLD_MS = 60_000;
/** The stars are measured through it, so the charts wait for this part. */
export const CHARTS_PART = 'telescope' satisfies PaidPartId;

export interface Drive {
	msPerLy: number;
	name: string;
	/** Colonists paid once in the shipyard, null for the drive the ship is built with. */
	price: number | null;
	/** Farthest star, in light-years from the one the ship is parked at, it can head for. */
	reach: number;
	title: string;
}

export const FIRST_FLIGHT_MS = 5 * 3_600_000;
/** A jump back to a home system takes this long whatever the distance, the route is already known. */
export const HOP_MS = 30_000;

const ORION_MS_PER_LY = FIRST_FLIGHT_MS / STARS_BY_ID.tau_ceti.distance;

/**
 * In buying order, the best one owned flies the ship. The audit reads them: a reach never goes down, a flight time and a price never go up.
 * Daedalus needs a gas giant surveyed (`hasGasGiant`).
 */
export const DRIVES = {
	orion: { msPerLy: ORION_MS_PER_LY, name: 'Orion', price: null, reach: 12, title: 'Nuclear pulse drive' },
	daedalus: { msPerLy: ORION_MS_PER_LY / 10, name: 'Daedalus', price: 1000, reach: 25, title: 'Helium 3 fusion drive' },
} as const satisfies Record<string, Drive>;
export type DriveId = keyof typeof DRIVES;
export const DRIVE_IDS = Object.keys(DRIVES) as DriveId[];
export const isDriveId = (id: unknown): id is DriveId => (DRIVE_IDS as readonly unknown[]).includes(id);
/** The last drive of `DRIVE_IDS` owned, Orion when none was bought. */
export const bestDrive = (owned: readonly DriveId[]): Drive => DRIVES[DRIVE_IDS.findLast(id => owned.includes(id)) ?? 'orion'];

/** Whether a surveyed body of these colonies is a gas giant, the fuel of Daedalus. */
export const hasGasGiant = (surveyed: Readonly<Record<string, readonly number[]>>) =>
	Object.entries(surveyed).some(([star, list]) => Object.hasOwn(STARS_BY_ID, star) && list.some(index => generateSystem(STARS_BY_ID[star]).bodies[index]?.archetype === 'gas'));

/** `factor` is the speed-up upgrades' share of the base time, a hop home is never sped up. */
export const flightMs = (from: string, to: string, homes: readonly string[], factor = 1, drive: Drive = DRIVES.orion) =>
	homes.includes(to) ? HOP_MS : Math.round(drive.msPerLy * starDistance(from, to) * factor);

/**
 * The charted supported stars chained to Sol by hops within `reach`. A save can't replay the flights,
 * so colonies and locations are checked against it: `reach` never goes down.
 */
export const frontier = (charts: readonly string[], kinds: readonly StarKind[], reach: number = DRIVES.orion.reach): string[] => {
	const charted = new Set(charts);
	const open = NEARBY_STARS.filter(star => star.id !== 'sol' && charted.has(star.id) && kinds.includes(star.kind));
	const linked = new Set(['sol']);
	for (const from of linked) for (const { id } of open) if (!linked.has(id) && starDistance(from, id) <= reach) linked.add(id);
	return open.flatMap(({ id }) => (linked.has(id) ? [id] : []));
};

/** Farthest, in light-years, a star can be from Sol or a settled colony to be measured from there once the ship's own charts are done. */
export const CHART_RANGE = 25;
/** Starlight per square light-year from the nearest home: a parallax error grows as the square of the distance. Never goes up once released, the audit prices charts with it. */
const CHART_PRICE = 1e13;

/** Measured from the map: any star of the catalogue but Sol and the ship's own targets, within `CHART_RANGE` of a home. */
export const measurableFrom = (starId: string, homes: readonly string[]) =>
	starId !== 'sol' && !STAR_CHART_TARGETS.includes(starId) && homes.some(home => starDistance(home, starId) <= CHART_RANGE);

/** In Starlight, from the nearest of `homes`. */
export const chartPrice = (starId: string, homes: readonly string[]) => CHART_PRICE * Math.min(...homes.map(home => starDistance(home, starId))) ** 2;

export const COLONY_COLONISTS = 100;
/**
 * The colony pieces in build order. Saved by position, so the list never reorders, and a new piece needs a `settled` migration
 * or settled colonies reopen and pay again.
 */
export const COLONY_PIECES = [
	{ id: 'station', name: 'Orbital station', price: { amount: 1.5e15, currency: CurrenciesTypes.STARLIGHT } },
	{ id: 'pad', name: 'Landing pad', price: { amount: 3e15, currency: CurrenciesTypes.STARLIGHT } },
	{ id: 'habitat', name: 'Habitat dome', price: { amount: 4.5e15, currency: CurrenciesTypes.STARLIGHT } },
	{ id: 'mast', name: 'Comms mast', price: { amount: 6e15, currency: CurrenciesTypes.STARLIGHT } },
] as const satisfies readonly { id: string; name: string; price: Price }[];

/**
 * The first colonies pay the listed prices and count in full, each later one pays the list once more (x2, x3...) and counts at `colonyWeight`.
 * Flat prices ran away (290 colonies in ten days of the balanced bot), doubling stalled at 10 by day 30 (14-12-2026). Prices never go up.
 */
const FULL_COLONIES = 3;

/** The price of `piece` at the colony founded `colonyIndex`-th, from 0. */
export const colonyPiecePrice = (colonyIndex: number, piece: number): Price => {
	const { price } = COLONY_PIECES[piece];
	return { ...price, amount: price.amount * (1 + Math.max(0, colonyIndex + 1 - FULL_COLONIES)) };
};

/** 1 for the first colonies, then 1/sqrt of the rank past them: a hundred systems weigh about 20, not 100. */
export const colonyWeight = (colonyIndex: number) => 1 / Math.sqrt(Math.max(1, colonyIndex + 2 - FULL_COLONIES));

export const isTime =(value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
export const isPiece = (piece: { at?: unknown; ms?: unknown } | null | undefined): piece is GalaxyColonyPiece =>
	!!piece && isTime(piece.at) && isTime(piece.ms) && piece.ms > 0;

type ScanColony = Pick<GalaxyColony, 'deepScanAt'> & { pieces: readonly GalaxyColonyPiece[] };

const readyAt = (piece: GalaxyColonyPiece | undefined) => (piece === undefined ? null : piece.at + piece.ms);

/** Pass 1 starts when the station is ready, pass 2 when the player launches the deep scan. Null while neither has happened. */
export const passStart = ({ deepScanAt, pieces }: ScanColony, pass: 1 | 2) => (pass === 1 ? readyAt(pieces[0]) : (deepScanAt ?? null));

/** Ready time of the Comms mast, null while unpaid. */
export const mastReadyAt = (pieces: readonly GalaxyColonyPiece[]) => readyAt(pieces[COLONY_PIECES.length - 1]);

/** Whether every piece is paid and ready at clock time `now`. */
export const isBuilt = (pieces: readonly GalaxyColonyPiece[], now: number) =>
	pieces.length === COLONY_PIECES.length && pieces.every(({ at, ms }) => at + ms <= now);

/** The time of a piece before Prefab Modules. The audit keeps its own floor for it (`PIECE_MS_FLOOR`), so a change here doesn't move what it accepts. */
export const COLONY_PIECE_MS = 4 * 60_000;
/** The shortest trip. The audit reads the live value to bound how fast a system is surveyed, so it never goes up. */
export const MOON_TRIP_MS = 60_000;
export const TRIP_MAX_MS = 12 * 60_000;
/** A measure costs a lot of Starlight, holding keeps a stray tap from paying it. */
export const MEASURE_HOLD_MS = 3_000;
/** Only paces the gesture: the audit bounds surveys by the trips. */
export const SURVEY_HOLD_MS = 3_000;
const TRIP_BASE_MS = 90_000;
const TRIP_MS_PER_AU = 45_000;

/**
 * Trips within a group (a planet and its moons) take `MOON_TRIP_MS`, others grow with the radial AU gap and never with `phase`,
 * so `MOON_TRIP_MS` is the minimum.
 */
export const tripMs = ({ bodies }: GeneratedSystem, from: number, to: number) => {
	const group = (index: number) => bodies[index].parent ?? index;
	if (group(from) === group(to)) return MOON_TRIP_MS;
	const au = (index: number) => bodies[group(index)].orbit.distance;
	return Math.min(TRIP_MAX_MS, Math.round(TRIP_BASE_MS + TRIP_MS_PER_AU * Math.abs(au(from) - au(to))));
};

/** One turn of a scanner beam. The audit reads the live value, so it never goes up. */
export const SWEEP_MS = 120_000;

export const beamAngle = (start: number, now: number) => TURN * wrap((now - start) / SWEEP_MS, 1);

/** The audit reads both live values, so they never go up. */
export const NEAR_LOCATE_MS = 10_000;
export const MIN_LOCATE_MS = 20_000;

/** The giant a colony moon orbits and its sibling moons: the scanner finds them at once. */
const isNear = ({ bodies, colony }: GeneratedSystem, index: number) =>
	index !== colony && (bodies[index].parent ?? index) === (bodies[colony].parent ?? colony);

/** Detection: the beam meets the bearing the body had at `start` from the colony, wherever the body goes while the beam turns. A near body is found at `start`. */
export const firstCrossing = (system: GeneratedSystem, index: number, start: number) =>
	isNear(system, index) ? start : start + (SWEEP_MS * bearingAt(system, index, start)) / TURN;

/** Radii in Earth radii where the size factor of a location delay stops at 2 (the smallest asteroids and comets) and at 0.5 (the biggest giants). */
export const SIZE_SLOWEST_RADIUS = 0.03;
export const SIZE_FASTEST_RADIUS = 11;

/** What a body's `radius` does to its location delay: 2 at `SIZE_SLOWEST_RADIUS` and below, 0.5 at `SIZE_FASTEST_RADIUS` and above, 1 halfway on a log scale. */
export const sizeFactor = (radius: number) => {
	const [low, high] = [Math.log(SIZE_SLOWEST_RADIUS), Math.log(SIZE_FASTEST_RADIUS)];
	return 2 ** (1 - 2 * Math.min(1, Math.max(0, (Math.log(radius) - low) / (high - low))));
};

/** Location delay: `NEAR_LOCATE_MS` for a near body, else `MIN_LOCATE_MS` to `SWEEP_MS` by range at `start`, times `sizeFactor`. */
export const nextCrossing = (system: GeneratedSystem, index: number, start: number) => {
	const size = sizeFactor(system.bodies[index].radius);
	if (isNear(system, index)) return start + NEAR_LOCATE_MS * size;
	const pass = passOf(system.bodies[index]);
	const farthest = Math.max(...system.bodies.flatMap(body => (body.index !== system.colony && passOf(body) === pass ? [rangeAt(system, body.index, start)] : [])));
	return firstCrossing(system, index, start) + (MIN_LOCATE_MS + (SWEEP_MS - MIN_LOCATE_MS) * Math.min(1, rangeAt(system, index, start) / farthest)) * size;
};

/** When the sweep that hears the body crosses it, null while that sweep hasn't started. */
export const crossingOf = (system: GeneratedSystem, index: number, colony: ScanColony, crossing: typeof firstCrossing) => {
	const start = passStart(colony, passOf(system.bodies[index]));
	return start === null ? null : crossing(system, index, start);
};

/** The earliest the deep scan can be launched: the Comms mast is ready and the first pass has located every planet. Null while the mast is unpaid. */
export const deepScanReadyAt = (system: GeneratedSystem, pieces: readonly GalaxyColonyPiece[]) => {
	const mast = mastReadyAt(pieces);
	if (mast === null) return null;
	const located = system.bodies.flatMap(body => (body.index !== system.colony && passOf(body) === 1 ? [crossingOf(system, body.index, { pieces }, nextCrossing)!] : []));
	return Math.max(mast, ...located);
};

/** The deep scan also waits for every body of the first pass, planets and inner belt, to be surveyed. */
export const firstPassSurveyed = ({ bodies, colony }: GeneratedSystem, surveyed: readonly number[]) =>
	bodies.every(body => body.index === colony || passOf(body) !== 1 || surveyed.includes(body.index));

export const flightProgress = ({ arrivesAt, departedAt }: GalaxyFlight, now: number) =>
	arrivesAt > departedAt ? Math.min(Math.max((now - departedAt) / (arrivesAt - departedAt), 0), 1) : 1;

/** Milliseconds left at `now`, never more than the whole flight so a clock set back doesn't stretch it. */
export const flightLeft = ({ arrivesAt, departedAt }: GalaxyFlight, now: number) => Math.max(0, Math.min(arrivesAt - now, arrivesAt - departedAt));

/** `6h 00m`, `59m`, `45s`: the grain a player plans around. */
export const flightLabel = (ms: number) => {
	if (ms >= 3_600_000) return `${Math.floor(ms / 3_600_000)}h ${String(Math.floor((ms % 3_600_000) / 60_000)).padStart(2, '0')}m`;
	return ms >= 60_000 ? `${Math.floor(ms / 60_000)}m` : `${Math.floor(ms / 1000)}s`;
};

/** Each price is under a day of its currency's income when a balanced run identifies the part's elements, so the elements pace the ship. */
export const PAID_PARTS: Record<PaidPartId, PaidPart> = {
	antenna: { elements: zs('Au'), name: 'High-gain antenna', price: { amount: 19e9, currency: CurrenciesTypes.BLUE_LIGHT } },
	battery: { elements: zs('Li'), name: 'Battery bank', price: { amount: 2.3e9, currency: CurrenciesTypes.BLUE_LIGHT } },
	cabin: { elements: zs('Fe Ni'), name: 'Crew module', price: { amount: 2e15, currency: CurrenciesTypes.STARLIGHT } },
	clock: { elements: zs('Cs'), name: 'Atomic clock', price: { amount: 17.5e9, currency: CurrenciesTypes.RED_LIGHT } },
	computer: { elements: zs('Si'), name: 'Flight computer', price: { amount: 2e9, currency: CurrenciesTypes.RED_LIGHT } },
	life: { elements: zs('C N O'), name: 'Life support', price: { amount: 1e9, currency: CurrenciesTypes.GREEN_LIGHT } },
	plate: { elements: zs('W'), name: 'Pusher plate', price: { amount: 4e15, currency: CurrenciesTypes.STARLIGHT } },
	pulse: { elements: zs('U'), name: 'Pulse units', price: { amount: 6e5, currency: CurrenciesTypes.DECAY_EVENTS } },
	radiators: { elements: zs('Cu Ag'), name: 'Radiators', price: { amount: 2.5e15, currency: CurrenciesTypes.STARLIGHT } },
	rods: { elements: zs('Gd Hf'), name: 'Control rods', price: { amount: 20e9, currency: CurrenciesTypes.GREEN_LIGHT } },
	rtg: { elements: zs('Po'), name: 'RTG power', price: { amount: 11e9, currency: CurrenciesTypes.BLUE_LIGHT } },
	shadow: { elements: zs('Pb'), name: 'Shadow shield', price: { amount: 40e9, currency: CurrenciesTypes.RED_LIGHT } },
	shield: { elements: zs('B'), name: 'Neutron shield', price: { amount: 5e9, currency: CurrenciesTypes.GREEN_LIGHT } },
	telescope: { elements: zs('Be'), name: 'Telescope', price: { amount: 6.5e9, currency: CurrenciesTypes.RED_LIGHT } },
	thrusters: { elements: zs('Xe'), name: 'Ion thrusters', price: { amount: 6.7e9, currency: CurrenciesTypes.BLUE_LIGHT } },
	truss: { elements: zs('Al Ti'), name: 'Truss', price: { amount: 1e15, currency: CurrenciesTypes.STARLIGHT } },
};

export const PAID_PART_IDS = PART_IDS.filter((id): id is PaidPartId => id !== 'charts');

/** The shipyard opens with the elements of the truss, the part every other one hangs on. */
export const SHIPYARD_ELEMENTS = PAID_PARTS.truss.elements;
