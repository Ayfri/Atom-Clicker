import { describe, expect, test } from 'bun:test';
import { bodyStudyCost } from '#data/cosmos.js';
import { STAT_LABELS } from '#data/elements.js';
import { type NearbyStar, NEARBY_STARS, SOL, STARS_BY_ID } from '#data/stars.js';
import { BELT_SPREAD, type BodyKind, BOOST_STATS, COMET_PERIHELION, generateSystem, luminosityOf, PLANET_COUNT, SPACING, type WorldArchetype } from '#data/systems.js';
import type { EffectStat } from '#lib/types/game.js';

/**
 * Archetype, kind, parent, revealed by, deep, Colonists, Starlight, boost stat, boost amount, name, seed, orbit phase, orbit distance. Radius is
 * left out: Math.cbrt is not exact everywhere.
 */
type FrozenBody = [WorldArchetype, BodyKind, number | null, number | null, boolean, number, number, EffectStat, number, string, number, number, number];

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
		const planets = world.bodies.filter(body => body.kind === 'planet');
		expect(planets.map(body => body.name)).toEqual(world.star.planets.map(planet => planet.name));
		expect(world.bodies.some(body => body.kind === 'moon')).toBe(false);
		expect(planets.every(body => body.archetype !== 'gas')).toBe(true);
		expect(world.bodies[world.colony].name).toBe('Crowded e');
	});
});

