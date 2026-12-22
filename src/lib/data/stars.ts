import { CATALOGUE } from '#data/starCatalogue.js';

export type StarKind ='active' | 'binary' | 'giant' | 'hot' | 'neutron' | 'reddwarf' | 'sunlike' | 'whitedwarf';

interface KnownPlanet {
	/** Semi-major axis, in AU. */
	distance: number;
	/** In Earth masses. */
	mass: number;
	name: string;
	/** Orbital period, in days. */
	period: number;
}

/** The physical fields and `planets` of a published star feed `generateSystem` and never change, like `id`. */
export interface NearbyStar {
	/** Absolute V magnitude. */
	absMagnitude: number;
	/** J2000 declination, in degrees. */
	dec: number;
	/** In light-years, derived from the parallax. */
	distance: number;
	/** Stored in saves and read by the server, never renamed. */
	id: string;
	kind: StarKind;
	/** In solar masses. For a multiple system every value is the primary's. */
	mass: number;
	name: string;
	/** In milliarcseconds. */
	parallax: number;
	planets: readonly KnownPlanet[];
	/** In light-years, in the scene frame of the Cosmos (the one `ecliptic()` of `cosmos/space.ts` returns). */
	position: readonly [number, number, number];
	/** J2000 right ascension, in degrees. */
	ra: number;
	/** In solar radii. */
	radius: number;
	spectral: string;
	/** Effective temperature, in kelvins. */
	temperature?: number;
}

type StarEntry = Omit<NearbyStar, 'distance' | 'position'>;
/** `D` is a white dwarf's class (DA, DQ, DZ...). */
type SpectralClass = 'A' | 'B' | 'D' | 'F' | 'G' | 'K' | 'M';

/** IAU 2006 mean obliquity of the ecliptic at J2000, in degrees. */
const OBLIQUITY = 23.439279;
/** A star of parallax `p` milliarcseconds lies `3261.56 / p` light-years away. */
const LIGHT_YEARS_PER_KILOPARSEC = 3261.56;
const TEN_PARSECS = 32.6156;
const RADIANS = Math.PI / 180;

/**
 * Equatorial J2000 direction as a unit vector in the Cosmos scene frame:
 * rotated by the obliquity into ecliptic axes, then mapped like `ecliptic()`.
 */
