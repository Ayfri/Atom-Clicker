import type { NearbyStar } from '#data/stars.js';
import { EARTH_YEAR, type Orbit, orbitPoint, sceneTime, trueAnomaly, TURN, wrap } from '#helpers/kepler.js';
import { createRandom, fnv1a } from '#helpers/random.js';
import type { EffectStat } from '#lib/types/game.js';

export type WorldArchetype = 'desert' | 'gas' | 'ice' | 'lava' | 'ocean' | 'rocky';

/** Belts, their notable asteroids and comets orbit the star like planets, a moon circles a giant. */
export type BodyKind = 'asteroid' | 'belt' | 'comet' | 'moon' | 'planet';

/** Read-only because the memo shares every object with all callers. */
export interface GeneratedBody {
	readonly archetype: WorldArchetype;
	/** Fixed per body, `amount` is never touched by the rarity roll. */
	readonly boost: { readonly amount: number; readonly stat: EffectStat };
	readonly colonists: number;
	/** Lies past the last planet (outer belt, its dwarf, comets). See `passOf` for who hears it. */
	readonly deep: boolean;
	readonly id: string;
	readonly index: number;
	readonly kind: BodyKind;
	readonly name: string;
	/** AU and days around the parent (a giant) or the star, `phase` a fraction of the orbit in [0, 1). A belt sits at the middle of its range. */
	readonly orbit: { readonly distance: number; readonly eccentricity: number; readonly period: number; readonly phase: number };
	/** Index of the giant a moon circles, null for anything that orbits the star. */
	readonly parent: number | null;
	/** In Earth radii. */
	readonly radius: number;
	/** The belt of an asteroid, the giant of a moon, null for the rest. Names only, the scanner opens bodies. */
	readonly revealedBy: number | null;
	/** Feeds the visuals of the body, so they never need an extra draw on the system stream. */
	readonly seed: number;
	/** Per second, raw (not in millions). */
	readonly starlight: number;
}

export interface GeneratedSystem {
	readonly bodies: readonly GeneratedBody[];
	/** Index of the body the first colony settles. */
	readonly colony: number;
	readonly star: NearbyStar;
}

interface Draft {
	archetype: WorldArchetype;
	distance: number;
	eccentricity: number;
	name: string;
	parent: number | null;
	period: number;
	radius: number;
}

interface Planet extends Draft {
	/** Published by the catalogue, not generated. */
	known: boolean;
	/** In Earth masses. */
	mass: number;
}

/** What a draft becomes besides its orbit and look. */
interface Role {
	deep: boolean;
	kind: BodyKind;
	revealedBy: number | null;
}

/** The list never grows or reorders: the offset draw and the modulo index into it, so any change moves every body's stat. */
export const BOOST_STATS: readonly EffectStat[] = [
	'click',
	'generator',
	'xp_gain',
	'power_up_duration',
	'electron_gain',
	'proton_gain',
	'photon_value',
	'stability_capacity',
];

export const PLANET_COUNT = 4;
/** A generated planet keeps this ratio from every other planet. */
export const SPACING = 1.35;

/**
 * Boost per level, Colonists, and Starlight per second in millions, of a body at rarity 1. A balanced run measured over 30 days goes from 93
 * billion Starlight per second before the first colony to 1.2 trillion at day 30 (about 12.5 times), and a study costs a share of its body's
 * Starlight, so scaling these also scales the studies and the payback stays the same.
 * A study level adds `amount` of boost and costs a share of the Starlight, so the Starlight per unit of boost sets what a boost costs: a
 * rocky planet's 300 for 0.02 is 15 000. A belt, asteroid and comet keep that ratio (150 for 0.01, 75 for 0.005), so a small body's study is
 * never a cheaper way to the same boost than a planet's. A moon sits below it at 12 500, as it always has.
 */
const VALUES: Record<WorldArchetype | Exclude<BodyKind, 'planet'>, { amount: number; colonists: number; starlight: number }> = {
	asteroid: { amount: 0.005, colonists: 6, starlight: 75 },
	belt: { amount: 0.01, colonists: 12, starlight: 150 },
	comet: { amount: 0.005, colonists: 8, starlight: 75 },
	desert: { amount: 0.02, colonists: 30, starlight: 300 },
	gas: { amount: 0.02, colonists: 60, starlight: 550 },
	ice: { amount: 0.02, colonists: 40, starlight: 375 },
	lava: { amount: 0.02, colonists: 30, starlight: 300 },
	moon: { amount: 0.02, colonists: 15, starlight: 250 },
	ocean: { amount: 0.02, colonists: 40, starlight: 375 },
	rocky: { amount: 0.02, colonists: 30, starlight: 300 },
};

