import { CurrenciesTypes } from '#data/currencies.js';
import { zs } from '#data/elements.js';
import { NEARBY_STARS, starDistance, type StarKind, STARS_BY_ID } from '#data/stars.js';
import { bearingAt, type GeneratedSystem } from '#data/systems.js';
import { TURN, wrap } from '#helpers/kepler.js';
import type { GalaxyFlight, Price } from '#lib/types/game.js';

/** In build order: the shipyard lists the parts and the 3D ship grows in this order, which follows the order their elements get identified. */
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

export interface PaidPart {
	/** Atomic numbers that must be identified in the Periodic Table before the part takes any payment. */
	elements: readonly number[];
	name: string;
	price: Price;
}

export const CHARTS_NAME = 'Star charts';
/** Ids from `stars.ts`, nearest first: the nearest stars all turn out too harsh, which is why the first flight goes 12 light-years out. */
export const STAR_CHART_TARGETS: readonly string[] = ['alpha_centauri', 'barnards_star', 'sirius', 'epsilon_eridani', 'epsilon_indi', 'tau_ceti'];
export const CHARTS_NEEDED = STAR_CHART_TARGETS.length;
/** Kinds of star the Orion hull survives without a shield. */
export const SUPPORTED_BY_HULL: readonly StarKind[] = ['sunlike'];

interface Shield {
	/** Colonists paid to fit the shield once its reactor test passed. */
	colonists: number;
	/** Reactor output, in CPM, the core must hold for `SHIELD_HOLD_MS` in a row to pass the test. */
	cpm: number;
	/** Atomic number that must be identified before the test counts and the shield is bought. */
	element: number;
	/** The kind of star the shield lets the hull survive. */
	kind: StarKind;
	name: string;
}

/**
 * The CPM must be held `SHIELD_HOLD_MS` in a row, because a peak can be touched for a second by pushing the control rods, which proves
 * nothing. Holding it is a gesture the player knows from Ionize only until the reactor settles above the line on its own: a late reactor
 * then passes the test in the background, which is accepted. 300,000 CPM is 2.4 times the 126,000 CPM wall of a core with steel rods
 * (20 Coolant Pumps levels, 10 Fusion Ignition levels and 50 Blue Coolant levels), and the ceiling of the control rod tiers
 * (`reactorCeiling`) is 252,000 CPM with Hafnium and 315,000 CPM with Europium oxide: only a fully upgraded core with the last rods
 * passes, at about 95% of its cap. A balanced run measured over 30 days fits the last rods at 377 h, holds its next Ionize until the core
 * is built for the test (20 Coolant Pumps levels, 9 Fusion Ignition levels and 50 Blue Coolant levels) and passes it at 388 h. It buys
 * the shield at 481 h, when the surveys of the second colony have paid the Colonists.
 */
export const SHIELDS = {
	flare_1: { colonists: 450, cpm: 300_000, element: zs('Pb')[0], kind: 'active', name: 'Flare shield I' },
} as const satisfies Record<string, Shield>;
export type ShieldId = keyof typeof SHIELDS;
export const SHIELD_IDS = Object.keys(SHIELDS) as ShieldId[];
export const SHIELD_HOLD_MS = 60_000;
/** The stars are measured through it, so the charts wait for this part. */
export const CHARTS_PART = 'telescope' satisfies PaidPartId;

interface Drive {
	/** Flight time per light-year, in milliseconds. */
	msPerLy: number;
	name: string;
	/** Farthest distance from the star the ship is parked at of a star it can head for, in light-years. */
	reach: number;
	title: string;
}

export const FIRST_FLIGHT_MS = 6 * 3_600_000;
/** A jump back to a home system takes this long whatever the distance, the route is already known. */
export const HOP_MS = 45_000;

/**
 * The leaderboard audit reads these values: once released the reach never goes down and a flight time never goes up without that audit
 * keeping the old value. `msPerLy` is scaled on Tau Ceti so the 6 hours of the first flight are exact.
 */
const DRIVES = {
	orion: { msPerLy: FIRST_FLIGHT_MS / STARS_BY_ID.tau_ceti.distance, name: 'Orion', reach: 12, title: 'Nuclear pulse drive' },
} as const satisfies Record<string, Drive>;
export const DRIVE = DRIVES.orion;

/** `homes` are the systems the ship already knows the way to. */
export const flightMs = (from: string, to: string, homes: readonly string[]) => (homes.includes(to) ? HOP_MS : Math.round(DRIVE.msPerLy * starDistance(from, to)));