export const equatorial = (ra: number, dec: number): [number, number, number] => {
	const [a, d, e] = [ra * RADIANS, dec * RADIANS, OBLIQUITY * RADIANS];
	const [x, y, z] = [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
	return [x, -y * Math.sin(e) + z * Math.cos(e), -(y * Math.cos(e) + z * Math.sin(e))];
};

/**
 * Parallaxes (Gaia DR3 unless an entry says otherwise) and positions from Wikipedia's list of nearest stars, physical data from each star's
 * article, planets from the NASA Exoplanet Archive (Planetary Systems Composite), read on 22-12-2026: only those of the primary. Within 12.5 ly, no brown dwarfs.
 */
const ENTRIES: readonly StarEntry[] = [
	/** An infinite parallax makes the distance exactly 0 and the position the origin. Its own worlds are the Cosmos objects. */
	{ absMagnitude: 4.83, dec: 0, id: 'sol', kind: 'sunlike', mass: 1, name: 'Sun', parallax: Infinity, planets: [], ra: 0, radius: 1, spectral: 'G2V', temperature: 5772 },
	/** Parallax from Akeson et al. 2021. Rigil Kentaurus with Toliman (K1V) close by and Proxima far out. */
	{ absMagnitude: 4.38, dec: -60.8339, id: 'alpha_centauri', kind: 'binary', mass: 1.0788, name: 'Alpha Centauri', parallax: 750.81, planets: [], ra: 219.9021, radius: 1.223, spectral: 'G2V', temperature: 5748 },
	{
		absMagnitude: 13.21,
		dec: 4.6933,
		id: 'barnards_star',
		kind: 'reddwarf',
		mass: 0.162,
		name: "Barnard's Star",
		parallax: 546.9759,
		planets: [
			{ distance: 0.0188, mass: 0.263, name: "Barnard's Star d", period: 2.34 },
			{ distance: 0.0229, mass: 0.299, name: "Barnard's Star b", period: 3.154 },
			{ distance: 0.0274, mass: 0.335, name: "Barnard's Star c", period: 4.124 },
			{ distance: 0.0381, mass: 0.193, name: "Barnard's Star e", period: 6.739 },
		],
		ra: 269.4521,
		radius: 0.187,
		spectral: 'M4.0V',
		temperature: 3195,
	},
	{ absMagnitude: 16.614, dec: 7.0147, id: 'wolf_359', kind: 'reddwarf', mass: 0.11, name: 'Wolf 359', parallax: 415.1794, planets: [], ra: 164.1217, radius: 0.144, spectral: 'M6V', temperature: 2749 },
	{
		absMagnitude: 10.48,
		dec: 35.97,
		id: 'lalande_21185',
		kind: 'reddwarf',
		mass: 0.389,
		name: 'Lalande 21185',
		parallax: 392.7529,
		planets: [
			{ distance: 0.07879, mass: 2.69, name: 'Lalande 21185 b', period: 12.94 },
			{ distance: 2.94, mass: 13.6, name: 'Lalande 21185 c', period: 2946 },
		],
		ra: 165.8342,
		radius: 0.392,
		spectral: 'M2V',
		temperature: 3547,
	},
	/** Its white dwarf companion does not change the kind: the A star's ultraviolet is the danger. */
	{ absMagnitude: 1.43, dec: -16.7161, id: 'sirius', kind: 'hot', mass: 2.063, name: 'Sirius', parallax: 374.4896, planets: [], ra: 101.2871, radius: 1.7144, spectral: 'A0mA1Va', temperature: 9845 },
	/** Parallax from Abuter et al. 2024. Two flare stars (BL and UV Ceti): the flares are the danger, so a red dwarf and not a binary. */
	{ absMagnitude: 15.7, dec: -17.9503, id: 'gliese_65', kind: 'reddwarf', mass: 0.122, name: 'Gliese 65', parallax: 371.92, planets: [], ra: 24.7554, radius: 0.165, spectral: 'M5.5V', temperature: 2784 },
	{ absMagnitude: 13.07, dec: -23.8361, id: 'ross_154', kind: 'reddwarf', mass: 0.177, name: 'Ross 154', parallax: 336.0266, planets: [], ra: 282.4558, radius: 0.2, spectral: 'M3.5V', temperature: 3340 },
	{ absMagnitude: 14.79, dec: 44.175, id: 'ross_248', kind: 'reddwarf', mass: 0.145, name: 'Ross 248', parallax: 316.4812, planets: [], ra: 355.4779, radius: 0.19, spectral: 'M6V', temperature: 2930 },
	/** Parallax from Benedict et al. 2006. Under a billion years old, with debris disks and strong flares. */
	{
		absMagnitude: 6.19,
		dec: -9.4583,
		id: 'epsilon_eridani',
		kind: 'active',
		mass: 0.82,
		name: 'Epsilon Eridani',
		parallax: 311.37,
		planets: [{ distance: 3.53, mass: 317.83, name: 'Epsilon Eridani b', period: 2680 }],
		ra: 53.2325,
		radius: 0.742,
		spectral: 'K2V',
		temperature: 5085,
	},
	{
		absMagnitude: 9.8,
		dec: -35.8531,
		id: 'gliese_887',
		kind: 'reddwarf',
		mass: 0.479,
		name: 'Gliese 887',
		parallax: 304.1354,
		planets: [
			{ distance: 0.0417, mass: 1.46, name: 'Gliese 887 e', period: 4.425 },
			{ distance: 0.0683, mass: 3.9, name: 'Gliese 887 b', period: 9.262 },
			{ distance: 0.121, mass: 6.5, name: 'Gliese 887 c', period: 21.78 },
			{ distance: 0.212, mass: 6.1, name: 'Gliese 887 d', period: 50.77 },
		],
		ra: 346.4667,
		radius: 0.474,
		spectral: 'M0.5V',
		temperature: 3672,
	},
	{
		absMagnitude: 13.53,
		dec: 0.8044,
		id: 'ross_128',
		kind: 'reddwarf',
		mass: 0.176,
		name: 'Ross 128',
		parallax: 296.3053,
		planets: [
			{ distance: 0.0496, mass: 1.4, name: 'Ross 128 b', period: 9.866 },
		],
		ra: 176.935,
		radius: 0.198,
		spectral: 'M4V',
		temperature: 3189,
	},
	/** Parallax from Torres et al. 2009. Three red dwarfs, counted as one like Gliese 65. No published effective temperature. */
	{ absMagnitude: 14.75, dec: -15.2992, id: 'ez_aquarii', kind: 'reddwarf', mass: 0.1216, name: 'EZ Aquarii', parallax: 293.6, planets: [], ra: 339.6392, radius: 0.175, spectral: 'M5V' },
	/** Two K dwarfs of nearly the same mass. */
	{ absMagnitude: 7.506, dec: 38.7494, id: '61_cygni', kind: 'binary', mass: 0.6771, name: '61 Cygni', parallax: 285.9949, planets: [], ra: 316.7246, radius: 0.667, spectral: 'K5V', temperature: 4398 },
	/** Parallax from Hipparcos (van Leeuwen 2007). White dwarf companion, same reasoning as Sirius. */
	{ absMagnitude: 2.66, dec: 5.225, id: 'procyon', kind: 'hot', mass: 1.478, name: 'Procyon', parallax: 284.56, planets: [], ra: 114.8254, radius: 2.043, spectral: 'F5IV-V', temperature: 6582 },
	/** Two flare stars, counted as one like Gliese 65. */
	{
		absMagnitude: 11.18,
		dec: 59.6303,
		id: 'struve_2398',
		kind: 'reddwarf',
		mass: 0.33,
		name: 'Struve 2398',
		parallax: 283.8401,
		planets: [
			{ distance: 0.068, mass: 2.78, name: 'Struve 2398 b', period: 11.22 },
		],
		ra: 280.6946,
		radius: 0.351,
		spectral: 'M3V',
		temperature: 3433,
	},
	/** Two flare stars, counted as one like Gliese 65. The archive lists b as confirmed but flags it controversial. */
	{
		absMagnitude: 10.32,
		dec: 44.0231,
		id: 'groombridge_34',
		kind: 'reddwarf',
		mass: 0.393,
		name: 'Groombridge 34',
		parallax: 280.7068,
		planets: [
			{ distance: 0.072, mass: 3.03, name: 'Groombridge 34 b', period: 11.44 },
			{ distance: 5.4, mass: 36, name: 'Groombridge 34 c', period: 7600 },
		],
		ra: 4.5954,
		radius: 0.385,
		spectral: 'M1.4V',
		temperature: 3601,
	},
	{ absMagnitude: 16.98, dec: 26.7769, id: 'dx_cancri', kind: 'reddwarf', mass: 0.106, name: 'DX Cancri', parallax: 279.2496, planets: [], ra: 127.4563, radius: 0.1235, spectral: 'M6.5V', temperature: 2840 },
	/** Its two brown dwarf companions orbit about 1,500 AU out and leave the star calm. */
	{
		absMagnitude: 6.89,
		dec: -56.7861,
		id: 'epsilon_indi',
		kind: 'sunlike',
		mass: 0.782,
		name: 'Epsilon Indi',
		parallax: 274.8431,
		planets: [{ distance: 15.76, mass: 2065.88, name: 'Epsilon Indi Ab', period: 25450 }],
		ra: 330.8404,
		radius: 0.713,
		spectral: 'K5V',
		temperature: 4649,
	},
	/** The archive lists f, g and h as confirmed but flags them controversial, and gives minimum masses. Planet e is refuted and left out. */
	{
		absMagnitude: 5.69,
		dec: -15.9375,
		id: 'tau_ceti',
		kind: 'sunlike',
		mass: 0.8,
		name: 'Tau Ceti',
		parallax: 273.8097,
		planets: [
			{ distance: 0.133, mass: 1.75, name: 'Tau Ceti g', period: 20 },
			{ distance: 0.243, mass: 1.83, name: 'Tau Ceti h', period: 49.41 },
			{ distance: 1.334, mass: 3.93, name: 'Tau Ceti f', period: 636.13 },
		],
		ra: 26.0171,
		radius: 0.801,
		spectral: 'G8V',
		temperature: 5382,
	},
	{
		absMagnitude: 15.26,
		dec: -44.5125,
		id: 'gj_1061',
		kind: 'reddwarf',
		mass: 0.125,
		name: 'GJ 1061',
		parallax: 272.1615,
		planets: [
			{ distance: 0.021, mass: 1.11, name: 'GJ 1061 b', period: 3.207 },
			{ distance: 0.0342, mass: 1.81, name: 'GJ 1061 c', period: 6.682 },
			{ distance: 0.054, mass: 1.67, name: 'GJ 1061 d', period: 13.07 },
		],
		ra: 53.9988,
		radius: 0.152,
		spectral: 'M5.5V',
		temperature: 2977,
	},
	{
		absMagnitude: 14.3,
		dec: -16.9989,
		id: 'yz_ceti',
		kind: 'reddwarf',
		mass: 0.13,
		name: 'YZ Ceti',
		parallax: 269.0573,
		planets: [
			{ distance: 0.01634, mass: 0.7, name: 'YZ Ceti b', period: 2.021 },
			{ distance: 0.02156, mass: 1.14, name: 'YZ Ceti c', period: 3.06 },
			{ distance: 0.02851, mass: 1.09, name: 'YZ Ceti d', period: 4.656 },
		],
		ra: 18.1275,
		radius: 0.168,
		spectral: 'M4.0Ve',
		temperature: 3056,
	},
	{
		absMagnitude: 11.94,
		dec: 5.2258,
		id: 'luytens_star',
		kind: 'reddwarf',
		mass: 0.29,
		name: "Luyten's Star",
		parallax: 264.1269,
		planets: [
			{ distance: 0.03647, mass: 1.18, name: "Luyten's Star c", period: 4.723 },
			{ distance: 0.0911, mass: 2.89, name: "Luyten's Star b", period: 18.65 },
		],
		ra: 111.8521,
		radius: 0.293,
		spectral: 'M3.5V',
		temperature: 3382,
	},
	{
		absMagnitude: 17.22,
		dec: 16.8814,
		id: 'teegardens_star',
		kind: 'reddwarf',
		mass: 0.097,
		name: "Teegarden's Star",
		parallax: 260.9884,
		planets: [
			{ distance: 0.0259, mass: 1.16, name: "Teegarden's Star b", period: 4.906 },
			{ distance: 0.0455, mass: 1.05, name: "Teegarden's Star c", period: 11.42 },
			{ distance: 0.0791, mass: 0.82, name: "Teegarden's Star d", period: 26.13 },
		],
		ra: 43.2538,
		radius: 0.12,
		spectral: 'M7.0V',
		temperature: 3034,
	},
];

/** The hand-checked systems to 12.5 light-years, then the catalogue out to 100 (`starCatalogue.ts`), nearest first in each. */
export const NEARBY_STARS: readonly NearbyStar[] = [...ENTRIES, ...CATALOGUE].map(entry => {
	const distance = LIGHT_YEARS_PER_KILOPARSEC / entry.parallax;
	return { ...entry, distance, position: equatorial(entry.ra, entry.dec).map(axis => axis * distance) as [number, number, number] };
});

export const STARS_BY_ID: Record<string, NearbyStar> = Object.fromEntries(NEARBY_STARS.map(star => [star.id, star]));

export const SOL = STARS_BY_ID.sol;

const gap = (a: NearbyStar, b: NearbyStar) => Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1], a.position[2] - b.position[2]);