const ROMAN = ['I', 'II'];
export const AU_PER_EARTH_RADIUS = 4.2635e-5;
const SOLAR_MASSES_PER_EARTH_MASS = 3.003e-6;
/** In Earth masses, the mass of a generated giant. */
const GIANT_MASS = 100;
const GAS_MASS = 10;
const SOLAR_TEMPERATURE = 5772;

/** A belt spans from its middle divided by this to its middle times it. */
export const BELT_SPREAD = 1.2;
/** In Earth radii, the rock a belt is drawn as. */
const BELT_RADIUS = 0.05;
/** Two neighbouring planets inside the ice line this far apart (ratio of their distances) leave room for an inner belt. */
const INNER_GAP = 2;
/** First and second syllables of the names of asteroids and comets. */
const FIRST_SYLLABLES = ['Ar', 'Be', 'Ca', 'Da', 'El', 'Fa', 'Ga', 'He', 'Il', 'Ka', 'Lu', 'Ma', 'No', 'Or', 'Pa', 'Ra', 'Se', 'Ta', 'Va', 'Ze'];
const LAST_SYLLABLES = ['dun', 'kos', 'lis', 'mar', 'nor', 'pho', 'ris', 'sa', 'tor', 'vik', 'wen', 'yra'];
/** A comet's perihelion stays this many times the root of the star's luminosity out, its aphelion inside the outer belt. */
export const COMET_PERIHELION = 0.3;

const orbitalPeriod = (distance: number, mass: number) => 365.25 * Math.sqrt((distance * distance * distance) / mass);

/** Generated planets continue the lettering of the known ones by orbit order, `planets` is sorted by distance. */
const namePlanets = (star: NearbyStar, planets: readonly Planet[]) => {
	const letter = (name: string) => name.charCodeAt(name.length - 1);
	const anchor = planets
		.filter(planet => planet.known && /[\sA-Z][a-z]$/.test(planet.name))
		.sort((a, b) => letter(b.name) - letter(a.name))[0];
	const prefix = anchor ? anchor.name.slice(0, -1) : `${star.name} `;
	let code = anchor ? letter(anchor.name) : 'a'.charCodeAt(0);
	for (const planet of planets) if (!planet.known) planet.name = prefix + String.fromCharCode(++code);
};

/** The known planet nearest the habitable zone, else the largest moon of a known planet, else the generated planet nearest it. */
const colonyOf = (planets: readonly Planet[], bodies: readonly GeneratedBody[], root: number) => {
	const center = 1.3 * root;
	const gap = (index: number) => Math.max(planets[index].distance / center, center / planets[index].distance);
	const nearest = (indices: number[]) => indices.sort((a, b) => gap(a) - gap(b))[0];
	const rocky = planets.flatMap((planet, index) => (planet.archetype === 'gas' ? [] : [index]));
	const largestMoon = bodies
		.filter(body => body.parent !== null && planets[body.parent].known)
		.sort((a, b) => b.radius - a.radius)[0];
	return nearest(rocky.filter(index => planets[index].known)) ?? largestMoon?.index ?? nearest(rocky)!;
};

const systems = new Map<string, GeneratedSystem>();

/**
 * A published system is frozen: saves store body indices and the server regenerates the system to check them, so a change that breaks the
 * frozen test needs a generator version per star, never a rewrite.
 * Decisions use only + - * / and Math.sqrt, which every engine rounds the same, so the browser and the server build the same bodies,
 * Math.cbrt only sizes radii.
 * Later visual randomness comes from each body's `seed`, never from extra draws on this stream, which would move every body after it.
 *
 * A system has `max(PLANET_COUNT, known planets)` planets: every known planet is kept, a giant is forced only when no known planet is gas
 * and fewer than `PLANET_COUNT` are known, and the inner ladder fills the rest. Moons orbit giants only.
 *
 * Draw order: the boost offset, the known planets (archetype in the ocean or rocky band, then the radius of a giant), the generated giant
 * (distance, radius), the inner ladder (step, then mass, archetype in that band, eccentricity per kept rung), the moons of each giant
 * (count, first distance, then per moon the spread when it is not the first, radius, archetype) and last per body in final order
 * (rarity, seed, phase).
 *
 * The belts, asteroids and comets (`minorBodies`) follow the moons from a second stream, so every planet and moon keeps its index, id and
 * look whatever is added after them.
 */