describe('catalogue contract', () => {
	test.each(STARS.map(star => [star.id, generateSystem(star)] as const))('%s', (id, world) => {
		const { bodies } = world;
		const planetCount = Math.max(PLANET_COUNT, world.star.planets.length);

		const planets = bodies.filter(body => body.kind === 'planet');
		expect(planets).toEqual(bodies.slice(0, planetCount));
		expect(planets.every(body => body.parent === null && body.revealedBy === null && !body.deep)).toBe(true);
		expect(planets.map(body => body.orbit.distance)).toEqual(planets.map(body => body.orbit.distance).sort((a, b) => a - b));

		const moons = bodies.filter(body => body.kind === 'moon');
		expect(moons).toEqual(bodies.slice(planetCount, planetCount + moons.length));
		moons.forEach((moon, i) => {
			expect(moon.parent).not.toBeNull();
			expect(moon.revealedBy).toBe(moon.parent);
			expect(moon.deep).toBe(false);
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

		/** Eight stats cannot give every body of a system its own: the planets and moons take every stat once before any repeats. */
		const stats = [...planets, ...moons].map(body => body.boost.stat);
		const most = Math.ceil(stats.length / BOOST_STATS.length);
		for (const stat of BOOST_STATS) expect(stats.filter(each => each === stat).length).toBeLessThanOrEqual(most);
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

describe('belts, asteroids and comets', () => {
	test.each(STARS.map(star => [star.id, generateSystem(star)] as const))('%s', (_id, world) => {
		const { bodies } = world;
		const planets = bodies.filter(body => body.kind === 'planet');
		const last = planets.at(-1)!.orbit.distance;
		const root = Math.sqrt(luminosityOf(world.star));
		const minors = bodies.filter(body => body.kind !== 'planet' && body.kind !== 'moon');
		expect(minors).toEqual(bodies.slice(bodies.length - minors.length));
		expect(new Set(bodies.map(body => body.name)).size).toBe(bodies.length);

		const belts = minors.filter(body => body.kind === 'belt');
		const outer = belts.at(-1)!;
		const inner = belts.length === 2 ? belts[0] : undefined;
		expect(belts.map(body => body.deep)).toEqual(inner ? [false, true] : [true]);
		expect(outer.orbit.distance).toBeGreaterThanOrEqual(1.35 * last);
		expect(outer.orbit.distance).toBeLessThanOrEqual(1.6 * last);
		if (inner) {
			const lower = planets.filter(body => body.orbit.distance < inner.orbit.distance).at(-1)!;
			const upper = planets.find(body => body.orbit.distance > inner.orbit.distance)!;
			expect(upper.orbit.distance / lower.orbit.distance).toBeGreaterThanOrEqual(2);
			expect(inner.orbit.distance).toBeCloseTo(Math.sqrt(lower.orbit.distance * upper.orbit.distance), 9);
			for (const planet of planets) {
				expect(planet.orbit.distance < inner.orbit.distance / BELT_SPREAD || planet.orbit.distance > inner.orbit.distance * BELT_SPREAD).toBe(true);
			}
		}

		for (const body of minors) {
			expect(body.parent).toBeNull();
			expect(Number.isFinite(body.orbit.period) && body.orbit.period > 0).toBe(true);
			if (body.kind === 'belt') expect(body.revealedBy).toBeNull();
			if (body.kind === 'comet') {
				expect(body.revealedBy).toBeNull();
				expect(body.deep).toBe(true);
				expect(body.orbit.eccentricity).toBeGreaterThanOrEqual(0.5);
				expect(body.orbit.eccentricity).toBeLessThanOrEqual(0.75);
				expect(body.orbit.distance).toBeGreaterThanOrEqual(0.6 * last);
				expect(body.orbit.distance).toBeLessThanOrEqual(outer.orbit.distance);
				expect(body.orbit.distance * (1 - body.orbit.eccentricity)).toBeGreaterThanOrEqual(COMET_PERIHELION * root);
				expect(body.orbit.distance * (1 + body.orbit.eccentricity)).toBeLessThanOrEqual(outer.orbit.distance * BELT_SPREAD);
			}
			if (body.kind === 'asteroid') {
				const belt = bodies[body.revealedBy!];
				expect(body.revealedBy!).toBeLessThan(body.index);
				expect(belt.kind).toBe('belt');
				expect(body.deep).toBe(belt.deep);
				expect(body.orbit.distance).toBeGreaterThanOrEqual(belt.orbit.distance / BELT_SPREAD);
				expect(body.orbit.distance).toBeLessThanOrEqual(belt.orbit.distance * BELT_SPREAD);
			}
		}
		const deep = minors.filter(body => body.deep);
		expect(deep.length).toBeGreaterThanOrEqual(3);
		expect(deep.every(body => body.kind === 'comet' || body.orbit.distance > last)).toBe(true);
		expect(minors.filter(body => !body.deep).every(body => body.orbit.distance < last)).toBe(true);
	});

	test('a study never makes a boost cheaper than a rocky planet at rarity 1, which asks 15 000M of Starlight per unit of boost', () => {
		const floor = bodyStudyCost({ starlight: 300e6 }, 0) / 0.02;
		for (const star of STARS) {
			for (const body of generateSystem(star).bodies.filter(({ kind }) => kind !== 'moon')) {
				expect(bodyStudyCost(body, 0) / body.boost.amount, body.id).toBeGreaterThanOrEqual(floor * (1 - 1e-9));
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
			['desert', 'planet', null, null, false, 36, 364000000, 'stability_capacity', 0.02, 'Epsilon Eridani c', 1635173621, 0.8908115897793323, 0.31745040226837934],
			['ocean', 'planet', null, null, false, 42, 396000000, 'click', 0.02, 'Epsilon Eridani d', 2284365523, 0.9764858472626656, 0.5802758854070528],
			['rocky', 'planet', null, null, false, 40, 403000000, 'generator', 0.02, 'Epsilon Eridani e', 947968379, 0.6934570465236902, 1.0025652329162345],
			['gas', 'planet', null, null, false, 71, 649000000, 'xp_gain', 0.02, 'Epsilon Eridani b', 3443862315, 0.20934570138342679, 3.53],
			['ice', 'moon', 3, 3, false, 21, 347000000, 'power_up_duration', 0.02, 'Epsilon Eridani b I', 3042826685, 0.6140189981088042, 0.0035910333186919526],
			['rocky', 'moon', 3, 3, false, 22, 367000000, 'electron_gain', 0.02, 'Epsilon Eridani b II', 999567648, 0.5157077952753752, 0.007027255072774713],
			['rocky', 'belt', null, null, false, 17, 214000000, 'proton_gain', 0.01, 'Epsilon Eridani inner belt', 1330738276, 0.9336716921534389, 1.8812376968884892],
			['rocky', 'asteroid', null, 6, false, 8, 97000000, 'photon_value', 0.005, 'Setor', 2629089343, 0.8812221460975707, 1.9212595988948389],
			['rocky', 'asteroid', null, 6, false, 8, 100000000, 'stability_capacity', 0.005, 'Fawen', 2233835648, 0.8924882418941706, 2.013462677164067],
			['ice', 'belt', null, null, true, 15, 182000000, 'click', 0.01, 'Epsilon Eridani outer belt', 1174653136, 0.7356870758812875, 5.046454014338204],
			['ice', 'asteroid', null, 9, true, 9, 107000000, 'generator', 0.005, 'Fasa', 497193686, 0.25608442234806716, 5.856800788811928],
			['ice', 'comet', null, null, true, 9, 81000000, 'xp_gain', 0.005, 'P/Semar', 523458769, 0.06750677130185068, 3.048483823831427],
		],
		colony: 5,
	},
	epsilon_indi: {
		bodies: [
			['desert', 'planet', null, null, false, 33, 331000000, 'proton_gain', 0.02, 'Epsilon Indi Ac', 53590361, 0.06055752537213266, 0.2331252408196377],
			['desert', 'planet', null, null, false, 44, 442000000, 'photon_value', 0.02, 'Epsilon Indi Ad', 4210008868, 0.36796887777745724, 0.4341714990013752],
			['rocky', 'planet', null, null, false, 40, 398000000, 'stability_capacity', 0.02, 'Epsilon Indi Ae', 3570177313, 0.4659866823349148, 0.7732956079812404],
			['gas', 'planet', null, null, false, 81, 743000000, 'click', 0.02, 'Epsilon Indi Ab', 105217656, 0.9338836101815104, 15.76],
			['ice', 'moon', 3, 3, false, 16, 260000000, 'generator', 0.02, 'Epsilon Indi Ab I', 3391579835, 0.2652220642194152, 0.004810078802749048],
			['ocean', 'moon', 3, 3, false, 19, 315000000, 'xp_gain', 0.02, 'Epsilon Indi Ab II', 4070716035, 0.5375420567579567, 0.0086041917699333],
			['rocky', 'belt', null, null, false, 12, 150000000, 'power_up_duration', 0.01, 'Epsilon Indi inner belt', 738525082, 0.9802867094986141, 3.4910082758114953],
			['rocky', 'asteroid', null, 6, false, 8, 105000000, 'electron_gain', 0.005, 'Ilmar', 1750589622, 0.7786442078649998, 3.0746125993213678],
			['ice', 'belt', null, null, true, 17, 207000000, 'proton_gain', 0.01, 'Epsilon Indi outer belt', 3821994623, 0.24656671611592174, 22.719952030660586],
			['ice', 'asteroid', null, 8, true, 7, 91000000, 'photon_value', 0.005, 'Garis', 3091573808, 0.6189870878588408, 20.807912314211382],
			['ice', 'comet', null, null, true, 8, 77000000, 'stability_capacity', 0.005, 'P/Benor', 2479949641, 0.23533004522323608, 14.09967261873872],
		],
		colony: 4,
	},
	tau_ceti: {
		bodies: [
			['lava', 'planet', null, null, false, 44, 443000000, 'proton_gain', 0.02, 'Tau Ceti g', 3636780130, 0.8244542446918786, 0.133],
			['desert', 'planet', null, null, false, 40, 401000000, 'photon_value', 0.02, 'Tau Ceti h', 3605915771, 0.05105799832381308, 0.243],
			['rocky', 'planet', null, null, false, 42, 416000000, 'stability_capacity', 0.02, 'Tau Ceti f', 1574785744, 0.775652160635218, 1.334],
			['gas', 'planet', null, null, false, 76, 698000000, 'click', 0.02, 'Tau Ceti i', 1220021064, 0.5280783923808485, 4.521374494890122],
			['lava', 'moon', 3, 3, false, 16, 272000000, 'generator', 0.02, 'Tau Ceti i I', 2292192519, 0.207700609927997, 0.0034069457782208157],
			['rocky', 'belt', null, null, false, 16, 205000000, 'xp_gain', 0.01, 'Tau Ceti inner belt', 1756667633, 0.4329616744071245, 2.4559140001603117],
			['rocky', 'asteroid', null, 5, false, 6, 77000000, 'power_up_duration', 0.005, 'Gakos', 1097725085, 0.11168389767408371, 2.3413612326187403],
			['rocky', 'asteroid', null, 5, false, 7, 84000000, 'electron_gain', 0.005, 'Kawen', 2777875628, 0.3794693509116769, 2.1473823286257163],
			['ice', 'belt', null, null, true, 13, 168000000, 'proton_gain', 0.01, 'Tau Ceti outer belt', 656593901, 0.9750613262876868, 6.872115585347154],
			['ice', 'asteroid', null, 8, true, 8, 96000000, 'photon_value', 0.005, 'Ilnor', 1712119494, 0.8218832302372903, 7.82824330790641],
			['ice', 'comet', null, null, true, 9, 89000000, 'stability_capacity', 0.005, 'P/Fapho', 950298642, 0.3105306806974113, 3.186186701325594],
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
				body.kind,
				body.parent,
				body.revealedBy,
				body.deep,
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