/** Apparent V magnitude of `star` seen from `from`, which must be another star. */
export const apparentMagnitude = (star: NearbyStar, from: NearbyStar) => star.absMagnitude + 5 * Math.log10(gap(star, from) / TEN_PARSECS);

/** In light-years. */
export const starDistance = (a: string, b: string) => gap(STARS_BY_ID[a], STARS_BY_ID[b]);

/** Unit direction, in the Cosmos' scene frame, where `to` shows in the sky of `from`, two different stars. */
export const directionFrom = (from: NearbyStar, to: NearbyStar): [number, number, number] => {
	const [x, y, z] = [to.position[0] - from.position[0], to.position[1] - from.position[1], to.position[2] - from.position[2]];
	const length = Math.hypot(x, y, z);
	return [x / length, y / length, z / length];
};

const SPECTRAL_COLORS: Record<SpectralClass, string> = { A: '#cad7ff', B: '#a9c1ff', D: '#e4ecff', F: '#eef0ff', G: '#fff1d6', K: '#ffd2a1', M: '#ff9d5c' };

export const starColor = (star: NearbyStar) => SPECTRAL_COLORS[star.spectral[0] as SpectralClass];

export const STAR_KINDS: Record<StarKind, { label: string; text: string }> = {
	active: { label: 'Young active star', text: 'Young and restless, it throws frequent flares and a strong stellar wind.' },
	binary: { label: 'Close binary', text: 'Two suns circling each other, their pull keeps reshaping every orbit.' },
	giant: { label: 'Giant star', text: 'Huge and unstable, it sheds a heavy wind.' },
	hot: { label: 'Hot white star', text: 'It floods its system with ultraviolet light.' },
	neutron: { label: 'Neutron star', text: 'Hard radiation and magnetic storms around a collapsed core.' },
	reddwarf: { label: 'Red dwarf', text: 'Small and dim, yet its flares are violent.' },
	sunlike: { label: 'Sun-like star', text: 'Calm and steady, much like the Sun.' },
	whitedwarf: { label: 'White dwarf', text: 'The bare core of a dead star, glowing in X-rays.' },
};