export const generateSystem = (star: NearbyStar): GeneratedSystem => {
	const cached = systems.get(star.id);
	if (cached) return cached;
	const system = build(star);
	systems.set(star.id, system);
	return system;
};

/** Luminosity in solar units, from radius and temperature, or from the mass for the one star without a temperature. Only + - * / so every engine agrees. */
export const luminosityOf = (star: NearbyStar) => {
	const temperature = (star.temperature ?? 0) / SOLAR_TEMPERATURE;
	return star.temperature === undefined
		? star.mass * star.mass * star.mass * star.mass
		: star.radius * star.radius * temperature * temperature * temperature * temperature;
};

/** Inclination range in degrees against the ecliptic, or the planet's equator for a moon: flat planets and moons, steep comets. */
export const INCLINATION_DEGREES = { asteroid: [0, 8], belt: [0, 5], comet: [5, 25], moon: [0, 3], planet: [0, 4] } as const satisfies Record<BodyKind, readonly [number, number]>;

/**
 * Perihelion (0 for a moon), inclination and node of a body's orbit, drawn from `createRandom(seed + 1)` between the look's own draws
 * (3 for pole and spin after the perihelion of a star-orbiting body). The audit times surveys with these, so the draws never move.
 */
export const orbitAnglesOf = ({ parent, kind, seed }: GeneratedBody) => {
	const random = createRandom(seed + 1);
	const perihelion = parent === null ? random() * TURN : 0;
	if (parent === null) for (let skipped = 0; skipped < 3; skipped++) random();
	const [low, high] = INCLINATION_DEGREES[kind];
	return { inclination: (low + (high - low) * random()) * (Math.PI / 180), node: random() * TURN, perihelion };
};

const spot = {
	set(x: number, y: number, z: number) {
		this.x = x;
		this.y = y;
		this.z = z;
		return this;
	},
	x: 0,
	y: 0,
	z: 0,
};

/**
 * Angle in [0, 2π) of the body (its giant for a moon) around its star at wall time `at` (ms), counterclockwise from the +x axis. Places the
 * body like `Body.place` at scene pace 1. A scene in realistic mode or fast-forwarded for the sky runs another pace, so only a located body is
 * drawn where the scene has it, sweeps and streaks keep this bearing.
 */
export function bearingAt({ bodies }: GeneratedSystem, index: number, at: number) {
	const body = bodies[index];
	const star = body.parent === null ? body : bodies[body.parent];
	const orbit: Orbit = {
		distance: 1,
		eccentricity: star.orbit.eccentricity,
		...orbitAnglesOf(star),
		period: (EARTH_YEAR * star.orbit.period) / 365.25,
		phase: star.orbit.phase * TURN,
	};
	const { x, z } = orbitPoint(orbit, trueAnomaly(orbit, orbit.phase + (sceneTime(at, 1) / orbit.period) * TURN), spot);
	return wrap(Math.atan2(-z, x), TURN);
}

/** The scanner sweep that hears a body: 1 (station) for planets and the inner belt, 2 (Comms mast) for the fainter rest. */
export const passOf = ({ deep, kind }: Pick<GeneratedBody, 'deep' | 'kind'>): 1 | 2 => (kind === 'planet' || (kind === 'belt' && !deep) ? 1 : 2);

