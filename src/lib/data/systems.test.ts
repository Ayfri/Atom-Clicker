import { describe, expect, test } from 'bun:test';
import { STAT_LABELS } from '#data/elements.js';
import { type NearbyStar, NEARBY_STARS, SOL, STARS_BY_ID } from '#data/stars.js';
import { BOOST_STATS, generateSystem, PLANET_COUNT, SPACING, type WorldArchetype } from '#data/systems.js';
import type { EffectStat } from '#lib/types/game.js';

/** Archetype, parent, Colonists, Starlight, boost stat, boost amount, name, seed, orbit phase, orbit distance. Radius is left out: Math.cbrt is not exact everywhere. */
type FrozenBody = [WorldArchetype, number | null, number, number, EffectStat, number, string, number, number, number];

const STARS = NEARBY_STARS.filter(star => star !== SOL);
const WORLDS = ['epsilon_eridani', 'epsilon_indi', 'tau_ceti'].map(id => generateSystem(STARS_BY_ID[id]));
const [ERIDANI, INDI, CETI] = WORLDS;

const KNOWN_ARCHETYPES: Record<string, WorldArchetype> = {
	'Epsilon Eridani b': 'gas',
	'Epsilon Indi Ab': 'gas',
	'Tau Ceti f': 'rocky',
	'Tau Ceti g': 'lava',
	'Tau Ceti h': 'desert',
};

/** Hill radius in AU, with the planet's mass in Earth masses and the star's in solar masses. */
const hill = (distance: number, mass: number, starMass: number) => distance * Math.cbrt((mass * 3.003e-6) / (3 * starMass));

/** A star shaped like Tau Ceti whose `count` known planets are all rocky and inside the ice line. */
const crowded = (count: number): NearbyStar => ({
	...STARS_BY_ID.tau_ceti,
	id: `crowded_${count}`,
	planets: [0.1, 0.2, 0.4, 0.8, 1.4].slice(0, count).map((distance, i) => ({ distance, mass: 1, name: `Crowded ${'bcdef'[i]}`, period: 10 * (i + 1) })),
});

describe('known planets', () => {
	test('appear once with the catalogue orbit and the expected archetype', () => {
		for (const world of WORLDS) {
			for (const known of world.star.planets) {
				const matches = world.bodies.filter(body => body.name === known.name);
				expect(matches).toHaveLength(1);
				expect(matches[0].orbit.distance).toBe(known.distance);
				expect(matches[0].orbit.period).toBe(known.period);
				expect(matches[0].parent).toBeNull();
				expect(matches[0].archetype).toBe(KNOWN_ARCHETYPES[known.name]);
			}
		}
	});

	test.each([4, 5])('%d known rocky planets are all kept and no giant is forced', count => {
		const world = generateSystem(crowded(count));
		expect(world.bodies.map(body => body.name)).toEqual(world.star.planets.map(planet => planet.name));
		expect(world.bodies.every(body => body.parent === null && body.archetype !== 'gas')).toBe(true);
		expect(world.bodies[world.colony].name).toBe('Crowded e');
	});
});

describe('catalogue contract', () => {
	test.each(STARS.map(star => [star.id, generateSystem(star)] as const))('%s', (id, world) => {
		const { bodies } = world;
		const planetCount = Math.max(PLANET_COUNT, world.star.planets.length);

		const planets = bodies.slice(0, planetCount);
		expect(planets.every(body => body.parent === null)).toBe(true);
		expect(planets.map(body => body.orbit.distance)).toEqual(planets.map(body => body.orbit.distance).sort((a, b) => a - b));

		const moons = bodies.slice(planetCount);
		moons.forEach((moon, i) => {
			expect(moon.parent).not.toBeNull();
			expect(moon.parent!).toBeLessThan(planetCount);
			expect(bodies[moon.parent!].archetype).toBe('gas');
			const previous = moons[i - 1];
			if (!previous) return;
			expect(moon.parent!).toBeGreaterThanOrEqual(previous.parent!);
			if (previous.parent === moon.parent) expect(moon.orbit.distance).toBeGreaterThan(previous.orbit.distance);
		});
		for (const giant of planets.filter(body => body.archetype === 'gas')) {
			expect(moons.filter(moon => moon.parent === giant.index).length).toBeGreaterThanOrEqual(1);
			expect(moons.filter(moon => moon.parent === giant.index).length).toBeLessThanOrEqual(2);
		}

		const stats = bodies.map(body => body.boost.stat);
		expect(new Set(stats).size).toBe(stats.length);
		bodies.forEach((body, index) => {
			expect(body.id).toBe(`${id}:${index}`);
			expect(body.index).toBe(index);
			expect(Number.isInteger(body.colonists) && body.colonists > 0).toBe(true);
			expect(BOOST_STATS).toContain(body.boost.stat);
			expect(body.orbit.phase).toBeGreaterThanOrEqual(0);
			expect(body.orbit.phase).toBeLessThan(1);
		});

		expect(world.colony).toBeGreaterThanOrEqual(0);
		expect(world.colony).toBeLessThan(bodies.length);
		expect(bodies[world.colony].archetype).not.toBe('gas');
	});

	test('generated planets keep clear of the known ones', () => {
		for (const world of WORLDS) {
			const known = world.star.planets;
			for (const planet of world.bodies.slice(0, PLANET_COUNT)) {
				if (known.some(entry => entry.name === planet.name)) continue;
				const mass = planet.archetype === 'gas' ? 1000 : planet.radius ** 3;
				for (const entry of known) {
					const apart = Math.abs(planet.orbit.distance - entry.distance);
					const reach = hill(Math.max(planet.orbit.distance, entry.distance), Math.max(mass, entry.mass), world.star.mass);
					expect(planet.orbit.distance < entry.distance / SPACING || planet.orbit.distance > entry.distance * SPACING).toBe(true);
					expect(apart).toBeGreaterThanOrEqual(1.5 * reach);
				}
			}
		}
	});
});

