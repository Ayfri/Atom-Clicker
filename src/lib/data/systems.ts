import type { NearbyStar } from '#data/stars.js';
import { createRandom, fnv1a } from '#helpers/random.js';
import type { EffectStat } from '#lib/types/game.js';

export type WorldArchetype = 'desert' | 'gas' | 'ice' | 'lava' | 'ocean' | 'rocky';

/** Read-only because the memo shares every object with all callers. */
export interface GeneratedBody {
	readonly archetype: WorldArchetype;
	/** Fixed per body, `amount` is never touched by the rarity roll. */
	readonly boost: { readonly amount: number; readonly stat: EffectStat };
	readonly colonists: number;
	readonly id: string;
	readonly index: number;
	readonly name: string;
	/** AU and days around the parent (star or planet), `phase` a fraction of the orbit in [0, 1). */
	readonly orbit: { readonly distance: number; readonly eccentricity: number; readonly period: number; readonly phase: number };
	/** Index of the planet a moon circles, null for a planet. */
	readonly parent: number | null;
	/** In Earth radii. */
	readonly radius: number;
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
 * Colonists, and Starlight per second in millions, of a body at rarity 1. A balanced run measured over 30 days goes from 93 billion
 * Starlight per second before the first colony to 1.2 trillion at day 30 (about 12.5 times), and a study costs a share of its body's
 * Starlight, so scaling these also scales the studies and the payback stays the same.
 */
const VALUES: Record<WorldArchetype | 'moon', { colonists: number; starlight: number }> = {
	desert: { colonists: 30, starlight: 300 },
	gas: { colonists: 60, starlight: 550 },
	ice: { colonists: 40, starlight: 375 },
	lava: { colonists: 30, starlight: 300 },
	moon: { colonists: 15, starlight: 250 },
	ocean: { colonists: 40, starlight: 375 },
	rocky: { colonists: 30, starlight: 300 },
};

const ROMAN = ['I', 'II'];
export const AU_PER_EARTH_RADIUS = 4.2635e-5;
const SOLAR_MASSES_PER_EARTH_MASS = 3.003e-6;
/** In Earth masses, the mass of a generated giant. */
const GIANT_MASS = 100;
const GAS_MASS = 10;
const SOLAR_TEMPERATURE = 5772;
const BOOST_AMOUNT = 0.02;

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
	const bodies = drafts.map((draft, index): GeneratedBody => {
		const rarity = 1 + 0.5 * random();
		const seed = (random() * 4294967296) >>> 0;
		const phase = random();
		const values = VALUES[draft.parent === null ? draft.archetype : 'moon'];
		return {
			archetype: draft.archetype,
			boost: { amount: BOOST_AMOUNT, stat: BOOST_STATS[(offset + index) % BOOST_STATS.length] },
			colonists: Math.round(values.colonists * rarity),
			id: `${star.id}:${index}`,
			index,
			name: draft.name,
			orbit: { distance: draft.distance, eccentricity: draft.eccentricity, period: draft.period, phase },
			parent: draft.parent,
			radius: draft.radius,
			seed,
			starlight: Math.round(values.starlight * rarity) * 1e6,
		};
	});

	return { bodies, colony: colonyOf(planets, bodies, root), star };
};