const bodyFrom = (star: NearbyStar, offset: number, random: () => number, index: number, draft: Draft, { deep, kind, revealedBy }: Role): GeneratedBody => {
	const rarity = 1 + 0.5 * random();
	const seed = (random() * 4294967296) >>> 0;
	const phase = random();
	const values = VALUES[kind === 'planet' ? draft.archetype : kind];
	return {
		archetype: draft.archetype,
		boost: { amount: values.amount, stat: BOOST_STATS[(offset + index) % BOOST_STATS.length] },
		colonists: Math.round(values.colonists * rarity),
		deep,
		id: `${star.id}:${index}`,
		index,
		kind,
		name: draft.name,
		orbit: { distance: draft.distance, eccentricity: draft.eccentricity, period: draft.period, phase },
		parent: draft.parent,
		radius: draft.radius,
		revealedBy,
		seed,
		starlight: Math.round(values.starlight * rarity) * 1e6,
	};
};

/**
 * What lies between and past the planets, appended after the moons from its own stream (`${star.id}:minor`), so it never moves a body
 * the main stream built. All of it orbits the star:
 * - An inner belt where two neighbouring planets inside the ice line (the last rocky one and the first giant count) are at least `INNER_GAP`
 *   apart, the outermost such gap like the Solar System's, at the geometric mean of their distances, with 1 or 2 asteroids its survey opens.
 * - An outer belt at 1.35 to 1.6 times the last planet, with a dwarf its survey opens. It and the dwarf are deep.
 * - 1 or 2 deep comets on eccentric orbits, whose semi-major axis is between 0.6 times the last planet and the outer belt's middle, kept
 *   out of the star and inside the outer belt's edge.
 *
 * Draw order: the inner belt's asteroid count, per asteroid (name, distance, radius, eccentricity), the outer belt's distance, its dwarf
 * (name, distance, radius, eccentricity), the comet count, per comet (name, eccentricity, semi-major axis, radius) and last per body in
 * final order (rarity, seed, phase).
 */
const minorBodies = (star: NearbyStar, planets: readonly Planet[], first: number, offset: number, root: number, iceLine: number): GeneratedBody[] => {
	const random = createRandom(fnv1a(`${star.id}:minor`));
	const minors: { draft: Draft; role: Role }[] = [];
	const names = new Set<string>();
	const nameOf = () => {
		let name: string;
		do name = FIRST_SYLLABLES[Math.floor(FIRST_SYLLABLES.length * random())] + LAST_SYLLABLES[Math.floor(LAST_SYLLABLES.length * random())];
		while (names.has(name));
		names.add(name);
		return name;
	};
	const add = (name: string, distance: number, eccentricity: number, radius: number, archetype: WorldArchetype, role: Role) =>
		minors.push({ draft: { archetype, distance, eccentricity, name, parent: null, period: orbitalPeriod(distance, star.mass), radius }, role }) - 1 + first;
	const within = (middle: number) => middle / BELT_SPREAD + (middle * BELT_SPREAD - middle / BELT_SPREAD) * random();
	const belt = (label: string, middle: number, archetype: WorldArchetype, deep: boolean, rocks: number, radius: number, span: number) => {
		const revealedBy = add(`${star.name} ${label} belt`, middle, 0, BELT_RADIUS, archetype, { deep, kind: 'belt', revealedBy: null });
		for (let i = 0; i < rocks; i++) {
			const name = nameOf();
			const distance = within(middle);
			const rock = radius + span * random();
			const roll = random();
			add(name, distance, 0.1 * roll * roll, rock, archetype, { deep, kind: 'asteroid', revealedBy });
		}
	};

	const ratio = (i: number) => planets[i + 1].distance / planets[i].distance;
	const inner = planets
		.slice(0, -1)
		.flatMap((planet, i) => (planet.distance < iceLine && ratio(i) >= INNER_GAP ? [i] : []))
		.at(-1);
	if (inner !== undefined) belt('inner', Math.sqrt(planets[inner].distance * planets[inner + 1].distance), 'rocky', false, 1 + Math.floor(2 * random()), 0.03, 0.05);

	const last = planets.at(-1)!.distance;
	const middle = last * (1.35 + 0.25 * random());
	belt('outer', middle, 'ice', true, 1, 0.1, 0.08);

	const edge = middle * BELT_SPREAD;
	for (let i = 1 + Math.floor(2 * random()); i > 0; i--) {
		const name = nameOf();
		const eccentricity = 0.5 + 0.25 * random();
		const low = Math.max(0.6 * last, (COMET_PERIHELION * root) / (1 - eccentricity));
		const high = Math.min(middle, edge / (1 + eccentricity));
		const distance = low + (high - low) * random();
		add(`P/${name}`, distance, eccentricity, 0.03 + 0.03 * random(), 'ice', { deep: true, kind: 'comet', revealedBy: null });
	}

	return minors.map(({ draft, role }, i) => bodyFrom(star, offset, random, first + i, draft, role));
};