describe('colony', () => {
	test('Tau Ceti settles on its known habitable-zone planet', () => {
		expect(CETI.bodies[CETI.colony].name).toBe('Tau Ceti f');
	});

	test.each([
		['Epsilon Indi', INDI],
		['Epsilon Eridani', ERIDANI],
	])('%s settles on the largest moon of its known giant', (_name, world) => {
		const giant = world.bodies.findIndex(body => body.name === world.star.planets[0].name);
		const moons = world.bodies.filter(body => body.parent === giant);
		const largest = moons.reduce((best, moon) => (moon.radius > best.radius ? moon : best));
		expect(world.bodies[world.colony]).toBe(largest);
	});
});

/** Published worlds. A written literal rather than a snapshot, so `bun test -u` cannot move them silently. */
const FROZEN: Record<string, { bodies: FrozenBody[]; colony: number }> = {
	epsilon_eridani: {
		bodies: [
			['desert', null, 36, 364000000, 'stability_capacity', 0.02, 'Epsilon Eridani c', 1635173621, 0.8908115897793323, 0.31745040226837934],
			['ocean', null, 42, 396000000, 'click', 0.02, 'Epsilon Eridani d', 2284365523, 0.9764858472626656, 0.5802758854070528],
			['rocky', null, 40, 403000000, 'generator', 0.02, 'Epsilon Eridani e', 947968379, 0.6934570465236902, 1.0025652329162345],
			['gas', null, 71, 649000000, 'xp_gain', 0.02, 'Epsilon Eridani b', 3443862315, 0.20934570138342679, 3.53],
			['ice', 3, 21, 347000000, 'power_up_duration', 0.02, 'Epsilon Eridani b I', 3042826685, 0.6140189981088042, 0.0035910333186919526],
			['rocky', 3, 22, 367000000, 'electron_gain', 0.02, 'Epsilon Eridani b II', 999567648, 0.5157077952753752, 0.007027255072774713],
		],
		colony: 5,
	},
	epsilon_indi: {
		bodies: [
			['desert', null, 33, 331000000, 'proton_gain', 0.02, 'Epsilon Indi Ac', 53590361, 0.06055752537213266, 0.2331252408196377],
			['desert', null, 44, 442000000, 'photon_value', 0.02, 'Epsilon Indi Ad', 4210008868, 0.36796887777745724, 0.4341714990013752],
			['rocky', null, 40, 398000000, 'stability_capacity', 0.02, 'Epsilon Indi Ae', 3570177313, 0.4659866823349148, 0.7732956079812404],
			['gas', null, 81, 743000000, 'click', 0.02, 'Epsilon Indi Ab', 105217656, 0.9338836101815104, 15.76],
			['ice', 3, 16, 260000000, 'generator', 0.02, 'Epsilon Indi Ab I', 3391579835, 0.2652220642194152, 0.004810078802749048],
			['ocean', 3, 19, 315000000, 'xp_gain', 0.02, 'Epsilon Indi Ab II', 4070716035, 0.5375420567579567, 0.0086041917699333],
		],
		colony: 4,
	},
	tau_ceti: {
		bodies: [
			['lava', null, 44, 443000000, 'proton_gain', 0.02, 'Tau Ceti g', 3636780130, 0.8244542446918786, 0.133],
			['desert', null, 40, 401000000, 'photon_value', 0.02, 'Tau Ceti h', 3605915771, 0.05105799832381308, 0.243],
			['rocky', null, 42, 416000000, 'stability_capacity', 0.02, 'Tau Ceti f', 1574785744, 0.775652160635218, 1.334],
			['gas', null, 76, 698000000, 'click', 0.02, 'Tau Ceti i', 1220021064, 0.5280783923808485, 4.521374494890122],
			['lava', 3, 16, 272000000, 'generator', 0.02, 'Tau Ceti i I', 2292192519, 0.207700609927997, 0.0034069457782208157],
		],
		colony: 2,
	},
};

describe('frozen systems', () => {
	test.each(Object.entries(FROZEN))('%s', (id, frozen) => {
		const world = generateSystem(STARS_BY_ID[id]);
		const bodies = world.bodies.map(
			(body): FrozenBody => [
				body.archetype,
				body.parent,
				body.colonists,
				body.starlight,
				body.boost.stat,
				body.boost.amount,
				body.name,
				body.seed,
				body.orbit.phase,
				body.orbit.distance,
			],
		);
		expect({ bodies, colony: world.colony }).toEqual(frozen);
	});
});

test('every stat a world can boost has a label for the body card', () => {
	for (const stat of BOOST_STATS) expect(STAT_LABELS[stat], stat).toBeString();
});