/**
 * The charted stars of a supported kind linked to Sol by a chain of such stars, each hop within `DRIVE.reach`, in catalogue order. A save
 * can't replay where the ship has been, so a colony or a parked location is valid when it lies inside this set. The reach never goes down,
 * or the set shrinks and refuses honest saves.
 */
export const frontier = (charts: readonly string[], kinds: readonly StarKind[]): string[] => {
	const open = NEARBY_STARS.filter(star => star.id !== 'sol' && charts.includes(star.id) && kinds.includes(star.kind));
	const linked = ['sol'];
	for (const from of linked) for (const { id } of open) if (!linked.includes(id) && starDistance(from, id) <= DRIVE.reach) linked.push(id);
	return open.map(({ id }) => id).filter(id => linked.includes(id));
};

/** Colonists paid once when the last piece of a colony is ready. */
export const COLONY_COLONISTS = 100;
/**
 * The pieces of a colony in build order, each paid in Starlight once the one before is ready. The signals of the system open with the station.
 * A save stores the paid pieces by position, so the list never reorders, and a new piece needs a migration of `settled`: without it
 * settled colonies reopen and pay their Colonists again.
 * The four prices total 2.5e16 Starlight, the same for every colony. A balanced run measured over 30 days builds one in 22 to 38 hours, so
 * the three colonies a ship reaches are founded at 434 h, 477 h and 511 h and all done at 534 h, and the next one is a choice of where the
 * Starlight goes.
 */
export const COLONY_PIECES = [
	{ id: 'station', name: 'Orbital station', price: { amount: 2.5e15, currency: CurrenciesTypes.STARLIGHT } },
	{ id: 'pad', name: 'Landing pad', price: { amount: 5e15, currency: CurrenciesTypes.STARLIGHT } },
	{ id: 'habitat', name: 'Habitat dome', price: { amount: 7.5e15, currency: CurrenciesTypes.STARLIGHT } },
	{ id: 'mast', name: 'Comms mast', price: { amount: 1e16, currency: CurrenciesTypes.STARLIGHT } },
] as const satisfies readonly { id: string; name: string; price: Price }[];
/** The audit keeps its own floor for a piece time (`PIECE_MS_FLOOR`), so a change here doesn't move what it accepts. */
export const COLONY_PIECE_MS = 5 * 60_000;
/**
 * The shortest trip. The leaderboard audit reads the live value to bound how fast a system is surveyed, so it never goes up: a higher
 * value refuses saves surveyed at the old speed.
 */
export const MOON_TRIP_MS = 60_000;
export const TRIP_MAX_MS = 15 * 60_000;
/** How long the press that surveys a body is held. It only paces the gesture: the audit bounds surveys by the trips. */
export const SURVEY_HOLD_MS = 3_000;
const TRIP_BASE_MS = 2 * 60_000;
const TRIP_MS_PER_AU = 60_000;

/**
 * Bodies of one planet and its moons (or sibling moons) share a group and trip in `MOON_TRIP_MS`. Every other body is a group of its own at
 * its AU, a belt, an asteroid or a comet (at its semi-major axis) included, since they orbit the star. Other trips grow with the radial gap
 * between the two groups' orbits, never with `phase`, so a trip doesn't depend on the clock and `MOON_TRIP_MS` is its minimum.
 */
export const tripMs = ({ bodies }: GeneratedSystem, from: number, to: number) => {
	const group = (index: number) => bodies[index].parent ?? index;
	if (group(from) === group(to)) return MOON_TRIP_MS;
	const au = (index: number) => bodies[group(index)].orbit.distance;
	return Math.min(TRIP_MAX_MS, Math.round(TRIP_BASE_MS + TRIP_MS_PER_AU * Math.abs(au(from) - au(to))));
};

/** One turn of a scanner beam. The audit reads the live value, so it never goes up: a higher one refuses saves surveyed at the old speed. */
export const SWEEP_MS = 120_000;

/** Beam angle in radians, growing like the bodies' orbits. */
export const beamAngle = (start: number, now: number) => TURN * wrap((now - start) / SWEEP_MS, 1);

/** Detection: the beam meets the bearing the body had at `start`, wherever the body goes while the beam turns. */
export const firstCrossing = (system: GeneratedSystem, index: number, start: number) => start + (SWEEP_MS * bearingAt(system, index, start)) / TURN;