const build = (star: NearbyStar): GeneratedSystem => {
	const random = createRandom(fnv1a(star.id));
	const offset = Math.floor(random() * BOOST_STATS.length);

	const root = Math.sqrt(luminosityOf(star));
	const iceLine = 2.7 * root;

	/** A planet past the ice line or heavy enough is a giant, so `ice` only exists on moons. */
	const archetypeAt = (distance: number, mass: number): WorldArchetype => {
		if (distance >= iceLine || mass >= GAS_MASS) return 'gas';
		const x = distance / root;
		if (x < 0.3) return 'lava';
		if (x < 0.99) return 'desert';
		if (x < 1.7) return random() < 0.5 ? 'ocean' : 'rocky';
		return 'rocky';
	};
	const giantRadius = () => 11.2 * (0.9 + 0.2 * random());
	const taken = (distance: number) => planets.some(planet => distance >= planet.distance / SPACING && distance <= planet.distance * SPACING);

	const planets: Planet[] = [];
	for (const known of star.planets) {
		const archetype = archetypeAt(known.distance, known.mass);
		planets.push({
			archetype,
			distance: known.distance,
			eccentricity: 0,
			known: true,
			mass: known.mass,
			name: known.name,
			parent: null,
			period: known.period,
			radius: archetype === 'gas' ? giantRadius() : Math.cbrt(known.mass),
		});
	}

	if (planets.length < PLANET_COUNT && !planets.some(planet => planet.archetype === 'gas')) {
		let distance = iceLine * (1.5 + random());
		while (taken(distance)) distance *= SPACING;
		planets.push({
			archetype: 'gas',
			distance,
			eccentricity: 0,
			known: false,
			mass: GIANT_MASS,
			name: '',
			parent: null,
			period: orbitalPeriod(distance, star.mass),
			radius: giantRadius(),
		});
	}

	for (let distance = iceLine; planets.length < PLANET_COUNT; ) {
		distance /= 1.5 + 0.5 * random();
		if (distance < 0.1 * root) break;
		if (taken(distance)) continue;
		const mass = 0.3 + 2.7 * random();
		const archetype = archetypeAt(distance, mass);
		const eccentricityRoll = random();
		planets.push({
			archetype,
			distance,
			eccentricity: 0.1 * eccentricityRoll * eccentricityRoll,
			known: false,
			mass,
			name: '',
			parent: null,
			period: orbitalPeriod(distance, star.mass),
			radius: Math.cbrt(mass),
		});
	}
	planets.sort((a, b) => a.distance - b.distance);

	namePlanets(star, planets);

	const moons: (Draft & { parent: number })[] = [];
	planets.forEach((planet, parent) => {
		if (planet.archetype !== 'gas') return;
		const count = 1 + Math.floor(2 * random());
		let ratio = 6 + 4 * random();
		for (let j = 0; j < count; j++) {
			if (j > 0) ratio *= 1.6 + 0.6 * random();
			const radius = 0.25 + 0.2 * random();
			const roll = random();
			const distance = ratio * planet.radius * AU_PER_EARTH_RADIUS;
			moons.push({
				archetype: roll < 0.5 ? 'ice' : roll < 0.7 ? 'rocky' : roll < 0.85 ? 'lava' : 'ocean',
				distance,
				eccentricity: 0,
				name: `${planet.name} ${ROMAN[j]}`,
				parent,
				period: orbitalPeriod(distance, planet.mass * SOLAR_MASSES_PER_EARTH_MASS),
				radius,
			});
		}
	});

	const drafts: Draft[] = [...planets, ...moons];
	const bodies = drafts.map((draft, index) =>
		bodyFrom(star, offset, random, index, draft, draft.parent === null ? { deep: false, kind: 'planet', revealedBy: null } : { deep: false, kind: 'moon', revealedBy: draft.parent }),
	);

	return { bodies: [...bodies, ...minorBodies(star, planets, bodies.length, offset, root, iceLine)], colony: colonyOf(planets, bodies, root), star };
};