/** Location: the next crossing, one turn later. */
export const nextCrossing = (system: GeneratedSystem, index: number, start: number) => firstCrossing(system, index, start) + SWEEP_MS;

/** Share of the flight covered at `now`, from 0 to 1. */
export const flightProgress = ({ arrivesAt, departedAt }: GalaxyFlight, now: number) =>
	arrivesAt > departedAt ? Math.min(Math.max((now - departedAt) / (arrivesAt - departedAt), 0), 1) : 1;

/** Milliseconds left at `now`, never more than the whole flight so a clock set back doesn't stretch it. */
export const flightLeft = ({ arrivesAt, departedAt }: GalaxyFlight, now: number) => Math.max(0, Math.min(arrivesAt - now, arrivesAt - departedAt));

/** A duration at the grain a player plans around, in the units of `formatDuration` without seconds above a minute: `6h 00m`, `59m`, `45s`. */
export const flightLabel = (ms: number) => {
	if (ms >= 3_600_000) return `${Math.floor(ms / 3_600_000)}h ${String(Math.floor((ms % 3_600_000) / 60_000)).padStart(2, '0')}m`;
	return ms >= 60_000 ? `${Math.floor(ms / 60_000)}m` : `${Math.floor(ms / 1000)}s`;
};

/**
 * Each price is about a day of its currency's income at the hour a balanced run identifies the part's elements, so the elements pace the
 * ship and a price only delays a part for a player who spends everything elsewhere. Starlight parts stay under half a day each on average
 * because Starlight also pays the studies. Decay Events only flow once Uranium is identified, so they only pay the last part.
 */
export const PAID_PARTS: Record<PaidPartId, PaidPart> = {
	antenna: { elements: zs('Au'), name: 'High-gain antenna', price: { amount: 40e9, currency: CurrenciesTypes.BLUE_LIGHT } },
	battery: { elements: zs('Li'), name: 'Battery bank', price: { amount: 5e9, currency: CurrenciesTypes.BLUE_LIGHT } },
	cabin: { elements: zs('Fe Ni'), name: 'Crew module', price: { amount: 3e15, currency: CurrenciesTypes.STARLIGHT } },
	clock: { elements: zs('Cs'), name: 'Atomic clock', price: { amount: 50e9, currency: CurrenciesTypes.RED_LIGHT } },
	computer: { elements: zs('Si'), name: 'Flight computer', price: { amount: 6e9, currency: CurrenciesTypes.RED_LIGHT } },
	life: { elements: zs('C N O'), name: 'Life support', price: { amount: 1.5e9, currency: CurrenciesTypes.GREEN_LIGHT } },
	plate: { elements: zs('W'), name: 'Pusher plate', price: { amount: 6e15, currency: CurrenciesTypes.STARLIGHT } },
	pulse: { elements: zs('U'), name: 'Pulse units', price: { amount: 1e6, currency: CurrenciesTypes.DECAY_EVENTS } },
	radiators: { elements: zs('Cu Ag'), name: 'Radiators', price: { amount: 4e15, currency: CurrenciesTypes.STARLIGHT } },
	rods: { elements: zs('Gd Hf'), name: 'Control rods', price: { amount: 30e9, currency: CurrenciesTypes.GREEN_LIGHT } },
	rtg: { elements: zs('Po'), name: 'RTG power', price: { amount: 25e9, currency: CurrenciesTypes.BLUE_LIGHT } },
	shadow: { elements: zs('Pb'), name: 'Shadow shield', price: { amount: 120e9, currency: CurrenciesTypes.RED_LIGHT } },
	shield: { elements: zs('B'), name: 'Neutron shield', price: { amount: 8e9, currency: CurrenciesTypes.GREEN_LIGHT } },
	telescope: { elements: zs('Be'), name: 'Telescope', price: { amount: 20e9, currency: CurrenciesTypes.RED_LIGHT } },
	thrusters: { elements: zs('Xe'), name: 'Ion thrusters', price: { amount: 15e9, currency: CurrenciesTypes.BLUE_LIGHT } },
	truss: { elements: zs('Al Ti'), name: 'Truss', price: { amount: 1.5e15, currency: CurrenciesTypes.STARLIGHT } },
};

export const PAID_PART_IDS = PART_IDS.filter((id): id is PaidPartId => id !== 'charts');

/** The shipyard opens with the elements of the truss, the part every other one hangs on. */
export const SHIPYARD_ELEMENTS = PAID_PARTS.truss.elements;
