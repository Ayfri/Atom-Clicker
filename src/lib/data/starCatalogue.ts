import type { StarKind } from '#data/stars.js';

/** Same fields and units as `StarEntry` in `stars.ts`, with the temperature always set. */
export interface CatalogueEntry {
	absMagnitude: number;
	dec: number;
	id: string;
	kind: StarKind;
	mass: number;
	name: string;
	parallax: number;
	planets: { distance: number; mass: number; name: string; period: number }[];
	ra: number;
	radius: number;
	spectral: string;
	temperature: number;
}

/**
 * Real star systems past Teegarden's Star out to 100 light-years, nearest first:
 * every system to 25 light-years, every system but red dwarfs to 50, and the giants, hot stars and white dwarfs to 100.
 * Brown dwarfs are left out and a multiple system is one entry under its brightest star. Sources, all read on 14-12-2026:
 * - HYG database v4.1 (astronexus, CC BY-SA 4.0): names, catalogue ids, V magnitudes, B-V colors, spectral types and Gliese multiplicity.
 * - Parallaxes from Gaia's Fifth Catalogue of Nearby Stars (CNS5, Golovin et al. 2023, A&A 670, A19) within 25 pc, else Gaia DR3 through
 *   AT-HYG v3.2 (CC BY-SA 4.0), unless an entry says otherwise. Positions are J2000.
 * - SIMBAD (CDS): the spectral types HYG lacks or gets wrong, and the flare, BY Draconis, RS CVn and spectroscopic binary types behind `kind`.
 * - NASA Exoplanet Archive, Planetary Systems Composite Parameters: confirmed planets and the stellar values of their hosts.
 * - Mean dwarf sequence of Pecaut & Mamajek 2013 (ApJS 208, 9), table version 2022.04.16: the masses, radii and temperatures an entry
 *   marks as derived.
 */
export const CATALOGUE: readonly CatalogueEntry[] = [
	/** The archive lists Kapteyn c as confirmed but flags it controversial. */
	{
		absMagnitude: 10.89,
		dec: -45.0184,
		id: 'kapteyns_star',
		kind: 'reddwarf',
		mass: 0.281,
		name: "Kapteyn's Star",
		parallax: 254.2055,
		planets: [
			{ distance: 0.311, mass: 7, name: 'Kapteyn c', period: 121.5 },
		],
		ra: 77.9125,
		radius: 0.291,
		spectral: 'M0V',
		temperature: 3550,
	},
	/** Derived: mass, radius and temperature from the M1V dwarf sequence. */
	{ absMagnitude: 8.7, dec: -38.8674, id: 'lacaille_8760', kind: 'reddwarf', mass: 0.5, name: 'Lacaille 8760', parallax: 251.9124, planets: [], ra: 319.3159, radius: 0.501, spectral: 'M1/M2V', temperature: 3660 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the M2V dwarf sequence. */
	{ absMagnitude: 11.58, dec: 57.6959, id: 'kruger_60', kind: 'reddwarf', mass: 0.44, name: 'Kruger 60', parallax: 249.94, planets: [], ra: 336.9996, radius: 0.446, spectral: 'M2V', temperature: 3560 },
	/** Spectral type from SIMBAD. V magnitude from Gaia G and the G-V of the M8.5V dwarf sequence. Derived: mass, radius and temperature from the M8.5V dwarf sequence. */
	{ absMagnitude: 19.1, dec: -63.9632, id: 'scr_j1845_6357', kind: 'reddwarf', mass: 0.08, name: 'SCR J1845-6357', parallax: 249.6651, planets: [], ra: 281.2719, radius: 0.104, spectral: 'M8.5V', temperature: 2420 },
	/** Spectral type from SIMBAD. V magnitude from Gaia G and the G-V of the M8.5V dwarf sequence. Derived: mass, radius and temperature from the M8.5V dwarf sequence. */
	{ absMagnitude: 19.06, dec: -39.9352, id: 'denis_j1048_3956', kind: 'reddwarf', mass: 0.08, name: 'DENIS J1048-3956', parallax: 247.2839, planets: [], ra: 162.0607, radius: 0.104, spectral: 'M8.5Ve', temperature: 2420 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the M4.5V dwarf sequence. */
	{ absMagnitude: 13.04, dec: -2.814, id: 'ross_614', kind: 'reddwarf', mass: 0.184, name: 'Ross 614', parallax: 242.32, planets: [], ra: 97.3475, radius: 0.217, spectral: 'M4.5Ve', temperature: 3110 },
	{
		absMagnitude: 11.93,
		dec: -12.6626,
		id: 'wolf_1061',
		kind: 'reddwarf',
		mass: 0.294,
		name: 'Wolf 1061',
		parallax: 232.1896,
		planets: [
			{ distance: 0.0375, mass: 1.91, name: 'Wolf 1061 b', period: 4.887 },
			{ distance: 0.089, mass: 3.41, name: 'Wolf 1061 c', period: 17.87 },
			{ distance: 0.47, mass: 7.7, name: 'Wolf 1061 d', period: 217.2 },
		],
		ra: 247.5753,
		radius: 0.307,
		spectral: 'M4',
		temperature: 3342,
	},
	/** Spectral type from SIMBAD. Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DZ7.5 index. */
	{ absMagnitude: 14.2, dec: 5.3886, id: 'van_maanens_star', kind: 'whitedwarf', mass: 0.6, name: "Van Maanen's Star", parallax: 231.8109, planets: [], ra: 12.2912, radius: 0.00953, spectral: 'DZ7.5', temperature: 6720 },
	/** Derived: mass, radius and temperature from the M5.5V dwarf sequence. */
	{ absMagnitude: 14.86, dec: 9.0207, id: 'gliese_473', kind: 'reddwarf', mass: 0.123, name: 'Gliese 473', parallax: 231.1185, planets: [], ra: 188.3217, radius: 0.156, spectral: 'M5.5Ve', temperature: 2930 },
	/** Derived: mass, radius and temperature from the M2V dwarf sequence. */
	{ absMagnitude: 10.37, dec: -37.3574, id: 'gliese_1', kind: 'reddwarf', mass: 0.44, name: 'Gliese 1', parallax: 230.119, planets: [], ra: 1.3482, radius: 0.446, spectral: 'M2V', temperature: 3560 },
	/** Spectral type from SIMBAD, HYG's M8Ve is too faint for its absolute magnitude. */
	{
		absMagnitude: 14.03,
		dec: 13.053,
		id: 'gliese_83_1',
		kind: 'reddwarf',
		mass: 0.15,
		name: 'Gliese 83.1',
		parallax: 223.7926,
		planets: [
			{ distance: 0.88, mass: 66.74, name: 'GJ 9066 c', period: 771.4 },
		],
		ra: 30.0534,
		radius: 0.164,
		spectral: 'M4.5V',
		temperature: 3154,
	},
	{
		absMagnitude: 10.86,
		dec: 68.3391,
		id: 'gliese_687',
		kind: 'reddwarf',
		mass: 0.4,
		name: 'Gliese 687',
		parallax: 219.8171,
		planets: [
			{ distance: 0.163, mass: 17.2, name: 'GJ 687 b', period: 38.14 },
			{ distance: 1.165, mass: 16, name: 'GJ 687 c', period: 727.6 },
		],
		ra: 264.1092,
		radius: 0.418,
		spectral: 'M3.5V',
		temperature: 3413,
	},
	{
		absMagnitude: 11.09,
		dec: -46.8952,
		id: 'gliese_674',
		kind: 'active',
		mass: 0.35,
		name: 'Gliese 674',
		parallax: 219.6838,
		planets: [
			{ distance: 0.039, mass: 11.09, name: 'GJ 674 b', period: 4.694 },
		],
		ra: 262.1658,
		radius: 0.365,
		spectral: 'K5',
		temperature: 3600,
	},
	/** Derived: mass, radius and temperature from the M6.5V dwarf sequence. */
	{ absMagnitude: 17.31, dec: -11.3367, id: 'gj_3622', kind: 'reddwarf', mass: 0.093, name: 'GJ 3622', parallax: 219.3513, planets: [], ra: 162.0521, radius: 0.126, spectral: 'M6.5', temperature: 2740 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 13.17, dec: -64.8415, id: 'gliese_440', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 440', parallax: 215.7158, planets: [], ra: 176.4201, radius: 0.0103, spectral: 'DC', temperature: 8194 },
	/** Derived: mass, radius and temperature from the M5.5V dwarf sequence. */
	{ absMagnitude: 15.07, dec: 44.4145, id: 'gj_1245', kind: 'reddwarf', mass: 0.123, name: 'GJ 1245', parallax: 214.5957, planets: [], ra: 298.4733, radius: 0.156, spectral: 'M5.5Ve', temperature: 2930 },
	{
		absMagnitude: 11.81,
		dec: -14.2637,
		id: 'gliese_876',
		kind: 'reddwarf',
		mass: 0.32,
		name: 'Gliese 876',
		parallax: 214.0886,
		planets: [
			{ distance: 0.02081, mass: 6.83, name: 'GJ 876 d', period: 1.938 },
			{ distance: 0.1296, mass: 227, name: 'GJ 876 c', period: 30.09 },
			{ distance: 0.2083, mass: 723.2, name: 'GJ 876 b', period: 61.12 },
			{ distance: 0.3343, mass: 14.6, name: 'GJ 876 e', period: 124.3 },
		],
		ra: 343.3197,
		radius: 0.3,
		spectral: 'M5',
		temperature: 3294,
	},
	/** Spectral type estimated from B-V. Derived: mass, radius and temperature from the M4.5V dwarf sequence. */
	{ absMagnitude: 15.5, dec: -61.1936, id: 'gj_3618', kind: 'reddwarf', mass: 0.184, name: 'GJ 3618', parallax: 206.9698, planets: [], ra: 161.1362, radius: 0.217, spectral: 'M4.5V', temperature: 3110 },
	{
		absMagnitude: 15.32,
		dec: -7.5393,
		id: 'gj_1002',
		kind: 'reddwarf',
		mass: 0.12,
		name: 'GJ 1002',
		parallax: 206.3733,
		planets: [
			{ distance: 0.0457, mass: 1.08, name: 'GJ 1002 b', period: 10.35 },
			{ distance: 0.0738, mass: 1.36, name: 'GJ 1002 c', period: 21.2 },
		],
		ra: 1.6823,
		radius: 0.137,
		spectral: 'M5-5.5',
		temperature: 3024,
	},
	/** Derived: mass, radius and temperature from the K8V dwarf sequence. Active: a flare star in Wikipedia's list of nearest stars (read 14-12-2026). */
	{ absMagnitude: 8.16, dec: 49.4542, id: 'groombridge_1618', kind: 'active', mass: 0.62, name: 'Groombridge 1618', parallax: 205.3148, planets: [], ra: 152.844, radius: 0.615, spectral: 'K8V', temperature: 3990 },
	/** Derived: mass, radius and temperature from the M2V dwarf sequence. */
	{ absMagnitude: 10.37, dec: 43.5268, id: 'gliese_412', kind: 'reddwarf', mass: 0.44, name: 'Gliese 412', parallax: 203.9194, planets: [], ra: 166.3731, radius: 0.446, spectral: 'M2V', temperature: 3560 },
	/** Derived: mass, radius and temperature from the M4.5V dwarf sequence. */
	{ absMagnitude: 10.92, dec: 19.8703, id: 'gliese_388', kind: 'reddwarf', mass: 0.184, name: 'Gliese 388', parallax: 201.4531, planets: [], ra: 154.9026, radius: 0.217, spectral: 'M4.5Ve', temperature: 3110 },
	{
		absMagnitude: 10.18,
		dec: -49.009,
		id: 'gliese_832',
		kind: 'reddwarf',
		mass: 0.45,
		name: 'Gliese 832',
		parallax: 201.354,
		planets: [
			{ distance: 3.7, mass: 314.7, name: 'GJ 832 b', period: 3853 },
		],
		ra: 323.3916,
		radius: 0.442,
		spectral: 'M1V',
		temperature: 3472,
	},
	/** Spectral type from SIMBAD, HYG gives only the class M. Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the M4V dwarf sequence. */
	{ absMagnitude: 13, dec: -16.1338, id: 'gj_1005', kind: 'reddwarf', mass: 0.23, name: 'GJ 1005', parallax: 200.53, planets: [], ra: 3.867, radius: 0.274, spectral: 'M4V', temperature: 3210 },
	{
		absMagnitude: 12.44,
		dec: -44.3192,
		id: 'gliese_682',
		kind: 'reddwarf',
		mass: 0.27,
		name: 'Gliese 682',
		parallax: 199.7434,
		planets: [
			{ distance: 0.08, mass: 4.4, name: 'GJ 682 b', period: 17.48 },
			{ distance: 0.176, mass: 8.7, name: 'GJ 682 c', period: 57.32 },
		],
		ra: 264.2659,
		radius: 0.298,
		spectral: 'M5',
		temperature: 3028,
	},
	/** Derived: mass, radius and temperature from the K1V dwarf sequence. */
	{ absMagnitude: 5.93, dec: -7.6529, id: 'omicron2_eridani', kind: 'sunlike', mass: 0.86, name: 'Omicron2 Eridani', parallax: 199.608, planets: [], ra: 63.8181, radius: 0.797, spectral: 'K1V', temperature: 5170 },
	/** Derived: mass, radius and temperature from the M4.5V dwarf sequence. */
	{ absMagnitude: 11.77, dec: 44.334, id: 'gliese_873', kind: 'reddwarf', mass: 0.184, name: 'Gliese 873', parallax: 198.0004, planets: [], ra: 341.7079, radius: 0.217, spectral: 'M4.5Ve', temperature: 3110 },
	/** Derived: mass, radius and temperature from the K0V dwarf sequence. */
	{ absMagnitude: 5.49, dec: 2.5001, id: '70_ophiuchi', kind: 'binary', mass: 0.88, name: '70 Ophiuchi', parallax: 195.5674, planets: [], ra: 271.3637, radius: 0.813, spectral: 'K0V', temperature: 5270 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass and temperature from the A7V dwarf sequence, radius from luminosity. */
	{ absMagnitude: 2.21, dec: 8.8683, id: 'altair', kind: 'hot', mass: 1.77, name: 'Altair', parallax: 194.95, planets: [], ra: 297.6958, radius: 1.77, spectral: 'A7IV-V', temperature: 7760 },
	/** Spectral type from SIMBAD. Derived: mass, radius and temperature from the M7V dwarf sequence. */
	{ absMagnitude: 15.5, dec: 19.7633, id: 'gj_1116', kind: 'reddwarf', mass: 0.09, name: 'GJ 1116', parallax: 194.1624, planets: [], ra: 134.5635, radius: 0.12, spectral: 'M7V', temperature: 2680 },
	/** Derived: mass, radius and temperature from the M4V dwarf sequence. */
	{ absMagnitude: 12.75, dec: 2.7071, id: 'gj_3379', kind: 'reddwarf', mass: 0.23, name: 'GJ 3379', parallax: 192.064, planets: [], ra: 90.0149, radius: 0.274, spectral: 'M4', temperature: 3210 },
	/** Derived: mass, radius and temperature from the M4V dwarf sequence. */
	{ absMagnitude: 12.2, dec: 78.6912, id: 'gliese_445', kind: 'reddwarf', mass: 0.23, name: 'Gliese 445', parallax: 190.3636, planets: [], ra: 176.915, radius: 0.274, spectral: 'M4', temperature: 3210 },
	/** Spectral type from SIMBAD. V magnitude from Gaia G and the G-V of the M7V dwarf sequence. Derived: mass, radius and temperature from the M7V dwarf sequence. */
	{ absMagnitude: 17.08, dec: -51.0267, id: 'ucac4_195_119117', kind: 'reddwarf', mass: 0.09, name: 'UCAC4 195-119117', parallax: 187.7433, planets: [], ra: 235.1814, radius: 0.12, spectral: 'M7.0V', temperature: 2680 },
	/** Spectral type from SIMBAD. */
	{
		absMagnitude: 13.45,
		dec: -6.9451,
		id: 'gj_3323',
		kind: 'reddwarf',
		mass: 0.164,
		name: 'GJ 3323',
		parallax: 186.0979,
		planets: [
			{ distance: 0.03282, mass: 2.02, name: 'GJ 3323 b', period: 5.364 },
			{ distance: 0.1264, mass: 2.31, name: 'GJ 3323 c', period: 40.54 },
		],
		ra: 75.4872,
		radius: 0.119,
		spectral: 'M4.0Ve',
		temperature: 3159,
	},
	/** Derived: mass, radius and temperature from the M3V dwarf sequence. */
	{ absMagnitude: 9.78, dec: 14.8915, id: 'gliese_526', kind: 'reddwarf', mass: 0.37, name: 'Gliese 526', parallax: 184.0342, planets: [], ra: 206.4323, radius: 0.361, spectral: 'M3V', temperature: 3430 },
	/** Spectral type from SIMBAD. Derived: mass, radius and temperature from the M4V dwarf sequence. */
	{ absMagnitude: 12.11, dec: 58.9771, id: 'gliese_169_1', kind: 'reddwarf', mass: 0.23, name: 'Gliese 169.1', parallax: 181.2818, planets: [], ra: 67.795, radius: 0.274, spectral: 'M4.0V', temperature: 3210 },
	/** Spectral type from SIMBAD, HYG gives only the class K. */
	{
		absMagnitude: 11.16,
		dec: 33.2682,
		id: 'gliese_251',
		kind: 'reddwarf',
		mass: 0.35,
		name: 'Gliese 251',
		parallax: 179.1107,
		planets: [
			{ distance: 0.0808, mass: 3.85, name: 'GJ 251 b', period: 14.24 },
			{ distance: 0.196, mass: 3.88, name: 'GJ 251 c', period: 53.65 },
		],
		ra: 103.7043,
		radius: 0.36,
		spectral: 'M3V',
		temperature: 3342,
	},
	/** Spectral type from SIMBAD. Derived: mass, radius and temperature from the M4V dwarf sequence. */
	{ absMagnitude: 12.66, dec: -16.9747, id: 'hip_103039', kind: 'reddwarf', mass: 0.23, name: 'HIP 103039', parallax: 177.9879, planets: [], ra: 313.1376, radius: 0.274, spectral: 'M4V', temperature: 3210 },
	/** Spectral type from SIMBAD. V magnitude from Gaia G and the G-V of the M8.5V dwarf sequence. Derived: mass, radius and temperature from the M8.5V dwarf sequence. */
	{ absMagnitude: 19.17, dec: 32.9981, id: 'lsr_j1835_3259', kind: 'reddwarf', mass: 0.08, name: 'LSR J1835+3259', parallax: 175.8625, planets: [], ra: 278.9078, radius: 0.104, spectral: 'M8.5V', temperature: 2420 },
	/** Derived: mass, radius and temperature from the M1V dwarf sequence. */
	{ absMagnitude: 9.19, dec: -3.6772, id: 'gliese_205', kind: 'reddwarf', mass: 0.5, name: 'Gliese 205', parallax: 175.3422, planets: [], ra: 82.8642, radius: 0.501, spectral: 'M1V', temperature: 3660 },
	/** The archive lists GJ 229 b, GJ 229 A c as confirmed but flags them controversial. */
	{
		absMagnitude: 9.35,
		dec: -21.8646,
		id: 'gliese_229',
		kind: 'reddwarf',
		mass: 0.509,
		name: 'Gliese 229',
		parallax: 173.593,
		planets: [
			{ distance: 0.384, mass: 8.581, name: 'GJ 229 A c', period: 121.9 },
			{ distance: 1.086, mass: 14.94, name: 'GJ 229 b', period: 579.5 },
		],
		ra: 92.6443,
		radius: 0.46,
		spectral: 'M1/M2V',
		temperature: 3564,
	},
	/** Derived: mass, radius and temperature from the K0V dwarf sequence. */
	{ absMagnitude: 5.87, dec: 69.6612, id: 'sigma_draconis', kind: 'sunlike', mass: 0.88, name: 'Sigma Draconis', parallax: 173.4939, planets: [], ra: 293.0872, radius: 0.813, spectral: 'K0V', temperature: 5270 },
	/** Derived: mass, radius and temperature from the M5V dwarf sequence. */
	{ absMagnitude: 12.75, dec: 12.4893, id: 'gliese_213', kind: 'reddwarf', mass: 0.162, name: 'Gliese 213', parallax: 172.73, planets: [], ra: 85.5385, radius: 0.196, spectral: 'M5', temperature: 3060 },
	/** Derived: mass, radius and temperature from the K4V dwarf sequence. Active: a companion 146 AU away (projected), kept single. */
	{ absMagnitude: 6.87, dec: -21.4155, id: 'gliese_570', kind: 'active', mass: 0.73, name: 'Gliese 570', parallax: 169.8843, planets: [], ra: 224.3665, radius: 0.713, spectral: 'K4V', temperature: 4600 },
	/** Derived: mass, radius and temperature from the M5V dwarf sequence. */
	{ absMagnitude: 11.9, dec: -57.319, id: 'gliese_693', kind: 'reddwarf', mass: 0.162, name: 'Gliese 693', parallax: 169.8337, planets: [], ra: 266.6449, radius: 0.196, spectral: 'M5', temperature: 3060 },
	/** Derived: mass, radius and temperature from the M2V dwarf sequence. */
	{ absMagnitude: 10.12, dec: 2.4012, id: 'gliese_908', kind: 'reddwarf', mass: 0.44, name: 'Gliese 908', parallax: 169.2564, planets: [], ra: 357.3022, radius: 0.446, spectral: 'M2V', temperature: 3560 },
	/** Derived: mass, radius and temperature from the M4.5V dwarf sequence. */
	{ absMagnitude: 13.37, dec: -45.5596, id: 'gliese_754', kind: 'reddwarf', mass: 0.184, name: 'Gliese 754', parallax: 169.2351, planets: [], ra: 290.1968, radius: 0.217, spectral: 'M4.5', temperature: 3110 },
	{
		absMagnitude: 10.26,
		dec: 5.1689,
		id: 'gliese_752',
		kind: 'reddwarf',
		mass: 0.484,
		name: 'Gliese 752',
		parallax: 169.1028,
		planets: [
			{ distance: 0.343, mass: 12.21, name: 'HD 180617 b', period: 105.9 },
		],
		ra: 289.2302,
		radius: 0.481,
		spectral: 'M3.5V',
		temperature: 3534,
	},
	/** Derived: mass, radius and temperature from the M0V dwarf sequence. */
	{ absMagnitude: 10.45, dec: -41.2756, id: 'gliese_588', kind: 'reddwarf', mass: 0.57, name: 'Gliese 588', parallax: 169.0342, planets: [], ra: 233.0548, radius: 0.588, spectral: 'M0', temperature: 3850 },
	/** Derived: mass, radius and temperature from the G0V dwarf sequence. */
	{ absMagnitude: 4.6, dec: 57.8152, id: 'eta_cassiopeiae', kind: 'binary', mass: 1.06, name: 'Eta Cassiopeiae', parallax: 168.8322, planets: [], ra: 12.2739, radius: 1.1, spectral: 'G0V', temperature: 5930 },
	/** Derived: mass from the K2V dwarf sequence, radius from luminosity, temperature from B-V. Binary: class III but 1 solar radii from its luminosity, so ruled as a dwarf. */
	{ absMagnitude: 5.46, dec: -26.6028, id: '36_ophiuchi', kind: 'binary', mass: 0.82, name: '36 Ophiuchi', parallax: 168.0031, planets: [], ra: 258.8375, radius: 1.03, spectral: 'K2III', temperature: 5120 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 10.43, dec: 45.666, id: 'gliese_661', kind: 'binary', mass: 0.7, name: 'Gliese 661', parallax: 167.29, planets: [], ra: 258.0325, radius: 0.701, spectral: 'K5', temperature: 4440 },
	/** Derived: mass, radius and temperature from the M4.5V dwarf sequence. */
	{ absMagnitude: 12.3, dec: 3.5525, id: 'gliese_285', kind: 'reddwarf', mass: 0.184, name: 'Gliese 285', parallax: 167.03, planets: [], ra: 116.1674, radius: 0.217, spectral: 'M4.5Ve', temperature: 3110 },
	/** Derived: mass, radius and temperature from the K2V dwarf sequence. */
	{ absMagnitude: 6.42, dec: -36.1012, id: 'gliese_783', kind: 'binary', mass: 0.82, name: 'Gliese 783', parallax: 166.3272, planets: [], ra: 302.7995, radius: 0.783, spectral: 'K2V', temperature: 5100 },
	/** The archive lists HD 20794 e as confirmed but flags it controversial. */
	{
		absMagnitude: 5.35,
		dec: -43.0698,
		id: '82_g_eridani',
		kind: 'sunlike',
		mass: 0.79,
		name: '82 G. Eridani',
		parallax: 165.5242,
		planets: [
			{ distance: 0.1257, mass: 2.7, name: 'HD 20794 b', period: 18.31 },
			{ distance: 0.3625, mass: 4.8, name: 'HD 20794 d', period: 89.68 },
			{ distance: 0.509, mass: 4.77, name: 'HD 20794 e', period: 147 },
			{ distance: 1.354, mass: 5.82, name: 'HD 20794 f', period: 647.6 },
		],
		ra: 49.9792,
		radius: 0.93,
		spectral: 'G8V',
		temperature: 5368,
	},
	/** Derived: mass, radius and temperature from the M5V dwarf sequence. */
	{ absMagnitude: 12.74, dec: 38.5295, id: 'gliese_268', kind: 'reddwarf', mass: 0.162, name: 'Gliese 268', parallax: 165.2147, planets: [], ra: 107.5079, radius: 0.196, spectral: 'M5Ve', temperature: 3060 },
	/** Derived: mass and temperature from the G5V dwarf sequence, radius from luminosity. */
	{ absMagnitude: 4.62, dec: -66.1821, id: 'delta_pavonis', kind: 'sunlike', mass: 0.98, name: 'Delta Pavonis', parallax: 163.9544, planets: [], ra: 302.1774, radius: 1.15, spectral: 'G5IV-V', temperature: 5660 },
	/** Derived: mass, radius and temperature from the M0V dwarf sequence. */
	{ absMagnitude: 9.02, dec: -45.164, id: 'gliese_784', kind: 'reddwarf', mass: 0.57, name: 'Gliese 784', parallax: 162.2459, planets: [], ra: 303.4717, radius: 0.588, spectral: 'M0V', temperature: 3850 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the M3V dwarf sequence. */
	{ absMagnitude: 10.06, dec: -8.3363, id: 'gliese_644', kind: 'reddwarf', mass: 0.37, name: 'Gliese 644', parallax: 161.41, planets: [], ra: 253.8698, radius: 0.361, spectral: 'M3Ve', temperature: 3430 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DXP9 index. */
	{ absMagnitude: 15.18, dec: 70.875, id: 'gj_1221', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1221', parallax: 161.0189, planets: [], ra: 267.0628, radius: 0.00913, spectral: 'DXP9', temperature: 5600 },
	{
		absMagnitude: 12.34,
		dec: -12.5196,
		id: 'gliese_555',
		kind: 'reddwarf',
		mass: 0.291,
		name: 'Gliese 555',
		parallax: 159.9792,
		planets: [
			{ distance: 0.1417, mass: 5.46, name: 'HN Lib b', period: 36.12 },
		],
		ra: 218.5701,
		radius: 0.299,
		spectral: 'M4',
		temperature: 3347,
	},
	/** Spectral type from SIMBAD, HYG's M6Ve is too faint for its absolute magnitude. */
	{
		absMagnitude: 11.07,
		dec: 19.9373,
		id: 'gliese_896',
		kind: 'reddwarf',
		mass: 0.436,
		name: 'Gliese 896',
		parallax: 159.7125,
		planets: [
			{ distance: 0.6397, mass: 718.3, name: 'GJ 896 A b', period: 284.4 },
		],
		ra: 352.9673,
		radius: 0.395,
		spectral: 'M3.5Ve',
		temperature: 3345,
	},
	{
		absMagnitude: 11.57,
		dec: -7.7223,
		id: 'gliese_581',
		kind: 'reddwarf',
		mass: 0.295,
		name: 'Gliese 581',
		parallax: 158.7673,
		planets: [
			{ distance: 0.02799, mass: 2.48, name: 'GJ 581 e', period: 3.148 },
			{ distance: 0.0399, mass: 20.5, name: 'GJ 581 b', period: 5.369 },
			{ distance: 0.0718, mass: 6.81, name: 'GJ 581 c', period: 12.92 },
		],
		ra: 229.8618,
		radius: 0.302,
		spectral: 'M5',
		temperature: 3500,
	},
	/** Derived: mass, radius and temperature from the M0V dwarf sequence. */
	{
		absMagnitude: 8.63,
		dec: 52.6866,
		id: 'gliese_338',
		kind: 'reddwarf',
		mass: 0.57,
		name: 'Gliese 338',
		parallax: 157.9203,
		planets: [
			{ distance: 0.142, mass: 10.6, name: 'GJ 338 B b', period: 24.42 },
		],
		ra: 138.5974,
		radius: 0.588,
		spectral: 'M0V',
		temperature: 3850,
	},
	/** Spectral type from SIMBAD. V magnitude from Gaia G and the G-V of the M6.5V dwarf sequence. Derived: mass, radius and temperature from the M6.5V dwarf sequence. */
	{ absMagnitude: 17.1, dec: 21.8347, id: 'lp_368_128', kind: 'reddwarf', mass: 0.093, name: 'LP 368-128', parallax: 157.3377, planets: [], ra: 135.0981, radius: 0.126, spectral: 'M6.5Ve', temperature: 2740 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DZ9 index. */
	{ absMagnitude: 15.4, dec: -4.1698, id: 'gliese_223_2', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 223.2', parallax: 155.2373, planets: [], ra: 88.7902, radius: 0.00825, spectral: 'DZ9', temperature: 5600 },
	/** Spectral type from SIMBAD, HYG gives only the class MVe. Derived: mass, radius and temperature from the M4.5V dwarf sequence. */
	{ absMagnitude: 14.76, dec: 11.1252, id: 'gj_1156', kind: 'reddwarf', mass: 0.184, name: 'GJ 1156', parallax: 154.7213, planets: [], ra: 184.7517, radius: 0.217, spectral: 'M4.5Ve', temperature: 3110 },
	{
		absMagnitude: 11.07,
		dec: 54.3041,
		id: 'gliese_625',
		kind: 'reddwarf',
		mass: 0.3,
		name: 'Gliese 625',
		parallax: 154.3786,
		planets: [
			{ distance: 0.07836, mass: 2.82, name: 'GJ 625 b', period: 14.63 },
		],
		ra: 246.3518,
		radius: 0.31,
		spectral: 'M2',
		temperature: 3499,
	},
	/** Spectral type estimated from B-V. Derived: mass, radius and temperature from the M4.5V dwarf sequence. */
	{ absMagnitude: 13.71, dec: -68.8855, id: 'gj_1128', kind: 'reddwarf', mass: 0.184, name: 'GJ 1128', parallax: 153.778, planets: [], ra: 145.7229, radius: 0.217, spectral: 'M4.5V', temperature: 3110 },
	/** The archive lists HD 219134 f, HD 219134 g as confirmed but flags them controversial. */
	{
		absMagnitude: 6.49,
		dec: 57.1684,
		id: 'hd_219134',
		kind: 'sunlike',
		mass: 0.779,
		name: 'HD 219134',
		parallax: 152.864,
		planets: [
			{ distance: 0.03754, mass: 4.608, name: 'HD 219134 b', period: 3.093 },
			{ distance: 0.06322, mass: 4.244, name: 'HD 219134 c', period: 6.765 },
			{ distance: 0.1416, mass: 7.3, name: 'HD 219134 f', period: 22.72 },
			{ distance: 0.2294, mass: 16.17, name: 'HD 219134 d', period: 46.86 },
			{ distance: 0.3753, mass: 10.81, name: 'HD 219134 g', period: 94.2 },
			{ distance: 3.11, mass: 108.1, name: 'HD 219134 h', period: 2247 },
		],
		ra: 348.3165,
		radius: 0.753,
		spectral: 'K3V',
		temperature: 4798,
	},
	/** Derived: mass, radius and temperature from the M4V dwarf sequence. */
	{ absMagnitude: 13.62, dec: -38.3749, id: 'gj_3737', kind: 'reddwarf', mass: 0.23, name: 'GJ 3737', parallax: 150.1015, planets: [], ra: 189.7068, radius: 0.274, spectral: 'M4', temperature: 3210 },
	/** Derived: mass, radius and temperature from the M3V dwarf sequence. */
	{ absMagnitude: 10.88, dec: 22.833, id: 'gliese_408', kind: 'reddwarf', mass: 0.37, name: 'Gliese 408', parallax: 148.2442, planets: [], ra: 165.0178, radius: 0.361, spectral: 'M3', temperature: 3430 },
	/** Derived: mass, radius and temperature from the G8V dwarf sequence. Binary: also a BY Draconis variable (SIMBAD), the companion wins. */
	{ absMagnitude: 5.39, dec: 19.1005, id: 'xi_bootis', kind: 'binary', mass: 0.94, name: 'Xi Bootis', parallax: 148.0695, planets: [], ra: 222.8474, radius: 0.914, spectral: 'G8V+K4V', temperature: 5480 },
	/** Derived: mass, radius and temperature from the M5V dwarf sequence. */
	{ absMagnitude: 13.68, dec: 8.7757, id: 'gliese_299', kind: 'reddwarf', mass: 0.162, name: 'Gliese 299', parallax: 147.7218, planets: [], ra: 122.9894, radius: 0.196, spectral: 'M5V', temperature: 3060 },
	/** Derived: mass, radius and temperature from the M4V dwarf sequence. */
	{ absMagnitude: 11.17, dec: 17.6433, id: 'gliese_829', kind: 'reddwarf', mass: 0.23, name: 'Gliese 829', parallax: 147.5426, planets: [], ra: 322.4033, radius: 0.274, spectral: 'M4', temperature: 3210 },
	/** Spectral type from SIMBAD. Parallax from the Gliese catalogue. Derived: mass, radius and temperature from the M3.5V dwarf sequence. */
	{ absMagnitude: 11.73, dec: 8.4754, id: 'gj_3522', kind: 'reddwarf', mass: 0.27, name: 'GJ 3522', parallax: 146.97, planets: [], ra: 134.7335, radius: 0.3, spectral: 'M3.5V', temperature: 3270 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the K4V dwarf sequence. The archive lists GJ 667 C e, GJ 667 C g, GJ 667 C f as confirmed but flags them controversial. Sunlike: a companion 100 AU away (projected), kept single. */
	{
		absMagnitude: 6.74,
		dec: -34.9898,
		id: 'gliese_667',
		kind: 'sunlike',
		mass: 0.73,
		name: 'Gliese 667',
		parallax: 146.29,
		planets: [
			{ distance: 0.05043, mass: 5.68, name: 'GJ 667 C b', period: 7.203 },
			{ distance: 0.125, mass: 3.8, name: 'GJ 667 C c', period: 28.14 },
			{ distance: 0.156, mass: 2.7, name: 'GJ 667 C f', period: 39.03 },
			{ distance: 0.213, mass: 2.7, name: 'GJ 667 C e', period: 62.24 },
			{ distance: 0.549, mass: 4.6, name: 'GJ 667 C g', period: 256.2 },
		],
		ra: 259.7376,
		radius: 0.713,
		spectral: 'K4V',
		temperature: 4600,
	},
	/** Spectral type from SIMBAD. */
	{
		absMagnitude: 11.22,
		dec: -16.5934,
		id: 'gj_3193',
		kind: 'reddwarf',
		mass: 0.257,
		name: 'GJ 3193',
		parallax: 145.7324,
		planets: [
			{ distance: 0.02661, mass: 1.54, name: 'LTT 1445 A c', period: 3.124 },
			{ distance: 0.0381, mass: 2.73, name: 'LTT 1445 A b', period: 5.359 },
		],
		ra: 45.4641,
		radius: 0.265,
		spectral: 'M3V',
		temperature: 3340,
	},
	/** Derived: mass, radius and temperature from the M2V dwarf sequence. */
	{ absMagnitude: 9.5, dec: 16.5534, id: 'gliese_880', kind: 'reddwarf', mass: 0.44, name: 'Gliese 880', parallax: 145.6626, planets: [], ra: 344.1451, radius: 0.446, spectral: 'M2', temperature: 3560 },
	/** Derived: mass, radius and temperature from the M4V dwarf sequence. */
	{ absMagnitude: 12.43, dec: 6.8081, id: 'gliese_402', kind: 'reddwarf', mass: 0.23, name: 'Gliese 402', parallax: 143.5952, planets: [], ra: 162.717, radius: 0.274, spectral: 'M4', temperature: 3210 },
	{
		absMagnitude: 10.41,
		dec: 0.841,
		id: 'gliese_393',
		kind: 'reddwarf',
		mass: 0.426,
		name: 'Gliese 393',
		parallax: 142.1366,
		planets: [
			{ distance: 0.05402, mass: 1.71, name: 'GJ 393 b', period: 7.027 },
		],
		ra: 157.2315,
		radius: 0.426,
		spectral: 'M2',
		temperature: 3579,
	},
	/** Derived: mass, radius and temperature from the M2V dwarf sequence. */
	{ absMagnitude: 9.31, dec: 62.1544, id: 'gliese_809', kind: 'reddwarf', mass: 0.44, name: 'Gliese 809', parallax: 142.0773, planets: [], ra: 313.3324, radius: 0.446, spectral: 'M2V', temperature: 3560 },
	/** Spectral type from SIMBAD. V magnitude from Gaia G and the G-V of the M5V dwarf sequence. Derived: mass, radius and temperature from the M5V dwarf sequence. */
	{ absMagnitude: 13.29, dec: 38.218, id: 'lspm_j2146_3813', kind: 'reddwarf', mass: 0.162, name: 'LSPM J2146+3813', parallax: 141.9419, planets: [], ra: 326.592, radius: 0.196, spectral: 'M5V', temperature: 3060 },
	/** Derived: mass, radius and temperature from the M8V dwarf sequence. */
	{ absMagnitude: 17.81, dec: -28.1654, id: 'gj_3877', kind: 'reddwarf', mass: 0.085, name: 'GJ 3877', parallax: 141.8623, planets: [], ra: 224.1601, radius: 0.114, spectral: 'M8V', temperature: 2570 },
	/** Spectral type from SIMBAD. Derived: mass, radius and temperature from the M4.5V dwarf sequence. */
	{ absMagnitude: 14.32, dec: -53.604, id: 'gj_1068', kind: 'reddwarf', mass: 0.184, name: 'GJ 1068', parallax: 140.694, planets: [], ra: 62.6146, radius: 0.217, spectral: 'M4.5V', temperature: 3110 },
	/** Derived: mass, radius and temperature from the M5V dwarf sequence. */
	{ absMagnitude: 15.41, dec: -2.3904, id: 'gj_1286', kind: 'reddwarf', mass: 0.162, name: 'GJ 1286', parallax: 139.3577, planets: [], ra: 353.7942, radius: 0.196, spectral: 'M5', temperature: 3060 },
	/** Derived: mass, radius and temperature from the K3V dwarf sequence. */
	{ absMagnitude: 6.49, dec: 6.8869, id: '268_g_ceti', kind: 'sunlike', mass: 0.78, name: '268 G. Ceti', parallax: 138.34, planets: [], ra: 39.0204, radius: 0.755, spectral: 'K3V', temperature: 4830 },
	{
		absMagnitude: 13.95,
		dec: -17.6074,
		id: 'gj_4274',
		kind: 'reddwarf',
		mass: 0.18,
		name: 'GJ 4274',
		parallax: 138.2534,
		planets: [
			{ distance: 0.0153, mass: 2.97, name: 'GJ 4274 b', period: 1.634 },
			{ distance: 0.186, mass: 8.39, name: 'GJ 4274 c', period: 69.57 },
		],
		ra: 335.7777,
		radius: 0.19,
		spectral: 'M4',
		temperature: 3228,
	},
	/** Derived: mass, radius and temperature from the K2V dwarf sequence. */
	{ absMagnitude: 6.38, dec: 5.2806, id: '96_g_piscium', kind: 'sunlike', mass: 0.82, name: '96 G. Piscium', parallax: 134.4948, planets: [], ra: 12.0957, radius: 0.783, spectral: 'K2V', temperature: 5100 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass and temperature from the G2V dwarf sequence, radius from luminosity. */
	{ absMagnitude: 3.46, dec: -77.2542, id: 'beta_hydri', kind: 'sunlike', mass: 1, name: 'Beta Hydri', parallax: 134.07, planets: [], ra: 6.4187, radius: 1.88, spectral: 'G2IV', temperature: 5770 },
	/** Derived: mass, radius and temperature from the M3V dwarf sequence. */
	{ absMagnitude: 12.37, dec: 43.6814, id: 'gj_3991', kind: 'reddwarf', mass: 0.37, name: 'GJ 3991', parallax: 131.6437, planets: [], ra: 257.3811, radius: 0.361, spectral: 'M3', temperature: 3430 },
	/** Derived: mass, radius and temperature from the K4V dwarf sequence. */
	{ absMagnitude: 7.08, dec: -31.5656, id: 'gliese_879', kind: 'active', mass: 0.73, name: 'Gliese 879', parallax: 131.5801, planets: [], ra: 344.1001, radius: 0.713, spectral: 'K4Vp', temperature: 4600 },
	/** Spectral type from SIMBAD. V magnitude from Gaia G and the G-V of the M5V dwarf sequence. Derived: mass, radius and temperature from the M5V dwarf sequence. */
	{ absMagnitude: 14.59, dec: 7.6892, id: 'g_141_36', kind: 'reddwarf', mass: 0.162, name: 'G 141-36', parallax: 131.2911, planets: [], ra: 282.0731, radius: 0.196, spectral: 'M5.0V', temperature: 3060 },
	{
		absMagnitude: 9.64,
		dec: 10.3772,
		id: 'gliese_514',
		kind: 'reddwarf',
		mass: 0.51,
		name: 'Gliese 514',
		parallax: 131.1409,
		planets: [
			{ distance: 0.422, mass: 5.2, name: 'GJ 514 b', period: 140.4 },
		],
		ra: 202.4991,
		radius: 0.5,
		spectral: 'M1V',
		temperature: 3728,
	},
	/** Parallax from HYG v4.1. Derived: mass, radius and temperature from the M3V dwarf sequence. */
	{ absMagnitude: 11.55, dec: -16.5908, id: 'gj_3192', kind: 'reddwarf', mass: 0.37, name: 'GJ 3192', parallax: 130.9998, planets: [], ra: 45.4598, radius: 0.361, spectral: 'M3', temperature: 3430 },
	/** Spectral type from SIMBAD. Derived: mass, radius and temperature from the M4.5V dwarf sequence. */
	{ absMagnitude: 14.06, dec: 66.1922, id: 'gj_4053', kind: 'reddwarf', mass: 0.184, name: 'GJ 4053', parallax: 130.873, planets: [], ra: 274.7309, radius: 0.217, spectral: 'M4.5Ve', temperature: 3110 },
	/** Derived: mass, radius and temperature from the K1V dwarf sequence. */
	{ absMagnitude: 5.82, dec: 20.2685, id: '107_piscium', kind: 'sunlike', mass: 0.86, name: '107 Piscium', parallax: 130.8234, planets: [], ra: 25.6241, radius: 0.797, spectral: 'K1V', temperature: 5170 },
	/** Derived: mass, radius and temperature from the G5V dwarf sequence. */
	{ absMagnitude: 5.74, dec: 54.9203, id: 'mu_cassiopeiae', kind: 'binary', mass: 0.98, name: 'Mu Cassiopeiae', parallax: 130.2881, planets: [], ra: 17.0622, radius: 0.977, spectral: 'G5Vp', temperature: 5660 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A0V dwarf sequence. */
	{ absMagnitude: 0.6, dec: 38.7837, id: 'vega', kind: 'hot', mass: 2.18, name: 'Vega', parallax: 130.23, planets: [], ra: 279.2346, radius: 2.19, spectral: 'A0V', temperature: 9700 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A3V dwarf sequence. */
	{ absMagnitude: 1.74, dec: -29.6222, id: 'fomalhaut', kind: 'hot', mass: 1.86, name: 'Fomalhaut', parallax: 129.81, planets: [], ra: 344.4126, radius: 1.86, spectral: 'A3V', temperature: 8600 },
	/** Derived: mass, radius and temperature from the K7V dwarf sequence. */
	{ absMagnitude: 8.1, dec: 2.1114, id: 'gliese_673', kind: 'sunlike', mass: 0.64, name: 'Gliese 673', parallax: 129.6804, planets: [], ra: 261.4385, radius: 0.63, spectral: 'K7V', temperature: 4100 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the F7V dwarf sequence. */
	{ absMagnitude: 4.02, dec: 72.7328, id: 'chi_draconis', kind: 'binary', mass: 1.21, name: 'Chi Draconis', parallax: 124.11, planets: [], ra: 275.261, radius: 1.32, spectral: 'F7V', temperature: 6280 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the F6V dwarf sequence. */
	{ absMagnitude: 3.66, dec: 6.9613, id: 'pi3_orionis', kind: 'sunlike', mass: 1.25, name: 'Pi3 Orionis', parallax: 123.94, planets: [], ra: 72.46, radius: 1.36, spectral: 'F6V', temperature: 6350 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DAP9 index. */
	{ absMagnitude: 14.55, dec: 5.3646, id: 'gj_1087', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1087', parallax: 123.2416, planets: [], ra: 89.1056, radius: 0.0122, spectral: 'DAP9', temperature: 5600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DQ9 index. */
	{ absMagnitude: 14.52, dec: -67.7919, id: 'gliese_293', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 293', parallax: 122.4457, planets: [], ra: 118.2804, radius: 0.0124, spectral: 'DQ9', temperature: 5600 },
	/** Derived: mass, radius and temperature from the K0V dwarf sequence. Sunlike: a companion 94 AU away (projected), kept single. */
	{ absMagnitude: 6.19, dec: -56.1964, id: 'p_eridani', kind: 'sunlike', mass: 0.88, name: 'p Eridani', parallax: 122.0035, planets: [], ra: 24.9475, radius: 0.813, spectral: 'K0V', temperature: 5270 },
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 8.3, dec: -22.5243, id: 'gliese_884', kind: 'sunlike', mass: 0.7, name: 'Gliese 884', parallax: 121.5045, planets: [], ra: 345.0674, radius: 0.701, spectral: 'K5/M0V', temperature: 4440 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA5 index. */
	{ absMagnitude: 13.45, dec: -43.166, id: 'gliese_915', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 915', parallax: 120.0483, planets: [], ra: 0.5409, radius: 0.0068, spectral: 'DA5', temperature: 10080 },
	/** Derived: mass and temperature from the G5V dwarf sequence, radius from luminosity. */
	{ absMagnitude: 3.81, dec: 27.7207, id: 'mu_herculis', kind: 'sunlike', mass: 0.98, name: 'Mu Herculis', parallax: 119.9248, planets: [], ra: 266.6148, radius: 1.67, spectral: 'G5IV', temperature: 5660 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DZ9 index. */
	{ absMagnitude: 15.04, dec: 3.6796, id: 'gliese_518', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 518', parallax: 119.798, planets: [], ra: 204.1351, radius: 0.00975, spectral: 'DZ9', temperature: 5600 },
	/** Derived: mass, radius and temperature from the G0V dwarf sequence. */
	{ absMagnitude: 4.6, dec: 41.3575, id: 'beta_canum_venaticorum', kind: 'binary', mass: 1.06, name: 'Beta Canum Venaticorum', parallax: 118.0266, planets: [], ra: 188.4362, radius: 1.1, spectral: 'G0V', temperature: 5930 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA6 index. */
	{ absMagnitude: 12.23, dec: -32.9416, id: 'gliese_318', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 318', parallax: 117.4479, planets: [], ra: 130.3881, radius: 0.0152, spectral: 'DA6', temperature: 8400 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DZ9 index. */
	{ absMagnitude: 15.99, dec: -6.7823, id: 'gj_1276', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1276', parallax: 117.1824, planets: [], ra: 343.4722, radius: 0.00629, spectral: 'DZ9+', temperature: 5600 },
	{
		absMagnitude: 5.08,
		dec: -18.3112,
		id: '61_virginis',
		kind: 'sunlike',
		mass: 0.942,
		name: '61 Virginis',
		parallax: 117.1726,
		planets: [
			{ distance: 0.0502, mass: 5.1, name: '61 Vir b', period: 4.215 },
			{ distance: 0.2175, mass: 18.2, name: '61 Vir c', period: 38.02 },
			{ distance: 0.476, mass: 22.9, name: '61 Vir d', period: 123 },
		],
		ra: 199.6014,
		radius: 0.963,
		spectral: 'G5V',
		temperature: 5577,
	},
	/** Derived: mass, radius and temperature from the F9V dwarf sequence. */
	{ absMagnitude: 4.56, dec: -64.8748, id: 'zeta_tucanae', kind: 'sunlike', mass: 1.13, name: 'Zeta Tucanae', parallax: 116.1826, planets: [], ra: 5.0121, radius: 1.17, spectral: 'F9V', temperature: 6050 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the G0V dwarf sequence. */
	{ absMagnitude: 4.7, dec: 20.2762, id: 'chi1_orionis', kind: 'binary', mass: 1.06, name: 'Chi1 Orionis', parallax: 115.43, planets: [], ra: 88.5958, radius: 1.1, spectral: 'G0V', temperature: 5930 },
	/** Derived: mass, radius and temperature from the K3V dwarf sequence. */
	{ absMagnitude: 6.87, dec: -5.1737, id: 'gliese_250', kind: 'sunlike', mass: 0.78, name: 'Gliese 250', parallax: 114.38, planets: [], ra: 103.0752, radius: 0.755, spectral: 'K3V', temperature: 4830 },
	/** Spectral type from SIMBAD, HYG's M0V is too faint for its absolute magnitude. Derived: mass, radius and temperature from the G9V dwarf sequence. Sunlike: a companion 92 AU away (projected), kept single. */
	{ absMagnitude: 5.75, dec: -46.6362, id: 'gliese_666', kind: 'sunlike', mass: 0.9, name: 'Gliese 666', parallax: 113.7513, planets: [], ra: 259.7648, radius: 0.853, spectral: 'G9V', temperature: 5380 },
	{
		absMagnitude: 6,
		dec: -27.033,
		id: 'gliese_785',
		kind: 'sunlike',
		mass: 0.8,
		name: 'Gliese 785',
		parallax: 113.4872,
		planets: [
			{ distance: 0.32, mass: 16.9, name: 'HD 192310 b', period: 74.72 },
			{ distance: 1.18, mass: 24, name: 'HD 192310 c', period: 525.8 },
		],
		ra: 303.8221,
		radius: 0.858,
		spectral: 'K3V',
		temperature: 5166,
	},
	/** Derived: mass, radius and temperature from the K3V dwarf sequence. */
	{ absMagnitude: 6.49, dec: -5.7537, id: 'gliese_183', kind: 'sunlike', mass: 0.78, name: 'Gliese 183', parallax: 113.0715, planets: [], ra: 75.2042, radius: 0.755, spectral: 'K3V', temperature: 4830 },
	/** Derived: mass, radius and temperature from the F7V dwarf sequence. */
	{ absMagnitude: 3.84, dec: -22.4484, id: 'gamma_leporis', kind: 'sunlike', mass: 1.21, name: 'Gamma Leporis', parallax: 112.296, planets: [], ra: 86.1159, radius: 1.32, spectral: 'F7V', temperature: 6280 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass and temperature from the K0V dwarf sequence, radius from luminosity. */
	{ absMagnitude: 3.74, dec: -9.7634, id: 'delta_eridani', kind: 'sunlike', mass: 0.88, name: 'Delta Eridani', parallax: 110.61, planets: [], ra: 55.8121, radius: 2.08, spectral: 'K0IV', temperature: 5270 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DQ9 index. */
	{ absMagnitude: 14.74, dec: -22.3507, id: 'gj_2012', kind: 'whitedwarf', mass: 0.6, name: 'GJ 2012', parallax: 109.9705, planets: [], ra: 10.3564, radius: 0.0112, spectral: 'DQ9', temperature: 5600 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the G0V dwarf sequence. */
	{ absMagnitude: 4.43, dec: 27.8782, id: 'beta_comae_berenices', kind: 'sunlike', mass: 1.06, name: 'Beta Comae Berenices', parallax: 109.54, planets: [], ra: 197.9686, radius: 1.1, spectral: 'G0V', temperature: 5930 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DZQ6 index. */
	{ absMagnitude: 13.19, dec: -17.4133, id: 'gliese_283', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 283', parallax: 109.3803, planets: [], ra: 115.0852, radius: 0.00975, spectral: 'DZQ6', temperature: 8400 },
	/** Derived: mass, radius and temperature from the G8V dwarf sequence. */
	{ absMagnitude: 6.61, dec: 37.7187, id: 'groombridge_1830', kind: 'sunlike', mass: 0.94, name: 'Groombridge 1830', parallax: 109.0635, planets: [], ra: 178.2423, radius: 0.914, spectral: 'G8Vp', temperature: 5480 },
	/** Derived: mass, radius and temperature from the F6V dwarf sequence. */
	{ absMagnitude: 4.38, dec: -65.3662, id: 'gamma_pavonis', kind: 'sunlike', mass: 1.25, name: 'Gamma Pavonis', parallax: 108.0102, planets: [], ra: 321.6106, radius: 1.36, spectral: 'F6V', temperature: 6350 },
	/** Derived: mass, radius and temperature from the G5V dwarf sequence. */
	{ absMagnitude: 5, dec: 3.3702, id: 'kappa1_ceti', kind: 'active', mass: 0.98, name: 'Kappa1 Ceti', parallax: 107.8023, planets: [], ra: 49.8404, radius: 0.977, spectral: 'G5V', temperature: 5660 },
	/** Derived: mass, radius and temperature from the G3V dwarf sequence. */
	{ absMagnitude: 5.04, dec: -40.5004, id: 'gliese_442', kind: 'sunlike', mass: 0.99, name: 'Gliese 442', parallax: 107.3024, planets: [], ra: 176.6306, radius: 1, spectral: 'G3/G5V', temperature: 5720 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DQ7 index. */
	{ absMagnitude: 13.9, dec: -8.8188, id: 'gj_3306', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3306', parallax: 106.3816, planets: [], ra: 69.4528, radius: 0.0094, spectral: 'DQ7', temperature: 7200 },
	/** Derived: mass, radius and temperature from the K0V dwarf sequence. Sunlike: a companion 146 AU away (projected), kept single. */
	{ absMagnitude: 6.06, dec: -32.8313, id: 'gliese_432', kind: 'sunlike', mass: 0.88, name: 'Gliese 432', parallax: 104.6133, planets: [], ra: 173.6232, radius: 0.813, spectral: 'K0V', temperature: 5270 },
	/** Derived: mass, radius and temperature from the G8V dwarf sequence. */
	{ absMagnitude: 5.4, dec: 34.2016, id: '61_ursae_majoris', kind: 'sunlike', mass: 0.94, name: '61 Ursae Majoris', parallax: 104.4252, planets: [], ra: 175.2626, radius: 0.914, spectral: 'G8V', temperature: 5480 },
	{
		absMagnitude: 10.2,
		dec: -48.6809,
		id: 'gliese_680',
		kind: 'sunlike',
		mass: 0.456,
		name: 'Gliese 680',
		parallax: 103.3445,
		planets: [
			{ distance: 10.14, mass: 7977, name: 'GJ 680 b', period: 17280 },
		],
		ra: 263.8066,
		radius: 0.459,
		spectral: 'K5',
		temperature: 3563,
	},
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA7 index. */
	{ absMagnitude: 13.94, dec: -67.299, id: 'gj_3112', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3112', parallax: 102.943, planets: [], ra: 25.747, radius: 0.00924, spectral: 'DA7', temperature: 7200 },
	/** Derived: mass, radius and temperature from the K7V dwarf sequence. */
	{ absMagnitude: 8.13, dec: 33.5092, id: 'gliese_638', kind: 'sunlike', mass: 0.64, name: 'Gliese 638', parallax: 101.5866, planets: [], ra: 251.2765, radius: 0.63, spectral: 'K7V', temperature: 4100 },
	{
		absMagnitude: 9.59,
		dec: 62.345,
		id: 'gliese_49',
		kind: 'sunlike',
		mass: 0.515,
		name: 'Gliese 49',
		parallax: 101.4563,
		planets: [
			{ distance: 0.0905, mass: 5.63, name: 'Gl 49 b', period: 13.85 },
		],
		ra: 15.6599,
		radius: 0.511,
		spectral: 'K5V',
		temperature: 3805,
	},
	/** Derived: mass, radius and temperature from the K2V dwarf sequence. */
	{ absMagnitude: 5.79, dec: -2.3246, id: '12_ophiuchi', kind: 'active', mass: 0.82, name: '12 Ophiuchi', parallax: 101.0719, planets: [], ra: 249.0894, radius: 0.783, spectral: 'K2V', temperature: 5100 },
	/** Derived: mass, radius and temperature from the K8V dwarf sequence. */
	{ absMagnitude: 8.64, dec: 52.8936, id: 'gliese_172', kind: 'sunlike', mass: 0.62, name: 'Gliese 172', parallax: 100.9487, planets: [], ra: 69.4201, radius: 0.615, spectral: 'K8V', temperature: 3990 },
	/** Derived: mass, radius and temperature from the K0V dwarf sequence. */
	{ absMagnitude: 5.62, dec: 63.8525, id: 'gliese_75', kind: 'active', mass: 0.88, name: 'Gliese 75', parallax: 99.5902, planets: [], ra: 26.935, radius: 0.813, spectral: 'K0V', temperature: 5270 },
	/** Derived: mass, radius and temperature from the K3V dwarf sequence. */
	{ absMagnitude: 6.48, dec: 61.4929, id: 'hd_122064', kind: 'sunlike', mass: 0.78, name: 'HD 122064', parallax: 99.3548, planets: [], ra: 209.3837, radius: 0.755, spectral: 'K3V', temperature: 4830 },
	/** Derived: mass, radius and temperature from the K4V dwarf sequence. */
	{ absMagnitude: 6.95, dec: -27.707, id: 'gliese_453', kind: 'sunlike', mass: 0.73, name: 'Gliese 453', parallax: 98.3246, planets: [], ra: 179.4845, radius: 0.713, spectral: 'K4V', temperature: 4600 },
	/** Derived: mass, radius and temperature from the G5V dwarf sequence. */
	{ absMagnitude: 5.03, dec: -74.753, id: 'alpha_mensae', kind: 'sunlike', mass: 0.98, name: 'Alpha Mensae', parallax: 97.9158, planets: [], ra: 92.5595, radius: 0.977, spectral: 'G5V', temperature: 5660 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DXP7 index. */
	{ absMagnitude: 13.79, dec: 53.4255, id: 'gliese_339_1', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 339.1', parallax: 97.3811, planets: [], ra: 138.9987, radius: 0.0099, spectral: 'DXP7', temperature: 7200 },
	/** Parallax from Hipparcos (van Leeuwen 2007). */
	{
		absMagnitude: 1.08,
		dec: 28.0262,
		id: 'pollux',
		kind: 'giant',
		mass: 2,
		name: 'Pollux',
		parallax: 96.54,
		planets: [
			{ distance: 1.64, mass: 731, name: 'HD 62509 b', period: 589.6 },
		],
		ra: 116.3292,
		radius: 8.9,
		spectral: 'K0III',
		temperature: 4893,
	},
	/** Derived: mass, radius and temperature from the K1V dwarf sequence. */
	{ absMagnitude: 5.97, dec: -12.7697, id: 'gliese_117', kind: 'active', mass: 0.86, name: 'Gliese 117', parallax: 96.52, planets: [], ra: 43.1338, radius: 0.797, spectral: 'K1V', temperature: 5170 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 11.31, dec: -68.6009, id: 'gliese_127_1', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 127.1', parallax: 96.223, planets: [], ra: 47.6291, radius: 0.0187, spectral: 'DA', temperature: 9824 },
	/** Parallax from the Gliese catalogue. Derived: mass, radius and temperature from the G0V dwarf sequence. Binary: a companion at the same catalogue position. Binary: also emission in its G0Ve type, the companion wins. */
	{ absMagnitude: 4.24, dec: 31.5288, id: 'xi_ursae_majoris', kind: 'binary', mass: 1.06, name: 'Xi Ursae Majoris', parallax: 95.9997, planets: [], ra: 169.5468, radius: 1.1, spectral: 'G0Ve', temperature: 5930 },
	{
		absMagnitude: 9.62,
		dec: -2.6549,
		id: 'gliese_536',
		kind: 'sunlike',
		mass: 0.528,
		name: 'Gliese 536',
		parallax: 95.9989,
		planets: [
			{ distance: 0.0668, mass: 6.37, name: 'GJ 536 b', period: 8.709 },
			{ distance: 0.1617, mass: 5.89, name: 'GJ 536 c', period: 32.76 },
		],
		ra: 210.2633,
		radius: 0.529,
		spectral: 'K5',
		temperature: 3641,
	},
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 7.6, dec: -5.0665, id: 'gliese_653', kind: 'sunlike', mass: 0.7, name: 'Gliese 653', parallax: 95.6025, planets: [], ra: 256.2642, radius: 0.701, spectral: 'K5V', temperature: 4440 },
	/** Derived: mass, radius and temperature from the G0V dwarf sequence. */
	{ absMagnitude: 3.93, dec: 49.6133, id: 'iota_persei', kind: 'sunlike', mass: 1.06, name: 'Iota Persei', parallax: 94.5412, planets: [], ra: 47.2651, radius: 1.1, spectral: 'G0V', temperature: 5930 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the K0V dwarf sequence. */
	{ absMagnitude: 8.33, dec: 47.778, id: 'gliese_508', kind: 'binary', mass: 0.88, name: 'Gliese 508', parallax: 93.4, planets: [], ra: 199.9401, radius: 0.813, spectral: 'K0', temperature: 5270 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass and temperature from the F9V dwarf sequence, radius from luminosity. */
	{ absMagnitude: 2.66, dec: 31.6027, id: 'zeta_herculis', kind: 'binary', mass: 1.13, name: 'Zeta Herculis', parallax: 93.32, planets: [], ra: 250.3217, radius: 2.43, spectral: 'F9IV', temperature: 6050 },
	{
		absMagnitude: 5.96,
		dec: -50.8237,
		id: 'gliese_86',
		kind: 'sunlike',
		mass: 0.93,
		name: 'Gliese 86',
		parallax: 92.9251,
		planets: [
			{ distance: 0.11, mass: 1405, name: 'GJ 86 b', period: 15.76 },
		],
		ra: 32.6051,
		radius: 0.77,
		spectral: 'K0V',
		temperature: 5182,
	},
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the G0V dwarf sequence. */
	{ absMagnitude: 4.68, dec: 34.2242, id: 'delta_trianguli', kind: 'binary', mass: 1.06, name: 'Delta Trianguli', parallax: 92.73, planets: [], ra: 34.2629, radius: 1.1, spectral: 'G0V', temperature: 5930 },
	/** Derived: mass, radius and temperature from the K2V dwarf sequence. */
	{ absMagnitude: 12.83, dec: -19.8358, id: 'gj_3820', kind: 'sunlike', mass: 0.82, name: 'GJ 3820', parallax: 92.4957, planets: [], ra: 209.7933, radius: 0.783, spectral: 'K2', temperature: 5100 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC9 index. */
	{ absMagnitude: 15.14, dec: 54.3882, id: 'gj_3182', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3182', parallax: 92.0713, planets: [], ra: 42.1512, radius: 0.00931, spectral: 'DC9', temperature: 5600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA8 index. */
	{ absMagnitude: 14.18, dec: 50.4235, id: 'gj_1004', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1004', parallax: 91.9967, planets: [], ra: 3.0651, radius: 0.011, spectral: 'DA8', temperature: 6300 },
	/** Derived: mass, radius and temperature from the K3V dwarf sequence. */
	{ absMagnitude: 6.17, dec: 75.5446, id: 'gliese_909', kind: 'sunlike', mass: 0.78, name: 'Gliese 909', parallax: 91.7944, planets: [], ra: 358.103, radius: 0.755, spectral: 'K3V', temperature: 4830 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the F8V dwarf sequence. */
	{ absMagnitude: 3.4, dec: 1.7647, id: 'beta_virginis', kind: 'sunlike', mass: 1.18, name: 'Beta Virginis', parallax: 91.5, planets: [], ra: 177.6738, radius: 1.22, spectral: 'F8V', temperature: 6180 },
	/** Spectral type from SIMBAD, HYG's M9 is too faint for its absolute magnitude. Derived: mass, radius and temperature from the K7.5V dwarf sequence. */
	{ absMagnitude: 8.87, dec: 35.7178, id: 'gliese_519', kind: 'sunlike', mass: 0.63, name: 'Gliese 519', parallax: 91.4186, planets: [], ra: 204.3697, radius: 0.623, spectral: 'K7.5V', temperature: 4045 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 12.04, dec: 59.0563, id: 'gj_1206', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1206', parallax: 91.3647, planets: [], ra: 252.1065, radius: 0.0163, spectral: 'DA', temperature: 8486 },
	/** Derived: mass, radius and temperature from the K2V dwarf sequence. Sunlike: a companion 84 AU away (projected), kept single. */
	{
		absMagnitude: 6.29,
		dec: 17.0172,
		id: 'gliese_505',
		kind: 'sunlike',
		mass: 0.82,
		name: 'Gliese 505',
		parallax: 91.0534,
		planets: [
			{ distance: 0.088, mass: 30.83, name: 'HD 115404 A b', period: 10.49 },
			{ distance: 11.36, mass: 3280, name: 'HD 115404 A c', period: 15320 },
		],
		ra: 199.2126,
		radius: 0.783,
		spectral: 'K2V',
		temperature: 5100,
	},
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A3V dwarf sequence. */
	{ absMagnitude: 1.93, dec: 14.5721, id: 'denebola', kind: 'hot', mass: 1.86, name: 'Denebola', parallax: 90.91, planets: [], ra: 177.2649, radius: 1.86, spectral: 'A3V', temperature: 8600 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the K3V dwarf sequence. */
	{ absMagnitude: 6.32, dec: 3.5552, id: 'gliese_688', kind: 'binary', mass: 0.78, name: 'Gliese 688', parallax: 90.91, planets: [], ra: 264.8205, radius: 0.755, spectral: 'K3V', temperature: 4830 },
	/** Derived: mass, radius and temperature from the K0V dwarf sequence. */
	{ absMagnitude: 10.15, dec: -51.8399, id: 'gliese_438', kind: 'sunlike', mass: 0.88, name: 'Gliese 438', parallax: 90.7577, planets: [], ra: 175.8244, radius: 0.813, spectral: 'K0', temperature: 5270 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DQ6 index. */
	{ absMagnitude: 13.03, dec: 20.9979, id: 'gliese_836_5', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 836.5', parallax: 90.5822, planets: [], ra: 325.6682, radius: 0.0105, spectral: 'DQ6', temperature: 8400 },
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 8.67, dec: -22.4349, id: 'gliese_79', kind: 'sunlike', mass: 0.7, name: 'Gliese 79', parallax: 90.444, planets: [], ra: 28.2047, radius: 0.701, spectral: 'K5/M0V', temperature: 4440 },
	/** Derived: mass, radius and temperature from the K2V dwarf sequence. */
	{ absMagnitude: 6.15, dec: 38.4578, id: 'gliese_706', kind: 'sunlike', mass: 0.82, name: 'Gliese 706', parallax: 90.1471, planets: [], ra: 272.4061, radius: 0.783, spectral: 'K2V', temperature: 5100 },
	{
		absMagnitude: 5.65,
		dec: 21.2505,
		id: '54_piscium',
		kind: 'sunlike',
		mass: 0.799,
		name: '54 Piscium',
		parallax: 90.0248,
		planets: [
			{ distance: 0.295, mass: 72.47, name: 'HD 3651 b', period: 62.25 },
		],
		ra: 9.8409,
		radius: 0.872,
		spectral: 'K0V',
		temperature: 5221,
	},
	/** Derived: mass, radius and temperature from the F7V dwarf sequence. */
	{ absMagnitude: 3.86, dec: 49.2284, id: 'theta_persei', kind: 'sunlike', mass: 1.21, name: 'Theta Persei', parallax: 89.685, planets: [], ra: 41.0495, radius: 1.32, spectral: 'F7V', temperature: 6280 },
	/** Derived: mass, radius and temperature from the K2V dwarf sequence. */
	{ absMagnitude: 6.34, dec: -38.8824, id: 'gliese_320', kind: 'sunlike', mass: 0.82, name: 'Gliese 320', parallax: 89.3633, planets: [], ra: 130.8253, radius: 0.783, spectral: 'K2V', temperature: 5100 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DQP8 index. */
	{ absMagnitude: 14.3, dec: -0.172, id: 'gj_1086', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1086', parallax: 89.1556, planets: [], ra: 87.8321, radius: 0.0104, spectral: 'DQP8', temperature: 6300 },
	/** Derived: mass, radius and temperature from the K7V dwarf sequence. */
	{ absMagnitude: 8.05, dec: 21.9227, id: 'gliese_169', kind: 'sunlike', mass: 0.64, name: 'Gliese 169', parallax: 89.0911, planets: [], ra: 67.2505, radius: 0.63, spectral: 'K7V', temperature: 4100 },
	/** Derived: mass and temperature from the G8V dwarf sequence, radius from luminosity. Active: a companion 80 AU away (projected), kept single. */
	{ absMagnitude: 5.15, dec: 35.8101, id: '11_leonis_minoris', kind: 'active', mass: 0.94, name: '11 Leonis Minoris', parallax: 89.0092, planets: [], ra: 143.915, radius: 0.981, spectral: 'G8IV-V', temperature: 5480 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the F6V dwarf sequence. */
	{ absMagnitude: 3.59, dec: 15.6616, id: 'gamma_serpentis', kind: 'sunlike', mass: 1.25, name: 'Gamma Serpentis', parallax: 88.86, planets: [], ra: 239.1132, radius: 1.36, spectral: 'F6V', temperature: 6350 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: -0.31, dec: 19.1824, id: 'arcturus', kind: 'giant', mass: 1.5, name: 'Arcturus', parallax: 88.83, planets: [], ra: 213.9154, radius: 27.6, spectral: 'K2IIIp', temperature: 4234 },
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 7.41, dec: -43.5028, id: 'gliese_370', kind: 'sunlike', mass: 0.7, name: 'Gliese 370', parallax: 88.6874, planets: [], ra: 147.7789, radius: 0.701, spectral: 'K5V', temperature: 4440 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass from a typical giant, radius from luminosity, temperature from the G0V dwarf sequence. Giant: a subgiant of 2.9 solar radii. */
	{ absMagnitude: 2.4, dec: 18.3977, id: 'eta_bootis', kind: 'giant', mass: 1.5, name: 'Eta Bootis', parallax: 87.75, planets: [], ra: 208.6712, radius: 2.87, spectral: 'G0IV', temperature: 5930 },
	/** Derived: mass, radius and temperature from the K7V dwarf sequence. */
	{ absMagnitude: 8.49, dec: 11.3279, id: 'gliese_208', kind: 'active', mass: 0.64, name: 'Gliese 208', parallax: 87.5645, planets: [], ra: 84.1291, radius: 0.63, spectral: 'K7', temperature: 4100 },
	{
		absMagnitude: 6.8,
		dec: -72.7222,
		id: 'gliese_902',
		kind: 'sunlike',
		mass: 0.76,
		name: 'Gliese 902',
		parallax: 87.3807,
		planets: [
			{ distance: 10.8, mass: 1650, name: 'HD 222237 b', period: 14890 },
		],
		ra: 354.905,
		radius: 0.71,
		spectral: 'K3V',
		temperature: 4751,
	},
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the K2V dwarf sequence. Binary: also an RS Canum Venaticorum variable (SIMBAD), the companion wins. */
	{ absMagnitude: 5.69, dec: 19.1528, id: 'gliese_567', kind: 'binary', mass: 0.82, name: 'Gliese 567', parallax: 86.88, planets: [], ra: 223.3491, radius: 0.783, spectral: 'K2V', temperature: 5100 },
	/** Derived: mass, radius and temperature from the K2V dwarf sequence. */
	{ absMagnitude: 7.89, dec: 45.8121, id: 'gliese_4', kind: 'binary', mass: 0.82, name: 'Gliese 4', parallax: 86.8321, planets: [], ra: 1.42, radius: 0.783, spectral: 'K2', temperature: 5100 },
	/** Derived: mass, radius and temperature from the K7V dwarf sequence. Binary: also a BY Draconis variable (SIMBAD), the companion wins. */
	{ absMagnitude: 8.58, dec: -43.7964, id: 'gliese_103', kind: 'binary', mass: 0.64, name: 'Gliese 103', parallax: 86.628, planets: [], ra: 38.594, radius: 0.63, spectral: 'K7V', temperature: 4100 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA6 index. */
	{ absMagnitude: 13.39, dec: -1.0432, id: 'gliese_772', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 772', parallax: 86.5064, planets: [], ra: 299.1227, radius: 0.00893, spectral: 'DA6', temperature: 8400 },
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 8.38, dec: 70.7964, id: 'gliese_325', kind: 'binary', mass: 0.7, name: 'Gliese 325', parallax: 86.3807, planets: [], ra: 133.899, radius: 0.701, spectral: 'K5V', temperature: 4440 },
	/** Derived: mass, radius and temperature from the F7V dwarf sequence. */
	{ absMagnitude: 4.37, dec: -57.4727, id: 'zeta_doradus', kind: 'sunlike', mass: 1.21, name: 'Zeta Doradus', parallax: 85.5233, planets: [], ra: 76.3778, radius: 1.32, spectral: 'F7V', temperature: 6280 },
	/** Derived: mass, radius and temperature from the K3V dwarf sequence. */
	{ absMagnitude: 6.3, dec: -59.379, id: 'gliese_542', kind: 'sunlike', mass: 0.78, name: 'Gliese 542', parallax: 84.6204, planets: [], ra: 214.7712, radius: 0.755, spectral: 'K3V', temperature: 4830 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC7 index. */
	{ absMagnitude: 14.2, dec: 38.7219, id: 'gj_1234', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1234', parallax: 84.271, planets: [], ra: 289.7428, radius: 0.00821, spectral: 'DC7', temperature: 7200 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass and temperature from the A5V dwarf sequence, radius from luminosity. */
	{ absMagnitude: 2.48, dec: -16.1273, id: 'delta_capricorni', kind: 'hot', mass: 1.88, name: 'Delta Capricorni', parallax: 84.27, planets: [], ra: 326.7602, radius: 1.44, spectral: 'A5mF2(IV)', temperature: 8100 },
	{
		absMagnitude: 7.94,
		dec: 30.446,
		id: 'gliese_414',
		kind: 'sunlike',
		mass: 0.65,
		name: 'Gliese 414',
		parallax: 84.2119,
		planets: [
			{ distance: 0.2324, mass: 7.6, name: 'GJ 414 A b', period: 50.8 },
			{ distance: 1.4, mass: 53.83, name: 'GJ 414 A c', period: 749.8 },
		],
		ra: 167.7713,
		radius: 0.68,
		spectral: 'K8V',
		temperature: 4120,
	},
	/** Derived: mass, radius and temperature from the F5V dwarf sequence. */
	{ absMagnitude: 3.39, dec: 25.3451, id: 'iota_pegasi', kind: 'binary', mass: 1.33, name: 'Iota Pegasi', parallax: 84.0054, planets: [], ra: 331.7527, radius: 1.47, spectral: 'F5V', temperature: 6550 },
	{
		absMagnitude: 4.04,
		dec: 7.3531,
		id: 'lambda_serpentis',
		kind: 'binary',
		mass: 1.05,
		name: 'Lambda Serpentis',
		parallax: 83.9214,
		planets: [
			{ distance: 0.1238, mass: 13.63, name: 'HD 141004 b', period: 15.51 },
		],
		ra: 236.6109,
		radius: 1.39,
		spectral: 'G0V',
		temperature: 5885,
	},
	/** Derived: mass, radius and temperature from the F0V dwarf sequence. */
	{ absMagnitude: 2.34, dec: -1.4494, id: 'gamma_virginis', kind: 'binary', mass: 1.61, name: 'Gamma Virginis', parallax: 83.1935, planets: [], ra: 190.4152, radius: 1.73, spectral: 'F0V', temperature: 7220 },
	/** Derived: mass, radius and temperature from the G1V dwarf sequence. */
	{ absMagnitude: 4.84, dec: -62.5064, id: 'zeta2_reticuli', kind: 'sunlike', mass: 1.03, name: 'Zeta2 Reticuli', parallax: 83.0606, planets: [], ra: 49.5496, radius: 1.06, spectral: 'G1V', temperature: 5860 },
	/** Derived: mass, radius and temperature from the F9V dwarf sequence. */
	{ absMagnitude: 4.49, dec: -70.0844, id: 'zeta_trianguli_australis', kind: 'binary', mass: 1.13, name: 'Zeta Trianguli Australis', parallax: 82.8699, planets: [], ra: 247.1163, radius: 1.17, spectral: 'F9V', temperature: 6050 },
	/** Derived: mass, radius and temperature from the K0V dwarf sequence. */
	{ absMagnitude: 5.95, dec: -31.5009, id: 'gliese_309', kind: 'sunlike', mass: 0.88, name: 'Gliese 309', parallax: 82.223, planets: [], ra: 128.215, radius: 0.813, spectral: 'K0V', temperature: 5270 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA6 index. */
	{ absMagnitude: 13.87, dec: -7.5232, id: 'gj_1140', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1140', parallax: 81.553, planets: [], ra: 164.3982, radius: 0.00715, spectral: 'DA6', temperature: 8400 },
	/** Derived: mass, radius and temperature from the K1V dwarf sequence. */
	{ absMagnitude: 5.77, dec: 53.4811, id: 'gliese_211', kind: 'active', mass: 0.86, name: 'Gliese 211', parallax: 81.4987, planets: [], ra: 85.3347, radius: 0.797, spectral: 'K1V', temperature: 5170 },
	/** Derived: mass, radius and temperature from the G3V dwarf sequence. */
	{ absMagnitude: 5.35, dec: 27.0823, id: '85_pegasi', kind: 'binary', mass: 0.99, name: '85 Pegasi', parallax: 81.179, planets: [], ra: 0.5421, radius: 1, spectral: 'G3V', temperature: 5720 },
	/** Derived: mass, radius and temperature from the K7V dwarf sequence. */
	{ absMagnitude: 8.37, dec: -52.6993, id: 'gliese_798', kind: 'sunlike', mass: 0.64, name: 'Gliese 798', parallax: 81.0531, planets: [], ra: 310.5781, radius: 0.63, spectral: 'K7V', temperature: 4100 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass from the F2V dwarf sequence, radius from luminosity, temperature from B-V. Sunlike: class III but 1.8 solar radii from its luminosity, so ruled as a dwarf. */
	{ absMagnitude: 2.37, dec: -63.4307, id: 'beta_trianguli_australis', kind: 'sunlike', mass: 1.46, name: 'Beta Trianguli Australis', parallax: 80.79, planets: [], ra: 238.7862, radius: 1.82, spectral: 'F2III', temperature: 7368 },
	/** Derived: mass, radius and temperature from the G0V dwarf sequence. Binary: a subdwarf, ruled like a dwarf. */
	{ absMagnitude: 12.23, dec: -38.6161, id: 'gliese_732', kind: 'binary', mass: 1.06, name: 'Gliese 732', parallax: 80.4384, planets: [], ra: 283.4247, radius: 1.1, spectral: 'G0VI', temperature: 5930 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 7.91, dec: -19.8045, id: 'gliese_142', kind: 'binary', mass: 0.7, name: 'Gliese 142', parallax: 80.04, planets: [], ra: 51.9683, radius: 0.701, spectral: 'K5V', temperature: 4440 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the G2V dwarf sequence. */
	{ absMagnitude: 4.34, dec: 47.6541, id: '44_bootis', kind: 'binary', mass: 1, name: '44 Bootis', parallax: 79.95, planets: [], ra: 225.9476, radius: 1.01, spectral: 'G2V+G2V', temperature: 5770 },
	/** Derived: mass, radius and temperature from the G0V dwarf sequence. */
	{ absMagnitude: 4.19, dec: 40.0991, id: 'lambda_aurigae', kind: 'sunlike', mass: 1.06, name: 'Lambda Aurigae', parallax: 79.6021, planets: [], ra: 79.7849, radius: 1.1, spectral: 'G0V', temperature: 5930 },
	{
		absMagnitude: 5.45,
		dec: -12.6322,
		id: 'gliese_302',
		kind: 'sunlike',
		mass: 0.86,
		name: 'Gliese 302',
		parallax: 79.4953,
		planets: [
			{ distance: 0.0785, mass: 10.2, name: 'HD 69830 b', period: 8.667 },
			{ distance: 0.186, mass: 11.8, name: 'HD 69830 c', period: 31.56 },
			{ distance: 0.63, mass: 18.1, name: 'HD 69830 d', period: 197 },
		],
		ra: 124.5998,
		radius: 0.887,
		spectral: 'K0V',
		temperature: 5385,
	},
	{
		absMagnitude: 5.46,
		dec: 28.3308,
		id: 'rho1_cancri',
		kind: 'sunlike',
		mass: 1.01,
		name: 'Rho1 Cancri',
		parallax: 79.4482,
		planets: [
			{ distance: 0.01544, mass: 7.99, name: '55 Cnc e', period: 0.7365 },
			{ distance: 0.044, mass: 3.5, name: '55 Cnc B b', period: 6.799 },
			{ distance: 0.118, mass: 264, name: '55 Cnc b', period: 14.65 },
			{ distance: 0.13, mass: 5.3, name: '55 Cnc B c', period: 33.75 },
			{ distance: 0.247, mass: 54.47, name: '55 Cnc c', period: 44.39 },
			{ distance: 0.802, mass: 44.81, name: '55 Cnc f', period: 260.6 },
			{ distance: 5.6, mass: 1232, name: '55 Cnc d', period: 4799 },
		],
		ra: 133.1494,
		radius: 0.98,
		spectral: 'G8V',
		temperature: 5198,
	},
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA7 index. */
	{ absMagnitude: 12.34, dec: -4.9952, id: 'gliese_64', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 64', parallax: 79.2782, planets: [], ra: 24.4962, radius: 0.0194, spectral: 'DA7', temperature: 7200 },
	{
		absMagnitude: 6.94,
		dec: 3.3262,
		id: 'gliese_775',
		kind: 'active',
		mass: 0.77,
		name: 'Gliese 775',
		parallax: 78.6812,
		planets: [
			{ distance: 0.092, mass: 15.5, name: 'HD 190007 b', period: 11.72 },
		],
		ra: 300.696,
		radius: 0.79,
		spectral: 'K4V',
		temperature: 4610,
	},
	/** Derived: mass and temperature from the K0V dwarf sequence, radius from luminosity. */
	{ absMagnitude: 5.01, dec: -10.446, id: 'gliese_454', kind: 'binary', mass: 0.88, name: 'Gliese 454', parallax: 78.3359, planets: [], ra: 180.1852, radius: 1.16, spectral: 'K0IV', temperature: 5270 },
	{
		absMagnitude: 7.24,
		dec: -44.4052,
		id: 'gliese_435',
		kind: 'sunlike',
		mass: 0.653,
		name: 'Gliese 435',
		parallax: 78.247,
		planets: [
			{ distance: 0.046, mass: 0.827, name: 'HD 101581 b', period: 4.466 },
			{ distance: 0.0573, mass: 0.937, name: 'HD 101581 c', period: 6.204 },
		],
		ra: 175.2609,
		radius: 0.63,
		spectral: 'K5V',
		temperature: 4675,
	},
	/** Derived: mass, radius and temperature from the K3V dwarf sequence. */
	{ absMagnitude: 6.67, dec: 5.6551, id: 'gliese_349', kind: 'sunlike', mass: 0.78, name: 'Gliese 349', parallax: 78.2284, planets: [], ra: 142.4784, radius: 0.755, spectral: 'K3V', temperature: 4830 },
	/** Derived: mass, radius and temperature from the K0V dwarf sequence. */
	{ absMagnitude: 5.91, dec: 67.3067, id: 'gliese_675', kind: 'sunlike', mass: 0.88, name: 'Gliese 675', parallax: 78.1941, planets: [], ra: 261.2525, radius: 0.813, spectral: 'K0V', temperature: 5270 },
	/** Derived: mass, radius and temperature from the G8V dwarf sequence. */
	{ absMagnitude: 5.79, dec: -25.9457, id: 'gliese_95', kind: 'sunlike', mass: 0.94, name: 'Gliese 95', parallax: 77.9358, planets: [], ra: 34.7438, radius: 0.914, spectral: 'G8V', temperature: 5480 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DXP5 index. */
	{ absMagnitude: 12.65, dec: 70.6651, id: 'gliese_742', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 742', parallax: 77.687, planets: [], ra: 285.0416, radius: 0.00981, spectral: 'DXP5', temperature: 10080 },
	/** The archive lists HD 147513 b as confirmed but flags it controversial. */
	{
		absMagnitude: 4.82,
		dec: -39.193,
		id: 'gliese_620_1',
		kind: 'active',
		mass: 1.11,
		name: 'Gliese 620.1',
		parallax: 77.5655,
		planets: [
			{ distance: 1.32, mass: 385, name: 'HD 147513 b', period: 528.4 },
		],
		ra: 246.0053,
		radius: 0.98,
		spectral: 'G3/G5V',
		temperature: 5883,
	},
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 7.09, dec: -3.4996, id: 'gliese_204', kind: 'sunlike', mass: 0.7, name: 'Gliese 204', parallax: 77.3774, planets: [], ra: 82.1087, radius: 0.701, spectral: 'K5V', temperature: 4440 },
	/** The archive lists HD 40307 g as confirmed but flags it controversial. */
	{
		absMagnitude: 6.61,
		dec: -60.0235,
		id: 'hd_40307',
		kind: 'sunlike',
		mass: 0.77,
		name: 'HD 40307',
		parallax: 77.3274,
		planets: [
			{ distance: 0.0468, mass: 1189, name: 'HD 40307 b', period: 4.312 },
			{ distance: 0.0799, mass: 1869, name: 'HD 40307 c', period: 9.618 },
			{ distance: 0.1321, mass: 1775, name: 'HD 40307 d', period: 20.43 },
			{ distance: 0.247, mass: 5.2, name: 'HD 40307 f', period: 51.76 },
			{ distance: 0.6, mass: 7.1, name: 'HD 40307 g', period: 197.8 },
		],
		ra: 88.5178,
		radius: 0.717,
		spectral: 'K3V',
		temperature: 4956,
	},
	/** Derived: mass, radius and temperature from the F8V dwarf sequence. */
	{ absMagnitude: 4.26, dec: 55.9805, id: '36_ursae_majoris', kind: 'sunlike', mass: 1.18, name: '36 Ursae Majoris', parallax: 77.2485, planets: [], ra: 157.6569, radius: 1.22, spectral: 'F8V', temperature: 6180 },
	/** Derived: mass, radius and temperature from the G5V dwarf sequence. */
	{ absMagnitude: 5.28, dec: -21.0519, id: 'gliese_722', kind: 'sunlike', mass: 0.98, name: 'Gliese 722', parallax: 76.7405, planets: [], ra: 279.7225, radius: 0.977, spectral: 'G5V', temperature: 5660 },
	/** Parallax from HYG v4.1. Derived: mass, radius and temperature from the B5V dwarf sequence. */
	{ absMagnitude: 9.49, dec: 63.8136, id: 'gj_3106', kind: 'hot', mass: 4.7, name: 'GJ 3106', parallax: 76.7001, planets: [], ra: 25.284, radius: 3.36, spectral: 'B5', temperature: 15700 },
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 7.06, dec: -53.3098, id: 'gliese_167', kind: 'sunlike', mass: 0.7, name: 'Gliese 167', parallax: 76.668, planets: [], ra: 63.9858, radius: 0.701, spectral: 'K5V', temperature: 4440 },
	/** Spectral type from SIMBAD, HYG's M1 is too faint for its absolute magnitude. Parallax from Hipparcos (van Leeuwen 2007). Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: -0.51, dec: 45.998, id: 'capella', kind: 'giant', mass: 1.5, name: 'Capella', parallax: 76.2, planets: [], ra: 79.1723, radius: 14.5, spectral: 'G3III', temperature: 5296 },
	/** Derived: mass, radius and temperature from the K0V dwarf sequence. Binary: a companion at the same catalogue position. */
	{ absMagnitude: 8.57, dec: -12.3056, id: 'gliese_369', kind: 'binary', mass: 0.88, name: 'Gliese 369', parallax: 76.1984, planets: [], ra: 147.6763, radius: 0.813, spectral: 'K0', temperature: 5270 },
	{
		absMagnitude: 8.39,
		dec: -54.5606,
		id: 'gj_1267',
		kind: 'sunlike',
		mass: 0.61,
		name: 'GJ 1267',
		parallax: 76.181,
		planets: [
			{ distance: 0.143, mass: 13, name: 'HD 211970 b', period: 25.2 },
		],
		ra: 335.5678,
		radius: 0.574,
		spectral: 'K7V',
		temperature: 4127,
	},
	/** Derived: mass, radius and temperature from the K7V dwarf sequence. */
	{ absMagnitude: 9.2, dec: -55.6097, id: 'gj_3403', kind: 'sunlike', mass: 0.64, name: 'GJ 3403', parallax: 75.9582, planets: [], ra: 99.9076, radius: 0.63, spectral: 'K7V', temperature: 4100 },
	/** Derived: mass, radius and temperature from the K1V dwarf sequence. */
	{ absMagnitude: 6.21, dec: -18.9088, id: 'gliese_716', kind: 'sunlike', mass: 0.86, name: 'Gliese 716', parallax: 75.8845, planets: [], ra: 277.829, radius: 0.797, spectral: 'K1V', temperature: 5170 },
	/** Derived: mass, radius and temperature from the K7V dwarf sequence. */
	{ absMagnitude: 7.78, dec: -43.4449, id: 'gliese_707', kind: 'sunlike', mass: 0.64, name: 'Gliese 707', parallax: 75.7426, planets: [], ra: 273.089, radius: 0.63, spectral: 'K7V', temperature: 4100 },
	/** Derived: mass, radius and temperature from the K3V dwarf sequence. */
	{ absMagnitude: 7.49, dec: 20.9015, id: 'gliese_174', kind: 'active', mass: 0.78, name: 'Gliese 174', parallax: 75.7228, planets: [], ra: 70.3286, radius: 0.755, spectral: 'K3V', temperature: 4830 },
	/** Derived: mass, radius and temperature from the K3V dwarf sequence. */
	{ absMagnitude: 6.63, dec: 52.9088, id: 'gliese_556', kind: 'sunlike', mass: 0.78, name: 'Gliese 556', parallax: 75.5914, planets: [], ra: 218.3706, radius: 0.755, spectral: 'K3V', temperature: 4830 },
	/** Derived: mass, radius and temperature from the G3V dwarf sequence. */
	{ absMagnitude: 4.88, dec: -16.9345, id: '58_eridani', kind: 'active', mass: 0.99, name: '58 Eridani', parallax: 75.5289, planets: [], ra: 71.9012, radius: 1, spectral: 'G3V', temperature: 5720 },
	/** Derived: mass, radius and temperature from the K4V dwarf sequence. */
	{ absMagnitude: 7.22, dec: -29.6745, id: 'gliese_868', kind: 'sunlike', mass: 0.73, name: 'Gliese 868', parallax: 75.3547, planets: [], ra: 340.1806, radius: 0.713, spectral: 'K4/K5V', temperature: 4600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC9 index. */
	{ absMagnitude: 15.86, dec: -17.7061, id: 'gj_3866', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3866', parallax: 75.2286, planets: [], ra: 221.8533, radius: 0.00668, spectral: 'DC9', temperature: 5600 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass and temperature from the F6V dwarf sequence, radius from luminosity. */
	{ absMagnitude: 2.52, dec: 51.6773, id: 'theta_ursae_majoris', kind: 'binary', mass: 1.25, name: 'Theta Ursae Majoris', parallax: 74.19, planets: [], ra: 143.2157, radius: 2.33, spectral: 'F6IV', temperature: 6350 },
	/** Derived: mass, radius and temperature from the K2V dwarf sequence. */
	{ absMagnitude: 6.4, dec: 26.9799, id: 'gliese_528', kind: 'binary', mass: 0.82, name: 'Gliese 528', parallax: 74.1251, planets: [], ra: 207.2668, radius: 0.783, spectral: 'K2', temperature: 5100 },
	/** Parallax from Hipparcos (van Leeuwen 2007). */
	{
		absMagnitude: 3.45,
		dec: 41.4055,
		id: 'upsilon_andromedae',
		kind: 'binary',
		mass: 1.3,
		name: 'Upsilon Andromedae',
		parallax: 74.12,
		planets: [
			{ distance: 0.05922, mass: 218.5, name: 'ups And b', period: 4.617 },
			{ distance: 0.8278, mass: 4443, name: 'ups And c', period: 241.3 },
			{ distance: 2.513, mass: 3258, name: 'ups And d', period: 1276 },
		],
		ra: 24.1995,
		radius: 1.56,
		spectral: 'F8V',
		temperature: 6157,
	},
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 7.77, dec: 63.8234, id: 'gliese_69', kind: 'sunlike', mass: 0.7, name: 'Gliese 69', parallax: 74.004, planets: [], ra: 25.9209, radius: 0.701, spectral: 'K5V', temperature: 4440 },
	/** Spectral type estimated from B-V. Parallax from HYG v4.1. Derived: mass, radius and temperature from the G4V dwarf sequence. */
	{ absMagnitude: 10.24, dec: 1.8049, id: 'gj_4006', kind: 'sunlike', mass: 0.985, name: 'GJ 4006', parallax: 73.7001, planets: [], ra: 261.5438, radius: 0.991, spectral: 'G4V', temperature: 5680 },
	/** Derived: mass, radius and temperature from the K0V dwarf sequence. */
	{ absMagnitude: 6.86, dec: -57.5705, id: 'gliese_615', kind: 'sunlike', mass: 0.88, name: 'Gliese 615', parallax: 73.5708, planets: [], ra: 243.4541, radius: 0.813, spectral: 'K0V', temperature: 5270 },
	{
		absMagnitude: 7.9,
		dec: -48.4191,
		id: 'gliese_146',
		kind: 'sunlike',
		mass: 0.684,
		name: 'Gliese 146',
		parallax: 73.5289,
		planets: [
			{ distance: 0.051, mass: 5.57, name: 'HD 22496 b', period: 5.091 },
		],
		ra: 53.7534,
		radius: 0.674,
		spectral: 'K7V',
		temperature: 4385,
	},
	/** Derived: mass from a typical giant, radius from luminosity, temperature from the G8V dwarf sequence. Giant: a subgiant of 2.6 solar radii. */
	{ absMagnitude: 3.04, dec: 6.4068, id: 'beta_aquilae', kind: 'giant', mass: 1.5, name: 'Beta Aquilae', parallax: 73.5249, planets: [], ra: 298.8283, radius: 2.59, spectral: 'G8IV', temperature: 5480 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 14.97, dec: 61.0141, id: 'gj_4054', kind: 'whitedwarf', mass: 0.6, name: 'GJ 4054', parallax: 72.9746, planets: [], ra: 275.3289, radius: 0.0154, spectral: 'DC9', temperature: 4816 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the F7V dwarf sequence. */
	{ absMagnitude: 3.44, dec: 5.6263, id: 'iota_piscium', kind: 'sunlike', mass: 1.21, name: 'Iota Piscium', parallax: 72.92, planets: [], ra: 354.9877, radius: 1.32, spectral: 'F7V', temperature: 6280 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the K7V dwarf sequence. */
	{ absMagnitude: 6.53, dec: -61.6476, id: 'gliese_428', kind: 'binary', mass: 0.64, name: 'Gliese 428', parallax: 72.92, planets: [], ra: 171.1694, radius: 0.63, spectral: 'K7V', temperature: 4100 },
	/** Derived: mass, radius and temperature from the K4V dwarf sequence. Active: a companion 52 AU away (projected), kept single. */
	{ absMagnitude: 7.88, dec: -20.4538, id: 'gliese_425', kind: 'active', mass: 0.73, name: 'Gliese 425', parallax: 72.8937, planets: [], ra: 170.3611, radius: 0.713, spectral: 'K4/K5V', temperature: 4600 },
	/** Derived: mass, radius and temperature from the K0V dwarf sequence. */
	{ absMagnitude: 6.69, dec: -60.7288, id: 'gliese_656', kind: 'sunlike', mass: 0.88, name: 'Gliese 656', parallax: 72.8751, planets: [], ra: 257.543, radius: 0.813, spectral: 'K0V', temperature: 5270 },
	/** Derived: mass, radius and temperature from the K0V dwarf sequence. */
	{ absMagnitude: 5.38, dec: 29.0215, id: 'gliese_5', kind: 'active', mass: 0.88, name: 'Gliese 5', parallax: 72.6419, planets: [], ra: 1.6531, radius: 0.813, spectral: 'K0V', temperature: 5270 },
	/** Giant: a subgiant of 4.7 solar radii. */
	{
		absMagnitude: 2.51,
		dec: 77.6323,
		id: 'gamma_cephei',
		kind: 'giant',
		mass: 1.26,
		name: 'Gamma Cephei',
		parallax: 72.5167,
		planets: [
			{ distance: 1.978, mass: 2988, name: 'gam Cep b', period: 904 },
		],
		ra: 354.8373,
		radius: 4.74,
		spectral: 'K1IV',
		temperature: 4775,
	},
	{
		absMagnitude: 4.32,
		dec: 40.4303,
		id: '47_ursae_majoris',
		kind: 'sunlike',
		mass: 1.06,
		name: '47 Ursae Majoris',
		parallax: 72.007,
		planets: [
			{ distance: 2.1, mass: 804.1, name: '47 UMa b', period: 1078 },
			{ distance: 3.6, mass: 171.6, name: '47 UMa c', period: 2391 },
			{ distance: 11.6, mass: 521.2, name: '47 UMa d', period: 14000 },
		],
		ra: 164.8668,
		radius: 1.21,
		spectral: 'G0V',
		temperature: 5872,
	},
	/** Derived: mass, radius and temperature from the F9V dwarf sequence. */
	{ absMagnitude: 3.57, dec: 0.4017, id: '10_tauri', kind: 'sunlike', mass: 1.13, name: '10 Tauri', parallax: 71.837, planets: [], ra: 54.2183, radius: 1.17, spectral: 'F9V', temperature: 6050 },
	/** Derived: mass, radius and temperature from the K2V dwarf sequence. */
	{ absMagnitude: 6.38, dec: -19.1109, id: 'hd_23356', kind: 'sunlike', mass: 0.82, name: 'HD 23356', parallax: 71.7714, planets: [], ra: 55.9806, radius: 0.783, spectral: 'K2V', temperature: 5100 },
	/** Derived: mass, radius and temperature from the K2V dwarf sequence. */
	{ absMagnitude: 6.43, dec: -30.3569, id: 'gliese_42', kind: 'sunlike', mass: 0.82, name: 'Gliese 42', parallax: 71.7496, planets: [], ra: 13.2545, radius: 0.783, spectral: 'K2V', temperature: 5100 },
	/** Derived: mass, radius and temperature from the F8V dwarf sequence. Sunlike: a companion 75 AU away (projected), kept single. */
	{ absMagnitude: 3.07, dec: -28.9876, id: 'alpha_fornacis', kind: 'sunlike', mass: 1.18, name: 'Alpha Fornacis', parallax: 71.4337, planets: [], ra: 48.0187, radius: 1.22, spectral: 'F8V', temperature: 6180 },
	/** Derived: mass, radius and temperature from the K4V dwarf sequence. */
	{ absMagnitude: 7.42, dec: -22.1111, id: 'gliese_529', kind: 'sunlike', mass: 0.73, name: 'Gliese 529', parallax: 71.1116, planets: [], ra: 207.437, radius: 0.713, spectral: 'K4/K5V', temperature: 4600 },
	/** Derived: mass, radius and temperature from the G1V dwarf sequence. */
	{ absMagnitude: 4.62, dec: -53.6271, id: 'gliese_853', kind: 'binary', mass: 1.03, name: 'Gliese 853', parallax: 71.0938, planets: [], ra: 334.5643, radius: 1.06, spectral: 'G1V', temperature: 5860 },
	/** Derived: mass, radius and temperature from the K2V dwarf sequence. */
	{ absMagnitude: 6.44, dec: -3.5975, id: 'gliese_282', kind: 'active', mass: 0.82, name: 'Gliese 282', parallax: 71.0601, planets: [], ra: 114.9972, radius: 0.783, spectral: 'K2V', temperature: 5100 },
	/** Derived: mass, radius and temperature from the K2V dwarf sequence. */
	{ absMagnitude: 7.16, dec: 15.3767, id: 'gliese_481', kind: 'sunlike', mass: 0.82, name: 'Gliese 481', parallax: 70.9148, planets: [], ra: 190.277, radius: 0.783, spectral: 'K2', temperature: 5100 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DQP9 index. */
	{ absMagnitude: 15.71, dec: -20.6826, id: 'gj_3614', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3614', parallax: 70.8814, planets: [], ra: 159.7323, radius: 0.00716, spectral: 'DQP9', temperature: 5600 },
	/** Derived: mass, radius and temperature from the G1V dwarf sequence. */
	{ absMagnitude: 4.74, dec: -8.3694, id: '18_scorpii', kind: 'sunlike', mass: 1.03, name: '18 Scorpii', parallax: 70.7371, planets: [], ra: 243.9053, radius: 1.06, spectral: 'G1V', temperature: 5860 },
	/** Derived: mass, radius and temperature from the K3V dwarf sequence. Binary: also a BY Draconis variable (SIMBAD), the companion wins. */
	{ absMagnitude: 5.47, dec: -23.9411, id: 'gliese_770', kind: 'binary', mass: 0.78, name: 'Gliese 770', parallax: 70.701, planets: [], ra: 298.574, radius: 0.755, spectral: 'K3/K4V', temperature: 4830 },
	/** Derived: mass, radius and temperature from the K2V dwarf sequence. */
	{ absMagnitude: 6.76, dec: -38.9436, id: 'hd_150689', kind: 'sunlike', mass: 0.82, name: 'HD 150689', parallax: 70.3533, planets: [], ra: 251.0626, radius: 0.783, spectral: 'K2V', temperature: 5100 },
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 8.05, dec: 49.9509, id: 'gliese_532', kind: 'sunlike', mass: 0.7, name: 'Gliese 532', parallax: 70.1746, planets: [], ra: 207.9995, radius: 0.701, spectral: 'K5', temperature: 4440 },
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 8.04, dec: -3.6398, id: 'gliese_726', kind: 'sunlike', mass: 0.7, name: 'Gliese 726', parallax: 70.1694, planets: [], ra: 281.8635, radius: 0.701, spectral: 'K5', temperature: 4440 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass from a typical giant, radius from luminosity, temperature from the K0V dwarf sequence. Giant: a subgiant of 3.5 solar radii. */
	{ absMagnitude: 2.64, dec: 61.8388, id: 'eta_cephei', kind: 'giant', mass: 1.5, name: 'Eta Cephei', parallax: 70.1, planets: [], ra: 311.3222, radius: 3.45, spectral: 'K0IV', temperature: 5270 },
	/** Derived: mass, radius and temperature from the F5V dwarf sequence. */
	{ absMagnitude: 3.7, dec: -18.5726, id: 'tau1_eridani', kind: 'binary', mass: 1.33, name: 'Tau1 Eridani', parallax: 70.0459, planets: [], ra: 41.2757, radius: 1.47, spectral: 'F5/F6V', temperature: 6550 },
	/** Derived: mass, radius and temperature from the G8V dwarf sequence. */
	{ absMagnitude: 5.88, dec: 39.1565, id: 'gliese_611', kind: 'sunlike', mass: 0.94, name: 'Gliese 611', parallax: 69.6656, planets: [], ra: 241.237, radius: 0.914, spectral: 'G8V', temperature: 5480 },
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 8.82, dec: 26.2155, id: 'gliese_154', kind: 'sunlike', mass: 0.7, name: 'Gliese 154', parallax: 69.5538, planets: [], ra: 56.5838, radius: 0.701, spectral: 'K5', temperature: 4440 },
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 8.55, dec: 4.5825, id: 'gliese_763', kind: 'sunlike', mass: 0.7, name: 'Gliese 763', parallax: 69.2923, planets: [], ra: 293.666, radius: 0.701, spectral: 'K5', temperature: 4440 },
	/** Derived: mass, radius and temperature from the G0V dwarf sequence. */
	{ absMagnitude: 4.43, dec: 61.8746, id: '26_draconis', kind: 'binary', mass: 1.06, name: '26 Draconis', parallax: 69.2832, planets: [], ra: 263.7475, radius: 1.1, spectral: 'G0V', temperature: 5930 },
	/** Derived: mass, radius and temperature from the G1.5V dwarf sequence. */
	{ absMagnitude: 4.83, dec: 65.0209, id: 'pi1_ursae_majoris', kind: 'active', mass: 1.02, name: 'Pi1 Ursae Majoris', parallax: 69.2576, planets: [], ra: 129.7989, radius: 1.04, spectral: 'G1.5Vb', temperature: 5815 },
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. Sunlike: a companion 94 AU away (projected), kept single. */
	{ absMagnitude: 6.88, dec: 73.4752, id: 'gliese_420', kind: 'sunlike', mass: 0.7, name: 'Gliese 420', parallax: 69.1595, planets: [], ra: 168.8021, radius: 0.701, spectral: 'K5', temperature: 4440 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA8 index. */
	{ absMagnitude: 14.01, dec: 43.2934, id: 'gj_3965', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3965', parallax: 69.0164, planets: [], ra: 248.7526, radius: 0.0119, spectral: 'DA8', temperature: 6300 },
	/** Derived: mass, radius and temperature from the K3V dwarf sequence. */
	{ absMagnitude: 6.2, dec: 51.7593, id: 'gliese_483', kind: 'binary', mass: 0.78, name: 'Gliese 483', parallax: 68.9785, planets: [], ra: 191.0612, radius: 0.755, spectral: 'K3V', temperature: 4830 },
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 9.05, dec: -7.0901, id: 'gliese_875', kind: 'sunlike', mass: 0.7, name: 'Gliese 875', parallax: 68.9698, planets: [], ra: 342.581, radius: 0.701, spectral: 'K5', temperature: 4440 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass and temperature from the A7V dwarf sequence, radius from luminosity. */
	{ absMagnitude: 2.31, dec: 48.0418, id: 'iota_ursae_majoris', kind: 'hot', mass: 1.77, name: 'Iota Ursae Majoris', parallax: 68.92, planets: [], ra: 134.8024, radius: 1.68, spectral: 'A7IV', temperature: 7760 },
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 7.75, dec: 29.6296, id: 'gliese_546', kind: 'sunlike', mass: 0.7, name: 'Gliese 546', parallax: 68.8805, planets: [], ra: 215.4886, radius: 0.701, spectral: 'K5V', temperature: 4440 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the F7V dwarf sequence. */
	{ absMagnitude: 3.23, dec: 51.8507, id: 'theta_bootis', kind: 'sunlike', mass: 1.21, name: 'Theta Bootis', parallax: 68.82, planets: [], ra: 216.2995, radius: 1.32, spectral: 'F7V', temperature: 6280 },
	/** Derived: mass, radius and temperature from the K2V dwarf sequence. */
	{ absMagnitude: 7.12, dec: 17.3241, id: 'gliese_201', kind: 'sunlike', mass: 0.82, name: 'Gliese 201', parallax: 68.8007, planets: [], ra: 80.9099, radius: 0.783, spectral: 'K2', temperature: 5100 },
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 7.78, dec: -16.8456, id: 'gliese_898', kind: 'sunlike', mass: 0.7, name: 'Gliese 898', parallax: 68.769, planets: [], ra: 353.2058, radius: 0.701, spectral: 'K5/M0V', temperature: 4440 },
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 7.31, dec: -32.43, id: 'gj_1177', kind: 'binary', mass: 0.7, name: 'GJ 1177', parallax: 68.6363, planets: [], ra: 206.9256, radius: 0.701, spectral: 'K5/M1V+K5', temperature: 4440 },
	/** Derived: mass, radius and temperature from the F8V dwarf sequence. Binary: also a T Tauri star (SIMBAD), the companion wins. Binary: also a BY Draconis variable (SIMBAD), the companion wins. */
	{ absMagnitude: 4.18, dec: 17.3835, id: '111_tauri', kind: 'binary', mass: 1.18, name: '111 Tauri', parallax: 68.5908, planets: [], ra: 81.1061, radius: 1.22, spectral: 'F8V', temperature: 6180 },
	/** Derived: mass, radius and temperature from the G0V dwarf sequence. */
	{ absMagnitude: 4.56, dec: 32.4677, id: '72_herculis', kind: 'sunlike', mass: 1.06, name: '72 Herculis', parallax: 68.5575, planets: [], ra: 260.1648, radius: 1.1, spectral: 'G0V', temperature: 5930 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the K2V dwarf sequence. Sunlike: a companion 104 AU away (projected), kept single. */
	{ absMagnitude: 5.88, dec: -46.9792, id: 'gliese_269', kind: 'sunlike', mass: 0.82, name: 'Gliese 269', parallax: 68.52, planets: [], ra: 109.3732, radius: 0.783, spectral: 'K2V', temperature: 5100 },
	/** Parallax from Hipparcos. Derived: mass, radius and temperature from the F0V dwarf sequence. */
	{ absMagnitude: 8.91, dec: 10.7484, id: 'hip_28936', kind: 'sunlike', mass: 1.61, name: 'HIP 28936', parallax: 68.4599, planets: [], ra: 91.6113, radius: 1.73, spectral: 'F0', temperature: 7220 },
	/** Derived: mass, radius and temperature from the K0V dwarf sequence. Binary: also a BY Draconis variable (SIMBAD), the companion wins. */
	{ absMagnitude: 5.96, dec: 18.7569, id: 'gliese_233', kind: 'binary', mass: 0.88, name: 'Gliese 233', parallax: 68.4493, planets: [], ra: 96.5427, radius: 0.813, spectral: 'K0', temperature: 5270 },
	/** Derived: mass, radius and temperature from the F5V dwarf sequence. */
	{ absMagnitude: 3.3, dec: -25.2709, id: 'psi_capricorni', kind: 'sunlike', mass: 1.33, name: 'Psi Capricorni', parallax: 68.337, planets: [], ra: 311.5239, radius: 1.47, spectral: 'F5V', temperature: 6550 },
	/** Derived: mass, radius and temperature from the G8V dwarf sequence. */
	{ absMagnitude: 5.53, dec: -23.7739, id: 'gliese_796', kind: 'sunlike', mass: 0.94, name: 'Gliese 796', parallax: 68.1922, planets: [], ra: 310.0489, radius: 0.914, spectral: 'G8/K0V', temperature: 5480 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA7 index. */
	{ absMagnitude: 13.41, dec: 21.3606, id: 'gliese_427', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 427', parallax: 68.0826, planets: [], ra: 171.0565, radius: 0.0118, spectral: 'DA7', temperature: 7200 },
	/** Derived: mass, radius and temperature from the G2V dwarf sequence. */
	{ absMagnitude: 4.12, dec: 42.6134, id: 'gliese_67', kind: 'binary', mass: 1, name: 'Gliese 67', parallax: 68.0244, planets: [], ra: 25.4457, radius: 1.01, spectral: 'G2V', temperature: 5770 },
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 7.22, dec: -42.6242, id: 'gliese_604', kind: 'sunlike', mass: 0.7, name: 'Gliese 604', parallax: 67.8726, planets: [], ra: 239.42, radius: 0.701, spectral: 'K5V', temperature: 4440 },
	{
		absMagnitude: 4.81,
		dec: -48.3176,
		id: 'nu2_lupi',
		kind: 'sunlike',
		mass: 0.87,
		name: 'Nu2 Lupi',
		parallax: 67.8467,
		planets: [
			{ distance: 0.0964, mass: 4.72, name: 'HD 136352 b', period: 11.58 },
			{ distance: 0.1721, mass: 11.24, name: 'HD 136352 c', period: 27.59 },
			{ distance: 0.425, mass: 8.82, name: 'HD 136352 d', period: 107.2 },
		],
		ra: 230.4526,
		radius: 1.06,
		spectral: 'G2V',
		temperature: 5664,
	},
	/** Derived: mass, radius and temperature from the K1V dwarf sequence. */
	{ absMagnitude: 5.87, dec: -25.9487, id: 'gliese_259', kind: 'binary', mass: 0.86, name: 'Gliese 259', parallax: 67.8155, planets: [], ra: 105.3072, radius: 0.797, spectral: 'K1V', temperature: 5170 },
	/** Derived: mass, radius and temperature from the K6V dwarf sequence. */
	{ absMagnitude: 8.75, dec: 34.3894, id: 'gliese_116', kind: 'sunlike', mass: 0.69, name: 'Gliese 116', parallax: 67.7114, planets: [], ra: 43.0292, radius: 0.669, spectral: 'K6', temperature: 4300 },
	/** Derived: mass, radius and temperature from the G5V dwarf sequence. Sunlike: a companion 112 AU away (projected), kept single. */
	{ absMagnitude: 5.01, dec: 2.5152, id: 'psi_serpentis', kind: 'sunlike', mass: 0.98, name: 'Psi Serpentis', parallax: 67.6007, planets: [], ra: 236.0076, radius: 0.977, spectral: 'G5V', temperature: 5660 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC9 index. */
	{ absMagnitude: 14.05, dec: -34.2268, id: 'gj_3001', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3001', parallax: 67.572, planets: [], ra: 0.6672, radius: 0.0154, spectral: 'DC9', temperature: 5600 },
	/** Derived: mass, radius and temperature from the K2V dwarf sequence. */
	{ absMagnitude: 6.29, dec: -50.8454, id: 'gliese_833', kind: 'sunlike', mass: 0.82, name: 'Gliese 833', parallax: 67.5232, planets: [], ra: 324.1713, radius: 0.783, spectral: 'K2V', temperature: 5100 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA3 index. */
	{ absMagnitude: 10.67, dec: 25.064, id: 'gliese_794', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 794', parallax: 67.4719, planets: [], ra: 308.5916, radius: 0.0155, spectral: 'DA3', temperature: 16800 },
	/** Derived: mass, radius and temperature from the K3V dwarf sequence. */
	{ absMagnitude: 6.26, dec: -56.4451, id: 'gliese_613', kind: 'sunlike', mass: 0.78, name: 'Gliese 613', parallax: 67.4698, planets: [], ra: 242.4286, radius: 0.755, spectral: 'K3V', temperature: 4830 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA6 index. */
	{ absMagnitude: 13.1, dec: -49.8184, id: 'gj_2095', kind: 'whitedwarf', mass: 0.6, name: 'GJ 2095', parallax: 67.4454, planets: [], ra: 189.6919, radius: 0.0102, spectral: 'DA6', temperature: 8400 },
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 7.43, dec: -67.7328, id: 'gj_1279', kind: 'sunlike', mass: 0.7, name: 'GJ 1279', parallax: 67.4082, planets: [], ra: 347.4219, radius: 0.701, spectral: 'K5V', temperature: 4440 },
	/** Derived: mass from the K1V dwarf sequence, radius from luminosity, temperature from B-V. Active: class III but 0.8 solar radii from its luminosity, so ruled as a dwarf. */
	{ absMagnitude: 6.02, dec: -65.4486, id: 'hd_36705', kind: 'active', mass: 0.86, name: 'HD 36705', parallax: 67.334, planets: [], ra: 82.1867, radius: 0.759, spectral: 'K1III', temperature: 5192 },
	/** Derived: mass, radius and temperature from the G0V dwarf sequence. */
	{ absMagnitude: 4.33, dec: 32.9013, id: 'gliese_738', kind: 'binary', mass: 1.06, name: 'Gliese 738', parallax: 67.1412, planets: [], ra: 284.2566, radius: 1.1, spectral: 'G0V', temperature: 5930 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass from the A5V dwarf sequence, radius from luminosity, temperature from B-V. Hot: class III but 2.4 solar radii from its luminosity, so ruled as a dwarf. */
	{ absMagnitude: 1.21, dec: 12.56, id: 'rasalhague', kind: 'hot', mass: 1.88, name: 'Rasalhague', parallax: 67.13, planets: [], ra: 263.7336, radius: 2.36, spectral: 'A5III', temperature: 8528 },
	/** Derived: mass and temperature from the G8V dwarf sequence, radius from luminosity. */
	{ absMagnitude: 4.3, dec: 11.9444, id: '31_aquilae', kind: 'sunlike', mass: 0.94, name: '31 Aquilae', parallax: 67.0153, planets: [], ra: 291.2425, radius: 1.45, spectral: 'G8IV', temperature: 5480 },
	{
		absMagnitude: 4.5,
		dec: 31.9237,
		id: '20_leonis_minoris',
		kind: 'sunlike',
		mass: 0.967,
		name: '20 Leonis Minoris',
		parallax: 66.9958,
		planets: [
			{ distance: 0.1916, mass: 9.43, name: 'HD 86728 b', period: 31.15 },
		],
		ra: 150.253,
		radius: 1.24,
		spectral: 'G1V',
		temperature: 5610,
	},
	/** Derived: mass, radius and temperature from the G0V dwarf sequence. */
	{ absMagnitude: 4.06, dec: -23.9156, id: 'gliese_364', kind: 'sunlike', mass: 1.06, name: 'Gliese 364', parallax: 66.8827, planets: [], ra: 145.5602, radius: 1.1, spectral: 'G0V', temperature: 5930 },
	/** Derived: mass, radius and temperature from the F1V dwarf sequence. */
	{ absMagnitude: 2.84, dec: -14.1677, id: 'eta_leporis', kind: 'sunlike', mass: 1.5, name: 'Eta Leporis', parallax: 66.8573, planets: [], ra: 89.1012, radius: 1.68, spectral: 'F1V', temperature: 7020 },
	/** Derived: mass and temperature from the F0V dwarf sequence, radius from luminosity. */
	{ absMagnitude: 3.14, dec: -24.7289, id: 'alpha_corvi', kind: 'sunlike', mass: 1.61, name: 'Alpha Corvi', parallax: 66.7696, planets: [], ra: 182.1034, radius: 1.33, spectral: 'F0IV/V', temperature: 7220 },
	/** Derived: mass, radius and temperature from the K0V dwarf sequence. */
	{ absMagnitude: 8.72, dec: -50.0383, id: 'gliese_240', kind: 'sunlike', mass: 0.88, name: 'Gliese 240', parallax: 66.5043, planets: [], ra: 99.2965, radius: 0.813, spectral: 'K0', temperature: 5270 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass and temperature from the A7V dwarf sequence, radius from luminosity. */
	{ absMagnitude: 1.56, dec: 62.5856, id: 'alderamin', kind: 'hot', mass: 1.77, name: 'Alderamin', parallax: 66.5, planets: [], ra: 319.6445, radius: 2.38, spectral: 'A7IV-V', temperature: 7760 },
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 7.38, dec: 7.0693, id: 'gliese_818', kind: 'sunlike', mass: 0.7, name: 'Gliese 818', parallax: 66.4974, planets: [], ra: 316.3323, radius: 0.701, spectral: 'K5', temperature: 4440 },
	/** Derived: mass and temperature from the G5V dwarf sequence, radius from luminosity. */
	{ absMagnitude: 4.91, dec: -47.552, id: 'gj_1021', kind: 'binary', mass: 0.98, name: 'GJ 1021', parallax: 66.4509, planets: [], ra: 11.4398, radius: 1.01, spectral: 'G5IV', temperature: 5660 },
	/** Derived: mass, radius and temperature from the K7V dwarf sequence. */
	{ absMagnitude: 8.11, dec: 63.9413, id: 'gliese_52', kind: 'sunlike', mass: 0.64, name: 'Gliese 52', parallax: 66.3936, planets: [], ra: 16.7794, radius: 0.63, spectral: 'K7V', temperature: 4100 },
	/** Derived: mass, radius and temperature from the G8V dwarf sequence. */
	{ absMagnitude: 5.37, dec: 10.7868, id: 'gliese_538', kind: 'binary', mass: 0.94, name: 'Gliese 538', parallax: 66.1841, planets: [], ra: 210.8848, radius: 0.914, spectral: 'G8V', temperature: 5480 },
	/** Parallax from HYG v4.1. Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA4 index. */
	{ absMagnitude: 11.41, dec: 55.0993, id: 'gj_3753', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3753', parallax: 66.0001, planets: [], ra: 192.5227, radius: 0.014, spectral: 'DA4', temperature: 12600 },
	/** Parallax from Hipparcos. Derived: mass, radius and temperature from the F5V dwarf sequence. */
	{ absMagnitude: 5.75, dec: 8.8765, id: '38_piscium', kind: 'sunlike', mass: 1.33, name: '38 Piscium', parallax: 65.8501, planets: [], ra: 4.3523, radius: 1.47, spectral: 'F5', temperature: 6550 },
	/** Derived: mass, radius and temperature from the G4V dwarf sequence. */
	{ absMagnitude: 5.06, dec: -4.0946, id: 'gj_1085', kind: 'sunlike', mass: 0.985, name: 'GJ 1085', parallax: 65.7446, planets: [], ra: 87.1456, radius: 0.991, spectral: 'G4V', temperature: 5680 },
	/** The archive lists HD 140901 b as confirmed but flags it controversial. */
	{
		absMagnitude: 5.09,
		dec: -37.9163,
		id: 'gliese_599',
		kind: 'sunlike',
		mass: 0.99,
		name: 'Gliese 599',
		parallax: 65.5889,
		planets: [
			{ distance: 0.085, mass: 15.57, name: 'HD 140901 b', period: 9.024 },
			{ distance: 11.8, mass: 572.1, name: 'HD 140901 c', period: 14390 },
		],
		ra: 236.8715,
		radius: 0.95,
		spectral: 'G6IV',
		temperature: 5610,
	},
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the F6V dwarf sequence. */
	{ absMagnitude: 3.96, dec: 65.1348, id: '19_draconis', kind: 'binary', mass: 1.25, name: '19 Draconis', parallax: 65.54, planets: [], ra: 254.0062, radius: 1.36, spectral: 'F6V', temperature: 6350 },
	/** Derived: mass, radius and temperature from the F8V dwarf sequence. */
	{ absMagnitude: 4.05, dec: -45.5317, id: 'nu_phoenicis', kind: 'sunlike', mass: 1.18, name: 'Nu Phoenicis', parallax: 65.527, planets: [], ra: 18.7956, radius: 1.22, spectral: 'F8V', temperature: 6180 },
	/** Derived: mass, radius and temperature from the K4V dwarf sequence. */
	{ absMagnitude: 7.15, dec: -1.1595, id: 'gliese_157', kind: 'sunlike', mass: 0.73, name: 'Gliese 157', parallax: 65.4557, planets: [], ra: 59.3696, radius: 0.713, spectral: 'K4V', temperature: 4600 },
	/** Derived: mass, radius and temperature from the G0V dwarf sequence. */
	{ absMagnitude: 4.44, dec: -34.1724, id: 'gliese_288', kind: 'binary', mass: 1.06, name: 'Gliese 288', parallax: 65.4544, planets: [], ra: 116.396, radius: 1.1, spectral: 'G0V', temperature: 5930 },
	/** Derived: mass, radius and temperature from the K5V dwarf sequence. */
	{ absMagnitude: 6.93, dec: -5.3638, id: 'gliese_141', kind: 'sunlike', mass: 0.7, name: 'Gliese 141', parallax: 65.2901, planets: [], ra: 51.2489, radius: 0.701, spectral: 'K5V', temperature: 4440 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 13.04, dec: -66.2127, id: 'gj_2092', kind: 'whitedwarf', mass: 0.6, name: 'GJ 2092', parallax: 65.0263, planets: [], ra: 186.6547, radius: 0.0154, spectral: 'DA/F', temperature: 6880 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A2V dwarf sequence. */
	{ absMagnitude: 0.61, dec: 31.8883, id: 'castor', kind: 'hot', mass: 1.98, name: 'Castor', parallax: 64.12, planets: [], ra: 113.6495, radius: 2.12, spectral: 'A2Vm', temperature: 8800 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 11.51, dec: 29.7995, id: 'gliese_433_1', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 433.1', parallax: 63.7702, planets: [], ra: 174.2713, radius: 0.015, spectral: 'DA', temperature: 11122 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DZA6 index. */
	{ absMagnitude: 12.84, dec: 36.7697, id: 'gliese_626_2', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 626.2', parallax: 62.9382, planets: [], ra: 247.1086, radius: 0.0115, spectral: 'DZA6', temperature: 8400 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA7 index. */
	{ absMagnitude: 13.7, dec: 63.4606, id: 'gj_1133', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1133', parallax: 62.7625, planets: [], ra: 155.786, radius: 0.0103, spectral: 'DA7', temperature: 7200 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC8 index. */
	{ absMagnitude: 14.48, dec: 12.1977, id: 'gj_3285', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3285', parallax: 62.4318, planets: [], ra: 66.4719, radius: 0.00962, spectral: 'DC8', temperature: 6300 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 11.28, dec: -8.5749, id: 'gliese_515', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 515', parallax: 62.1913, planets: [], ra: 202.5569, radius: 0.019, spectral: 'DA', temperature: 9812 },
	/** Parallax from HYG v4.1. Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA7 index. */
	{ absMagnitude: 13.49, dec: -20.896, id: 'gj_2010', kind: 'whitedwarf', mass: 0.6, name: 'GJ 2010', parallax: 62.0001, planets: [], ra: 9.3539, radius: 0.0114, spectral: 'DA7', temperature: 7200 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA6 index. */
	{ absMagnitude: 12.52, dec: -81.8204, id: 'gliese_820_1', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 820.1', parallax: 61.8468, planets: [], ra: 318.3127, radius: 0.0133, spectral: 'DA6', temperature: 8400 },
	/** Spectral type from SIMBAD. Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA3.1 index. */
	{ absMagnitude: 11.13, dec: -30.2185, id: 'gj_2147', kind: 'whitedwarf', mass: 0.6, name: 'GJ 2147', parallax: 61.7381, planets: [], ra: 302.737, radius: 0.013, spectral: 'DA3.1', temperature: 16258 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA7 index. */
	{ absMagnitude: 13.23, dec: 82.7768, id: 'gliese_699_1', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 699.1', parallax: 61.1986, planets: [], ra: 267.6043, radius: 0.0128, spectral: 'DA7', temperature: 7200 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC9 index. */
	{ absMagnitude: 14.92, dec: 85.0412, id: 'gj_3768', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3768', parallax: 60.7356, planets: [], ra: 197.1191, radius: 0.0103, spectral: 'DC9', temperature: 5600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC9 index. */
	{ absMagnitude: 14.7, dec: 3.4769, id: 'gliese_492', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 492', parallax: 60.6326, planets: [], ra: 195.0378, radius: 0.0114, spectral: 'DC9', temperature: 5600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 11.35, dec: 47.0019, id: 'gj_3121', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3121', parallax: 60.5993, planets: [], ra: 28.0123, radius: 0.0228, spectral: 'DAs', temperature: 8403 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC7 index. */
	{ absMagnitude: 13.86, dec: -26.0134, id: 'gj_1039', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1039', parallax: 60.4011, planets: [], ra: 21.3529, radius: 0.00962, spectral: 'DC7', temperature: 7200 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 14.65, dec: -14.1972, id: 'gj_3162', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3162', parallax: 60.0284, planets: [], ra: 38.16, radius: 0.0126, spectral: 'DC', temperature: 5436 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DQ6 index. */
	{ absMagnitude: 12.7, dec: 16.1728, id: 'gj_1037', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1037', parallax: 59.7034, planets: [], ra: 19.4989, radius: 0.0122, spectral: 'DQ6', temperature: 8400 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC9 index. */
	{ absMagnitude: 15.93, dec: -47.4696, id: 'gj_3770', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3770', parallax: 59.6135, planets: [], ra: 198.2472, radius: 0.00649, spectral: 'DC9+', temperature: 5600 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass from the F2V dwarf sequence, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 1.16, dec: 59.1498, id: 'caph', kind: 'giant', mass: 1.46, name: 'Caph', parallax: 59.58, planets: [], ra: 2.2933, radius: 3.55, spectral: 'F2III-IV', temperature: 6989 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DZ9 index. */
	{ absMagnitude: 14.98, dec: -1.8189, id: 'gj_3223', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3223', parallax: 59.1098, planets: [], ra: 51.2946, radius: 0.01, spectral: 'DZ9', temperature: 5600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DXP8 index. */
	{ absMagnitude: 14.34, dec: 54.7894, id: 'gj_1228', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1228', parallax: 58.7225, planets: [], ra: 277.5878, radius: 0.0102, spectral: 'DXP8', temperature: 6300 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 10.9, dec: 37.5159, id: 'gliese_246', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 246', parallax: 58.5845, planets: [], ra: 101.9084, radius: 0.0192, spectral: 'DAn', temperature: 11539 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DZ7 index. */
	{ absMagnitude: 13.35, dec: 39.9224, id: 'gj_1042', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1042', parallax: 58.2689, planets: [], ra: 32.8313, radius: 0.0122, spectral: 'DZ7', temperature: 7200 },
	/** Parallax from HYG v4.1. Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC8 index. */
	{ absMagnitude: 14.23, dec: 23.7975, id: 'gj_3848', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3848', parallax: 57.9999, planets: [], ra: 216.7462, radius: 0.0108, spectral: 'DC8', temperature: 6300 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC9 index. */
	{ absMagnitude: 15.68, dec: -10.9492, id: 'gj_4133', kind: 'whitedwarf', mass: 0.6, name: 'GJ 4133', parallax: 57.847, planets: [], ra: 301.3937, radius: 0.00726, spectral: 'DC9', temperature: 5600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 11.14, dec: 54.2108, id: 'gj_1261', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1261', parallax: 57.791, planets: [], ra: 319.7349, radius: 0.0215, spectral: 'DA', temperature: 9328 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 11.82, dec: 5.2468, id: 'gliese_895_2', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 895.2', parallax: 57.1032, planets: [], ra: 352.1975, radius: 0.018, spectral: 'DAV4', temperature: 8486 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA4 index. */
	{ absMagnitude: 11.71, dec: 37.4692, id: 'gj_4165', kind: 'whitedwarf', mass: 0.6, name: 'GJ 4165', parallax: 56.8899, planets: [], ra: 312.2761, radius: 0.0122, spectral: 'DA4', temperature: 12600 },
	/** Derived: mass from a typical giant, radius from luminosity, temperature from the G5V dwarf sequence. Giant: a subgiant of 3.1 solar radii. */
	{ absMagnitude: 2.46, dec: -51.6089, id: 'chi_eridani', kind: 'giant', mass: 1.5, name: 'Chi Eridani', parallax: 56.8508, planets: [], ra: 28.9885, radius: 3.11, spectral: 'G5IV', temperature: 5660 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA5 index. */
	{ absMagnitude: 13.11, dec: 22.6064, id: 'gj_1273', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1273', parallax: 56.121, planets: [], ra: 342.2736, radius: 0.00796, spectral: 'DA5', temperature: 10080 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DZ7 index. */
	{ absMagnitude: 13.93, dec: 2.9583, id: 'gj_1211', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1211', parallax: 56.075, planets: [], ra: 257.0304, radius: 0.00928, spectral: 'DZ7', temperature: 7200 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A4V dwarf sequence. */
	{ absMagnitude: 1.29, dec: 20.5237, id: 'delta_leonis', kind: 'hot', mass: 1.93, name: 'Delta Leonis', parallax: 55.82, planets: [], ra: 168.5271, radius: 1.79, spectral: 'A4V', temperature: 8250 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A5V dwarf sequence. */
	{ absMagnitude: 1.37, dec: 20.808, id: 'beta_arietis', kind: 'hot', mass: 1.88, name: 'Beta Arietis', parallax: 55.6, planets: [], ra: 28.66, radius: 1.78, spectral: 'A5V', temperature: 8100 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass and temperature from the F5V dwarf sequence, radius from luminosity. Giant: a subgiant of 2.7 solar radii. */
	{ absMagnitude: 2.07, dec: 12.8956, id: 'xi_geminorum', kind: 'giant', mass: 1.33, name: 'Xi Geminorum', parallax: 55.56, planets: [], ra: 101.3224, radius: 2.68, spectral: 'F5IV', temperature: 6550 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A2V dwarf sequence. */
	{ absMagnitude: 1.47, dec: -36.7123, id: 'iota_centauri', kind: 'hot', mass: 1.98, name: 'Iota Centauri', parallax: 55.49, planets: [], ra: 200.1494, radius: 2.12, spectral: 'A2V', temperature: 8800 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 0.78, dec: -36.37, id: 'menkent', kind: 'giant', mass: 1.5, name: 'Menkent', parallax: 55.45, planets: [], ra: 211.6709, radius: 11.4, spectral: 'K0IIIb', temperature: 4716 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA8 index. */
	{ absMagnitude: 14.39, dec: 2.5198, id: 'gj_3410', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3410', parallax: 55.3122, planets: [], ra: 101.8424, radius: 0.01, spectral: 'DA8', temperature: 6300 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC9 index. */
	{ absMagnitude: 15.4, dec: 7.1947, id: 'gj_1102', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1102', parallax: 55.137, planets: [], ra: 117.5626, radius: 0.00828, spectral: 'DC9', temperature: 5600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 11.67, dec: 27.7195, id: 'gj_1241', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1241', parallax: 54.8051, planets: [], ra: 294.3042, radius: 0.0196, spectral: 'DAV5', temperature: 8403 },
	/** Giant: a subgiant of 3.2 solar radii. */
	{
		absMagnitude: 3.11,
		dec: -59.3022,
		id: 'epsilon_reticuli',
		kind: 'giant',
		mass: 1.23,
		name: 'Epsilon Reticuli',
		parallax: 54.2286,
		planets: [
			{ distance: 1.271, mass: 495.8, name: 'HD 27442 b', period: 428.1 },
		],
		ra: 64.1211,
		radius: 3.18,
		spectral: 'K2IV',
		temperature: 4846,
	},
	/** Parallax from HYG v4.1. Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC8 index. */
	{ absMagnitude: 14.22, dec: 58.3412, id: 'gj_3750', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3750', parallax: 54.0001, planets: [], ra: 192.071, radius: 0.0108, spectral: 'DC8', temperature: 6300 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 1.89, dec: -2.8988, id: 'eta_serpentis', kind: 'giant', mass: 1.5, name: 'Eta Serpentis', parallax: 53.93, planets: [], ra: 275.3275, radius: 6.09, spectral: 'K0III-IV', temperature: 4889 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC8 index. */
	{ absMagnitude: 14.56, dec: -13.1837, id: 'gj_3016', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3016', parallax: 53.9252, planets: [], ra: 3.5541, radius: 0.00927, spectral: 'DC8', temperature: 6300 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC9 index. */
	{ absMagnitude: 14.52, dec: 8.2363, id: 'gj_3259', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3259', parallax: 53.8134, planets: [], ra: 60.1112, radius: 0.0124, spectral: 'DC9', temperature: 5600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 11.91, dec: -7.692, id: 'gj_4355', kind: 'whitedwarf', mass: 0.6, name: 'GJ 4355', parallax: 53.6245, planets: [], ra: 354.7113, radius: 0.0179, spectral: 'DA', temperature: 8321 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DQ8 index. */
	{ absMagnitude: 13.81, dec: 18.4374, id: 'gliese_151', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 151', parallax: 53.0016, planets: [], ra: 56.1427, radius: 0.0131, spectral: 'DQ8', temperature: 6300 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA7 index. */
	{ absMagnitude: 14.2, dec: -13.1476, id: 'gj_2135', kind: 'whitedwarf', mass: 0.6, name: 'GJ 2135', parallax: 52.511, planets: [], ra: 276.0152, radius: 0.0082, spectral: 'DA7', temperature: 7200 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC9 index. */
	{ absMagnitude: 14.17, dec: 26.5088, id: 'gj_4166', kind: 'whitedwarf', mass: 0.6, name: 'GJ 4166', parallax: 52.2735, planets: [], ra: 312.5863, radius: 0.0146, spectral: 'DC9', temperature: 5600 },
	/** Derived: radius from luminosity. */
	{ absMagnitude: 12.5, dec: -66.2999, id: 'maru', kind: 'whitedwarf', mass: 0.605, name: 'Maru', parallax: 52.0306, planets: [], ra: 121.709, radius: 0.0105, spectral: 'DQ5', temperature: 10393 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC9 index. */
	{ absMagnitude: 14.54, dec: -17.3781, id: 'gj_3329', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3329', parallax: 51.7247, planets: [], ra: 76.4703, radius: 0.0123, spectral: 'DC9?', temperature: 5600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC7 index. */
	{ absMagnitude: 13.93, dec: 14.6914, id: 'gj_2077', kind: 'whitedwarf', mass: 0.6, name: 'GJ 2077', parallax: 51.579, planets: [], ra: 150.4566, radius: 0.00928, spectral: 'DC7', temperature: 7200 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass and temperature from the F6V dwarf sequence, radius from luminosity. Giant: a subgiant of 3 solar radii. */
	{ absMagnitude: 1.98, dec: 29.5788, id: 'alpha_trianguli', kind: 'giant', mass: 1.25, name: 'Alpha Trianguli', parallax: 51.5, planets: [], ra: 28.2704, radius: 2.99, spectral: 'F6IV', temperature: 6350 },
	/** Parallax from Hipparcos (van Leeuwen 2007). */
	{
		absMagnitude: 2.41,
		dec: -51.0665,
		id: 'beta_pictoris',
		kind: 'hot',
		mass: 1.79,
		name: 'Beta Pictoris',
		parallax: 51.44,
		planets: [
			{ distance: 2.7, mass: 2765, name: 'bet Pic c', period: 1202 },
			{ distance: 10.07, mass: 2765, name: 'bet Pic b', period: 8682 },
			{ distance: 26, mass: 762.8, name: 'bet Pic d', period: 33200 },
		],
		ra: 86.8212,
		radius: 1.54,
		spectral: 'A3V',
		temperature: 8039,
	},
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass from the F2V dwarf sequence, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 1.38, dec: -24.3043, id: 'rho_puppis', kind: 'giant', mass: 1.46, name: 'Rho Puppis', parallax: 51.33, planets: [], ra: 121.8861, radius: 3.64, spectral: 'F2mF5IIp', temperature: 6586 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 0.84, dec: -34.2932, id: 'larawag', kind: 'giant', mass: 1.5, name: 'Larawag', parallax: 51.19, planets: [], ra: 252.5412, radius: 13.9, spectral: 'K2IIIb', temperature: 4422 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA3 index. */
	{ absMagnitude: 11.94, dec: -68.0906, id: 'gj_2149', kind: 'whitedwarf', mass: 0.6, name: 'GJ 2149', parallax: 51.1318, planets: [], ra: 311.0782, radius: 0.00863, spectral: 'DA3', temperature: 16800 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC9 index. */
	{ absMagnitude: 15.11, dec: 31.9642, id: 'gj_3420', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3420', parallax: 51.003, planets: [], ra: 105.2136, radius: 0.00946, spectral: 'DC9', temperature: 5600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA6 index. */
	{ absMagnitude: 13.13, dec: -9.2776, id: 'gj_3814', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3814', parallax: 50.7818, planets: [], ra: 208.3152, radius: 0.01, spectral: 'DA6', temperature: 8400 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA5 index. */
	{ absMagnitude: 11.52, dec: 14.6749, id: 'gliese_755_1', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 755.1', parallax: 50.3384, planets: [], ra: 290.4179, radius: 0.0165, spectral: 'DA5', temperature: 10080 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA9 index. */
	{ absMagnitude: 14.29, dec: 57.402, id: 'gj_3710', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3710', parallax: 50.1065, planets: [], ra: 182.8704, radius: 0.0138, spectral: 'DA9', temperature: 5600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC9 index. */
	{ absMagnitude: 14.88, dec: 64.1598, id: 'gj_1098', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1098', parallax: 50.0944, planets: [], ra: 113.3801, radius: 0.0105, spectral: 'DC9', temperature: 5600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA9 index. */
	{ absMagnitude: 14.02, dec: 29.6622, id: 'gj_1275', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1275', parallax: 50.0871, planets: [], ra: 342.8431, radius: 0.0156, spectral: 'DA9', temperature: 5600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC7 index. */
	{ absMagnitude: 13.54, dec: 53.6852, id: 'gj_1205', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1205', parallax: 49.672, planets: [], ra: 250.2397, radius: 0.0111, spectral: 'DC7', temperature: 7200 },
	/** Parallax from Hipparcos (van Leeuwen 2007). */
	{
		absMagnitude: 0.49,
		dec: 23.4624,
		id: 'hamal',
		kind: 'giant',
		mass: 1.5,
		name: 'Hamal',
		parallax: 49.56,
		planets: [
			{ distance: 1.2, mass: 572.1, name: 'alf Ari b', period: 380.8 },
		],
		ra: 31.7933,
		radius: 13.9,
		spectral: 'K2III',
		temperature: 4553,
	},
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA8 index. */
	{ absMagnitude: 14.27, dec: -54.4384, id: 'gj_4012', kind: 'whitedwarf', mass: 0.6, name: 'GJ 4012', parallax: 49.4574, planets: [], ra: 264.325, radius: 0.0106, spectral: 'DA8', temperature: 6300 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA6 index. */
	{ absMagnitude: 13, dec: 39.858, id: 'gj_3144', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3144', parallax: 49.2352, planets: [], ra: 34.0645, radius: 0.0107, spectral: 'DA6', temperature: 8400 },
	/** Parallax from Hipparcos (van Leeuwen 2007). The archive lists alf Tau b as confirmed but flags it controversial. */
	{
		absMagnitude: -0.68,
		dec: 16.5093,
		id: 'aldebaran',
		kind: 'giant',
		mass: 1.13,
		name: 'Aldebaran',
		parallax: 48.94,
		planets: [
			{ distance: 1.46, mass: 2056, name: 'alf Tau b', period: 629 },
		],
		ra: 68.9802,
		radius: 45.1,
		spectral: 'K5III',
		temperature: 4055,
	},
	{
		absMagnitude: 2.39,
		dec: -19.2559,
		id: 'nu2_canis_majoris',
		kind: 'giant',
		mass: 1.34,
		name: 'Nu2 Canis Majoris',
		parallax: 48.849,
		planets: [
			{ distance: 1.758, mass: 588, name: '7 CMa b', period: 735.1 },
			{ distance: 2.153, mass: 276.5, name: '7 CMa c', period: 996 },
		],
		ra: 99.171,
		radius: 4.87,
		spectral: 'K1III',
		temperature: 4826,
	},
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC9 index. */
	{ absMagnitude: 14.64, dec: 42.9676, id: 'gliese_91_3', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 91.3', parallax: 48.7291, planets: [], ra: 34.235, radius: 0.0117, spectral: 'DC9', temperature: 5600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 13.69, dec: -6.4521, id: 'gliese_261', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 261', parallax: 48.3621, planets: [], ra: 105.4716, radius: 0.0241, spectral: 'DA', temperature: 5051 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA7 index. */
	{ absMagnitude: 13.49, dec: 10.3604, id: 'gj_1178', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1178', parallax: 48.0991, planets: [], ra: 206.8509, radius: 0.0114, spectral: 'DA7', temperature: 7200 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA6 index. */
	{ absMagnitude: 12.15, dec: -81.3464, id: 'gj_2108', kind: 'whitedwarf', mass: 0.6, name: 'GJ 2108', parallax: 47.9121, planets: [], ra: 218.0429, radius: 0.0158, spectral: 'DA6', temperature: 8400 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA9 index. */
	{ absMagnitude: 14.12, dec: 29.5674, id: 'gj_4365', kind: 'whitedwarf', mass: 0.6, name: 'GJ 4365', parallax: 47.7758, planets: [], ra: 357.4761, radius: 0.0149, spectral: 'DA9', temperature: 5600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA6 index. */
	{ absMagnitude: 12.45, dec: 21.4442, id: 'gj_1208', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1208', parallax: 47.6664, planets: [], ra: 254.2894, radius: 0.0137, spectral: 'DA6', temperature: 8400 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass and temperature from the F8V dwarf sequence, radius from luminosity. Giant: a subgiant of 2.6 solar radii. */
	{ absMagnitude: 2.4, dec: 58.5653, id: 'theta_draconis', kind: 'giant', mass: 1.18, name: 'Theta Draconis', parallax: 47.54, planets: [], ra: 240.473, radius: 2.62, spectral: 'F8IV-V', temperature: 6180 },
	/** The archive lists RR Cae b as confirmed but flags it controversial. */
	{
		absMagnitude: 12.73,
		dec: -48.6579,
		id: 'gj_2034',
		kind: 'whitedwarf',
		mass: 0.44,
		name: 'GJ 2034',
		parallax: 47.2324,
		planets: [
			{ distance: 5.3, mass: 1335, name: 'RR Cae b', period: 4344 },
		],
		ra: 65.2532,
		radius: 0.193,
		spectral: 'DA8',
		temperature: 3904,
	},
	/** Parallax from Hipparcos (van Leeuwen 2007). The archive lists nu Oct A b as confirmed but flags it controversial. */
	{
		absMagnitude: 2.1,
		dec: -77.39,
		id: 'nu_octantis',
		kind: 'giant',
		mass: 1.57,
		name: 'Nu Octantis',
		parallax: 47.17,
		planets: [
			{ distance: 1.24, mass: 696, name: 'nu Oct A b', period: 402.4 },
		],
		ra: 325.3688,
		radius: 5.04,
		spectral: 'K0III',
		temperature: 4910,
	},
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC9 index. */
	{ absMagnitude: 15.48, dec: 4.544, id: 'gj_3288', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3288', parallax: 47.0979, planets: [], ra: 66.5853, radius: 0.00798, spectral: 'DC9', temperature: 5600 },
	/** Parallax from HYG v4.1. Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA4 index. */
	{ absMagnitude: 11.86, dec: -3.5556, id: 'gj_3705', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3705', parallax: 47, planets: [], ra: 182.3991, radius: 0.0114, spectral: 'DA4', temperature: 12600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA8 index. */
	{ absMagnitude: 14.23, dec: 8.0064, id: 'gj_3339', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3339', parallax: 46.6333, planets: [], ra: 78.5128, radius: 0.0108, spectral: 'DA8', temperature: 6300 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA7 index. */
	{ absMagnitude: 13.87, dec: -2.4563, id: 'gj_1052', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1052', parallax: 46.6186, planets: [], ra: 41.6264, radius: 0.00954, spectral: 'DA7', temperature: 7200 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A2V dwarf sequence. */
	{ absMagnitude: 2.04, dec: 4.4777, id: 'epsilon_serpentis', kind: 'hot', mass: 1.98, name: 'Epsilon Serpentis', parallax: 46.3, planets: [], ra: 237.704, radius: 2.12, spectral: 'A2m', temperature: 8800 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A2V dwarf sequence. */
	{ absMagnitude: 1.88, dec: -14.8219, id: 'zeta_leporis', kind: 'hot', mass: 1.98, name: 'Zeta Leporis', parallax: 46.28, planets: [], ra: 86.7389, radius: 2.12, spectral: 'A2Vann', temperature: 8800 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 10.69, dec: -20.0767, id: 'gliese_799_1', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 799.1', parallax: 45.976, planets: [], ra: 310.6447, radius: 0.0182, spectral: 'DAw', temperature: 13561 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA6 index. */
	{ absMagnitude: 12.25, dec: 5.0767, id: 'gj_1027', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1027', parallax: 45.4636, planets: [], ra: 15.9589, radius: 0.0151, spectral: 'DA6', temperature: 8400 },
	/** Derived: mass, radius and temperature from the A5V dwarf sequence. */
	{ absMagnitude: 9.53, dec: -42.9867, id: 'hip_15973', kind: 'hot', mass: 1.88, name: 'HIP 15973', parallax: 45.1133, planets: [], ra: 51.4151, radius: 1.78, spectral: 'A5', temperature: 8100 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA4 index. */
	{ absMagnitude: 11.07, dec: 73.646, id: 'gliese_828_5', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 828.5', parallax: 45.0152, planets: [], ra: 321.7399, radius: 0.0164, spectral: 'DA4', temperature: 12600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA6 index. */
	{ absMagnitude: 13.35, dec: 13.3697, id: 'gj_1199', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1199', parallax: 44.9469, planets: [], ra: 242.8559, radius: 0.00906, spectral: 'DA6', temperature: 8400 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 0.74, dec: 33.9703, id: 'aljanah', kind: 'giant', mass: 1.5, name: 'Aljanah', parallax: 44.86, planets: [], ra: 311.5527, radius: 11.8, spectral: 'K0III', temperature: 4693 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA7 index. */
	{ absMagnitude: 13.97, dec: 32.699, id: 'gj_1112', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1112', parallax: 44.7062, planets: [], ra: 127.6654, radius: 0.00911, spectral: 'DA7', temperature: 7200 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA7 index. */
	{ absMagnitude: 13.5, dec: -11.458, id: 'gj_3064', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3064', parallax: 44.6018, planets: [], ra: 13.9589, radius: 0.0113, spectral: 'DA7', temperature: 7200 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 10.98, dec: 2.3888, id: 'gliese_838_4', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 838.4', parallax: 44.3649, planets: [], ra: 328.1058, radius: 0.0209, spectral: 'DA', temperature: 10265 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 0.85, dec: 6.4256, id: 'alpha_serpentis', kind: 'giant', mass: 1.5, name: 'Alpha Serpentis', parallax: 44.1, planets: [], ra: 236.067, radius: 14.3, spectral: 'K2III', temperature: 4375 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A3V dwarf sequence. */
	{ absMagnitude: 1.6, dec: -0.5958, id: 'zeta_virginis', kind: 'hot', mass: 1.86, name: 'Zeta Virginis', parallax: 44.03, planets: [], ra: 203.6733, radius: 1.86, spectral: 'A3V', temperature: 8600 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A0V dwarf sequence. */
	{ absMagnitude: 0.41, dec: 26.7147, id: 'alphecca', kind: 'hot', mass: 2.18, name: 'Alphecca', parallax: 43.46, planets: [], ra: 233.6719, radius: 2.19, spectral: 'A0V', temperature: 9700 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass and temperature from the A3V dwarf sequence, radius from luminosity. */
	{ absMagnitude: 1.31, dec: 24.8392, id: 'delta_herculis', kind: 'hot', mass: 1.86, name: 'Delta Herculis', parallax: 43.41, planets: [], ra: 258.758, radius: 2.23, spectral: 'A3IVv', temperature: 8600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DQ6 index. */
	{ absMagnitude: 13.37, dec: 32.9532, id: 'gj_1117', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1117', parallax: 43.4014, planets: [], ra: 134.8124, radius: 0.009, spectral: 'DQ6', temperature: 8400 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass and temperature from the A3V dwarf sequence, radius from luminosity. Giant: a subgiant of 2.7 solar radii. */
	{ absMagnitude: 0.92, dec: -16.0418, id: 'alpha2_librae', kind: 'giant', mass: 1.86, name: 'Alpha2 Librae', parallax: 43.03, planets: [], ra: 222.7197, radius: 2.67, spectral: 'A3IV', temperature: 8600 },
	/** Spectral type from SIMBAD. Derived: mass and radius from a typical white dwarf, temperature from its luminosity at a typical white dwarf radius. */
	{ absMagnitude: 15.48, dec: -2.9002, id: 'gj_3037', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3037', parallax: 42.5195, planets: [], ra: 8.0387, radius: 0.013, spectral: 'DA', temperature: 4724 },
	/** Parallax from HYG v4.1. Derived: mass, radius and temperature from the A2V dwarf sequence. */
	{ absMagnitude: 7.14, dec: 42.9291, id: 'gj_4171', kind: 'hot', mass: 1.98, name: 'GJ 4171', parallax: 42.4, planets: [], ra: 314.2169, radius: 2.12, spectral: 'A2', temperature: 8800 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC9 index. */
	{ absMagnitude: 15.95, dec: 54.7853, id: 'gj_3754', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3754', parallax: 42.2278, planets: [], ra: 192.537, radius: 0.00642, spectral: 'DC9+', temperature: 5600 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A7V dwarf sequence. */
	{ absMagnitude: 2.05, dec: -43.6798, id: 'kappa_phoenicis', kind: 'hot', mass: 1.77, name: 'Kappa Phoenicis', parallax: 42, planets: [], ra: 6.5507, radius: 1.75, spectral: 'A7V', temperature: 7760 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass and temperature from the F0V dwarf sequence, radius from luminosity. Giant: a subgiant of 2.5 solar radii. */
	{ absMagnitude: 1.77, dec: 63.0619, id: '23_ursae_majoris', kind: 'giant', mass: 1.61, name: '23 Ursae Majoris', parallax: 41.99, planets: [], ra: 142.8818, radius: 2.5, spectral: 'F0IV', temperature: 7220 },
	/** Parallax from Hipparcos. Derived: mass, radius and temperature from the B8V dwarf sequence. */
	{ absMagnitude: 6.71, dec: -1.721, id: 'hip_26016', kind: 'hot', mass: 3.38, name: 'HIP 26016', parallax: 41.9199, planets: [], ra: 83.2733, radius: 2.86, spectral: 'B8', temperature: 12300 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 0.92, dec: -25.4217, id: 'lambda_sagittarii', kind: 'giant', mass: 1.5, name: 'Lambda Sagittarii', parallax: 41.72, planets: [], ra: 276.9927, radius: 10.9, spectral: 'K1IIIb', temperature: 4684 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC9 index. */
	{ absMagnitude: 14.49, dec: 63.0992, id: 'gj_1149', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1149', parallax: 41.6816, planets: [], ra: 176.4418, radius: 0.0126, spectral: 'DC9', temperature: 5600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA9 index. */
	{ absMagnitude: 14.47, dec: 6.756, id: 'gj_3392', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3392', parallax: 41.6582, planets: [], ra: 95.2011, radius: 0.0127, spectral: 'DA9', temperature: 5600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA5 index. */
	{ absMagnitude: 12.27, dec: -11.1499, id: 'gj_2139', kind: 'whitedwarf', mass: 0.6, name: 'GJ 2139', parallax: 41.4419, planets: [], ra: 280.7411, radius: 0.0117, spectral: 'DA5', temperature: 10080 },
	/** Derived: mass, radius and temperature from the A6V dwarf sequence. */
	{ absMagnitude: 2.59, dec: -51.921, id: 'eta_indi', kind: 'hot', mass: 1.83, name: 'Eta Indi', parallax: 41.3357, planets: [], ra: 311.0095, radius: 1.77, spectral: 'A6', temperature: 7910 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the B7V dwarf sequence. */
	{ absMagnitude: -0.57, dec: 11.9672, id: 'regulus', kind: 'hot', mass: 3.92, name: 'Regulus', parallax: 41.13, planets: [], ra: 152.093, radius: 2.94, spectral: 'B7V', temperature: 14000 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 11.41, dec: -16.297, id: 'gj_4344', kind: 'whitedwarf', mass: 0.6, name: 'GJ 4344', parallax: 41.1195, planets: [], ra: 353.901, radius: 0.0208, spectral: 'DA', temperature: 8748 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DQ8 index. */
	{ absMagnitude: 13.75, dec: 37.6711, id: 'gj_3431', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3431', parallax: 41.0697, planets: [], ra: 107.5601, radius: 0.0135, spectral: 'DQ8', temperature: 6300 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A3V dwarf sequence. */
	{ absMagnitude: 1.53, dec: 3.2358, id: 'gamma_ceti', kind: 'hot', mass: 1.86, name: 'Gamma Ceti', parallax: 40.97, planets: [], ra: 40.8252, radius: 1.86, spectral: 'A3V', temperature: 8600 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A1V dwarf sequence. */
	{ absMagnitude: 0.4, dec: 56.3824, id: 'merak', kind: 'hot', mass: 2.05, name: 'Merak', parallax: 40.9, planets: [], ra: 165.4602, radius: 2.14, spectral: 'A1V', temperature: 9300 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A3V dwarf sequence. */
	{ absMagnitude: 1.36, dec: 57.0326, id: 'delta_ursae_majoris', kind: 'hot', mass: 1.86, name: 'Delta Ursae Majoris', parallax: 40.51, planets: [], ra: 183.8563, radius: 1.86, spectral: 'A3V', temperature: 8600 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A1V dwarf sequence. */
	{ absMagnitude: -0.03, dec: -54.7088, id: 'alsephina', kind: 'hot', mass: 2.05, name: 'Alsephina', parallax: 40.49, planets: [], ra: 131.1759, radius: 2.14, spectral: 'A1V', temperature: 9300 },
	/** Spectral type from the Exoplanet Archive. Parallax from the Exoplanet Archive. Position from the Exoplanet Archive, at the Gaia epoch. */
	{
		absMagnitude: 15.28,
		dec: 53.509,
		id: 'wd_1856_534',
		kind: 'whitedwarf',
		mass: 0.518,
		name: 'WD 1856+534',
		parallax: 40.3983,
		planets: [
			{ distance: 0.0204, mass: 4386, name: 'WD 1856+534 b', period: 1.408 },
		],
		ra: 284.4157,
		radius: 0.0131,
		spectral: 'DC',
		temperature: 4710,
	},
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA6 index. */
	{ absMagnitude: 12.94, dec: 4.3388, id: 'gj_4072', kind: 'whitedwarf', mass: 0.6, name: 'GJ 4072', parallax: 40.2243, planets: [], ra: 280.8555, radius: 0.0109, spectral: 'DA6', temperature: 8400 },
	/** Derived: mass, radius and temperature from the A2V dwarf sequence. */
	{ absMagnitude: 0.25, dec: 54.9254, id: 'mizar', kind: 'hot', mass: 1.98, name: 'Mizar', parallax: 40.2133, planets: [], ra: 200.9812, radius: 2.12, spectral: 'A2V', temperature: 8800 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A2V dwarf sequence. */
	{ absMagnitude: -0.08, dec: 44.9474, id: 'menkalinan', kind: 'hot', mass: 1.98, name: 'Menkalinan', parallax: 40.21, planets: [], ra: 89.8822, radius: 2.12, spectral: 'A2V', temperature: 8800 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA3 index. */
	{ absMagnitude: 11.31, dec: 57.0074, id: 'gj_3805', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3805', parallax: 40.0692, planets: [], ra: 206.5101, radius: 0.0115, spectral: 'DA3', temperature: 16800 },
	/** Derived: mass and temperature from the A3V dwarf sequence, radius from luminosity. */
	{ absMagnitude: 2.17, dec: -24.1753, id: '44_ophiuchi', kind: 'hot', mass: 1.86, name: '44 Ophiuchi', parallax: 40.0272, planets: [], ra: 261.5926, radius: 1.5, spectral: 'A3IVm', temperature: 8600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA6 index. */
	{ absMagnitude: 12.29, dec: -55.8426, id: 'gj_4191', kind: 'whitedwarf', mass: 0.6, name: 'GJ 4191', parallax: 39.9508, planets: [], ra: 319.8675, radius: 0.0148, spectral: 'DA6', temperature: 8400 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A5V dwarf sequence. */
	{ absMagnitude: 2, dec: 54.988, id: '80_ursae_majoris', kind: 'hot', mass: 1.88, name: '80 Ursae Majoris', parallax: 39.91, planets: [], ra: 201.3062, radius: 1.78, spectral: 'A5V', temperature: 8100 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 14.13, dec: 9.2038, id: 'gj_1201', kind: 'whitedwarf', mass: 0.6, name: 'GJ 1201', parallax: 39.887, planets: [], ra: 246.9721, radius: 0.009, spectral: 'DAs', temperature: 6989 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 0.76, dec: 4.5673, id: 'beta_ophiuchi', kind: 'giant', mass: 1.5, name: 'Beta Ophiuchi', parallax: 39.85, planets: [], ra: 265.8681, radius: 14.9, spectral: 'K2III', temperature: 4372 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA6 index. */
	{ absMagnitude: 12.07, dec: -70.3676, id: 'gj_2028', kind: 'whitedwarf', mass: 0.6, name: 'GJ 2028', parallax: 39.6289, planets: [], ra: 44.0767, radius: 0.0164, spectral: 'DA6', temperature: 8400 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A0V dwarf sequence. */
	{ absMagnitude: -0.26, dec: 55.9598, id: 'alioth', kind: 'hot', mass: 2.18, name: 'Alioth', parallax: 39.51, planets: [], ra: 193.5071, radius: 2.19, spectral: 'A0p', temperature: 9700 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the A0V dwarf sequence. */
	{ absMagnitude: 0.38, dec: 53.6948, id: 'phecda', kind: 'hot', mass: 2.18, name: 'Phecda', parallax: 39.21, planets: [], ra: 178.4575, radius: 2.19, spectral: 'A0V', temperature: 9700 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA6 index. */
	{ absMagnitude: 12.38, dec: -1.2878, id: 'gj_4236', kind: 'whitedwarf', mass: 0.6, name: 'GJ 4236', parallax: 39.1832, planets: [], ra: 328.5277, radius: 0.0142, spectral: 'DA6', temperature: 8400 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DC9 index. */
	{ absMagnitude: 14.92, dec: 73.2481, id: 'gj_3529', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3529', parallax: 38.9597, planets: [], ra: 136.4052, radius: 0.0103, spectral: 'DC9', temperature: 5600 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DQ6 index. */
	{ absMagnitude: 13.35, dec: -6.5483, id: 'gliese_893_1', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 893.1', parallax: 38.5786, planets: [], ra: 348.605, radius: 0.00907, spectral: 'DQ6', temperature: 8400 },
	/** Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 1.74, dec: 46.4582, id: 'lambda_andromedae', kind: 'giant', mass: 1.5, name: 'Lambda Andromedae', parallax: 38.5736, planets: [], ra: 354.3908, radius: 6.99, spectral: 'G8III-IV', temperature: 4781 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 0.33, dec: -42.306, id: 'ankaa', kind: 'giant', mass: 1.5, name: 'Ankaa', parallax: 38.5, planets: [], ra: 6.5708, radius: 15.8, spectral: 'K0III', temperature: 4552 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 2.63, dec: -26.2995, id: 'omega_sagittarii', kind: 'giant', mass: 1.5, name: 'Omega Sagittarii', parallax: 38.48, planets: [], ra: 298.9598, radius: 3.19, spectral: 'G3/G5III', temperature: 5443 },
	/** Derived: mass, radius and temperature from the A0V dwarf sequence. */
	{ absMagnitude: 0.9, dec: 13.8635, id: 'zeta_aquilae', kind: 'hot', mass: 2.18, name: 'Zeta Aquilae', parallax: 38.2329, planets: [], ra: 286.3525, radius: 2.19, spectral: 'A0Vn', temperature: 9700 },
	/** Derived: mass and temperature from the A4V dwarf sequence, radius from luminosity. */
	{ absMagnitude: 1.62, dec: 9.5638, id: '72_ophiuchi', kind: 'hot', mass: 1.93, name: '72 Ophiuchi', parallax: 38.1263, planets: [], ra: 271.8374, radius: 2.08, spectral: 'A4IVs', temperature: 8250 },
	/** Derived: mass, radius and temperature from the B9.5V dwarf sequence. */
	{ absMagnitude: 0.84, dec: -16.5154, id: 'delta_corvi', kind: 'hot', mass: 2.68, name: 'Delta Corvi', parallax: 38.06, planets: [], ra: 187.4661, radius: 2.45, spectral: 'B9.5V', temperature: 10400 },
	/** Derived: mass from the A7V dwarf sequence, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 0.93, dec: 38.3083, id: 'gamma_bootis', kind: 'giant', mass: 1.77, name: 'Gamma Bootis', parallax: 37.9125, planets: [], ra: 218.0195, radius: 2.86, spectral: 'A7III', temperature: 8233 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 10.67, dec: 70.2854, id: 'hip_66578', kind: 'whitedwarf', mass: 0.6, name: 'HIP 66578', parallax: 37.7292, planets: [], ra: 204.7122, radius: 0.0209, spectral: 'DA', temperature: 11779 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 10.67, dec: 5.2641, id: 'gliese_100_1', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 100.1', parallax: 37.7109, planets: [], ra: 37.5693, radius: 0.0226, spectral: 'DA', temperature: 10882 },
	/** Derived: mass, radius and temperature from the A9V dwarf sequence. */
	{ absMagnitude: 1.94, dec: -17.684, id: 'gamma_crateris', kind: 'hot', mass: 1.75, name: 'Gamma Crateris', parallax: 37.7065, planets: [], ra: 171.2205, radius: 1.75, spectral: 'A9V', temperature: 7400 },
	/** Derived: mass, radius and temperature from the A3V dwarf sequence. */
	{ absMagnitude: 1.71, dec: -48.2256, id: 'hd_92139', kind: 'hot', mass: 1.86, name: 'HD 92139', parallax: 37.4338, planets: [], ra: 159.3258, radius: 1.86, spectral: 'A3m', temperature: 8600 },
	/** Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 1.47, dec: -71.5489, id: 'delta_muscae', kind: 'giant', mass: 1.5, name: 'Delta Muscae', parallax: 37.3886, planets: [], ra: 195.5664, radius: 11.2, spectral: 'K2III', temperature: 4328 },
	/** Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 5.22, dec: -0.3138, id: 'hd_118036', kind: 'giant', mass: 1.5, name: 'HD 118036', parallax: 37.1977, planets: [], ra: 203.5677, radius: 3.43, spectral: 'K4III', temperature: 3762 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA6 index. */
	{ absMagnitude: 12.29, dec: -21.7805, id: 'gliese_781_3', kind: 'whitedwarf', mass: 0.6, name: 'Gliese 781.3', parallax: 37.1593, planets: [], ra: 302.5745, radius: 0.0148, spectral: 'DA6', temperature: 8400 },
	/** Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 1.04, dec: 9.375, id: 'kappa_ophiuchi', kind: 'giant', mass: 1.5, name: 'Kappa Ophiuchi', parallax: 37.1125, planets: [], ra: 254.4171, radius: 13, spectral: 'K2III', temperature: 4389 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA7 index. */
	{ absMagnitude: 13.75, dec: -7.246, id: 'gj_3889', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3889', parallax: 37.0822, planets: [], ra: 226.4538, radius: 0.0101, spectral: 'DA7', temperature: 7200 },
	/** Spectral type from SIMBAD. Derived: mass and radius from a typical white dwarf, temperature from its luminosity at a typical white dwarf radius. */
	{ absMagnitude: 10.69, dec: 11.3471, id: 'gj_4059', kind: 'whitedwarf', mass: 0.6, name: 'GJ 4059', parallax: 37.0562, planets: [], ra: 276.6012, radius: 0.013, spectral: 'DA', temperature: 20380 },
	/** Parallax from Hipparcos. Derived: mass and temperature from the A3V dwarf sequence, radius from luminosity. Giant: a subgiant of 3.3 solar radii. */
	{ absMagnitude: 0.44, dec: -29.8801, id: 'zeta_sagittarii', kind: 'giant', mass: 1.86, name: 'Zeta Sagittarii', parallax: 36.9801, planets: [], ra: 285.653, radius: 3.32, spectral: 'A3IV', temperature: 8600 },
	/** Derived: mass, radius and temperature from the A4V dwarf sequence. */
	{ absMagnitude: 1.92, dec: -23.6245, id: 'tau3_eridani', kind: 'hot', mass: 1.93, name: 'Tau3 Eridani', parallax: 36.9503, planets: [], ra: 45.5979, radius: 1.79, spectral: 'A4V', temperature: 8250 },
	/** Parallax from Hipparcos. Derived: mass, radius and temperature from the A2.5V dwarf sequence. */
	{ absMagnitude: 0.27, dec: -15.7249, id: 'sabik', kind: 'hot', mass: 1.92, name: 'Sabik', parallax: 36.91, planets: [], ra: 257.5945, radius: 1.99, spectral: 'A2.5Va', temperature: 8700 },
	/** Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 0.96, dec: -35.7683, id: 'beta_columbae', kind: 'giant', mass: 1.5, name: 'Beta Columbae', parallax: 36.9038, planets: [], ra: 87.7399, radius: 13.2, spectral: 'K1.5III', temperature: 4417 },
	/** Parallax from Hipparcos. Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: -0.58, dec: -57.1132, id: 'gacrux', kind: 'giant', mass: 1.5, name: 'Gacrux', parallax: 36.83, planets: [], ra: 187.7914, radius: 56.3, spectral: 'M4III', temperature: 3649 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA6 index. */
	{ absMagnitude: 13.49, dec: 14.4955, id: 'gj_4259', kind: 'whitedwarf', mass: 0.6, name: 'GJ 4259', parallax: 36.8107, planets: [], ra: 332.4479, radius: 0.00851, spectral: 'DA6', temperature: 8400 },
	/** Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 2.47, dec: -63.0896, id: 'gliese_224_1', kind: 'giant', mass: 1.5, name: 'Gliese 224.1', parallax: 36.5981, planets: [], ra: 88.5249, radius: 5.34, spectral: 'K1III/IV', temperature: 4691 },
	/** Derived: mass, radius and temperature from the A9V dwarf sequence. */
	{ absMagnitude: 2.92, dec: 76.5605, id: '59_draconis', kind: 'hot', mass: 1.75, name: '59 Draconis', parallax: 36.5362, planets: [], ra: 287.2907, radius: 1.75, spectral: 'A9V', temperature: 7400 },
	/** Derived: mass, radius and temperature from the A7V dwarf sequence. */
	{ absMagnitude: 2.29, dec: 35.2447, id: '21_leonis_minoris', kind: 'hot', mass: 1.77, name: '21 Leonis Minoris', parallax: 36.3218, planets: [], ra: 151.8573, radius: 1.75, spectral: 'A7V', temperature: 7760 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA6 index. */
	{ absMagnitude: 12.89, dec: 24.5495, id: 'gj_3575', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3575', parallax: 36.2824, planets: [], ra: 149.4534, radius: 0.0112, spectral: 'DA6', temperature: 8400 },
	/** Parallax from Hipparcos (van Leeuwen 2007). Derived: mass, radius and temperature from the B8V dwarf sequence. */
	{ absMagnitude: -0.11, dec: 40.9556, id: 'algol', kind: 'hot', mass: 3.38, name: 'Algol', parallax: 36.27, planets: [], ra: 47.0422, radius: 2.86, spectral: 'B8V', temperature: 12300 },
	/** Derived: mass from the A3V dwarf sequence, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 0.58, dec: -5.0864, id: 'beta_eridani', kind: 'giant', mass: 1.86, name: 'Beta Eridani', parallax: 36.2455, planets: [], ra: 76.9624, radius: 3.2, spectral: 'A3III', temperature: 8478 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DQ6 index. */
	{ absMagnitude: 13, dec: 53.2536, id: 'gj_3569', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3569', parallax: 36.228, planets: [], ra: 147.5721, radius: 0.0107, spectral: 'DQ6', temperature: 8400 },
	/** Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 0.49, dec: 61.5142, id: 'eta_draconis', kind: 'giant', mass: 1.5, name: 'Eta Draconis', parallax: 35.7163, planets: [], ra: 245.9979, radius: 11, spectral: 'G8III', temperature: 4970 },
	/** Parallax from Hipparcos. Derived: mass from the F3V dwarf sequence, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 1.4, dec: -0.02, id: 'zeta1_aquarii', kind: 'giant', mass: 1.44, name: 'Zeta1 Aquarii', parallax: 35.5, planets: [], ra: 337.208, radius: 3.31, spectral: 'F3III-IV', temperature: 6848 },
	/** Parallax from Hipparcos. Derived: mass, radius and temperature from the A2V dwarf sequence. */
	{ absMagnitude: 1.26, dec: 6.1979, id: 'theta_pegasi', kind: 'hot', mass: 1.98, name: 'Theta Pegasi', parallax: 35.3401, planets: [], ra: 332.5499, radius: 2.12, spectral: 'A2V', temperature: 8800 },
	/** Derived: mass and temperature from the F8V dwarf sequence, radius from luminosity. Giant: a subgiant of 2.8 solar radii. */
	{ absMagnitude: 2.25, dec: 57.5797, id: 'gj_9706', kind: 'giant', mass: 1.18, name: 'GJ 9706', parallax: 35.2337, planets: [], ra: 311.3382, radius: 2.79, spectral: 'F8IV-V', temperature: 6180 },
	/** Derived: mass, radius and temperature from the A3V dwarf sequence. */
	{ absMagnitude: 3.01, dec: -72.2554, id: 'nu_indi', kind: 'hot', mass: 1.86, name: 'Nu Indi', parallax: 35.1281, planets: [], ra: 336.1465, radius: 1.86, spectral: 'A3V+F9V', temperature: 8600 },
	/** Derived: mass, radius and temperature from the A3V dwarf sequence. */
	{ absMagnitude: 2.66, dec: 20.5786, id: 'omega2_tauri', kind: 'hot', mass: 1.86, name: 'Omega2 Tauri', parallax: 35.0805, planets: [], ra: 64.3153, radius: 1.86, spectral: 'A3m', temperature: 8600 },
	/** Derived: mass from the A5V dwarf sequence, radius from luminosity, temperature from B-V. Hot: class III but 1.6 solar radii from its luminosity, so ruled as a dwarf. */
	{ absMagnitude: 2.06, dec: 18.1815, id: '111_herculis', kind: 'hot', mass: 1.88, name: '111 Herculis', parallax: 34.9987, planets: [], ra: 281.7553, radius: 1.58, spectral: 'A5III', temperature: 8589 },
	/** Spectral type estimated from B-V, HYG gives only the class Am. Derived: mass, radius and temperature from the A9.5V dwarf sequence. */
	{ absMagnitude: 2.18, dec: 51.6046, id: '15_ursae_majoris', kind: 'hot', mass: 1.68, name: '15 Ursae Majoris', parallax: 34.9307, planets: [], ra: 137.2179, radius: 1.74, spectral: 'A9.5V', temperature: 7310 },
	/** Derived: mass from a typical white dwarf, radius from luminosity, temperature from its DA9 index. */
	{ absMagnitude: 14.12, dec: -7.0633, id: 'gj_3565', kind: 'whitedwarf', mass: 0.6, name: 'GJ 3565', parallax: 34.7758, planets: [], ra: 145.9454, radius: 0.0149, spectral: 'DA9', temperature: 5600 },
	/** Derived: mass, radius and temperature from the A7V dwarf sequence. */
	{ absMagnitude: 2.48, dec: -64.8713, id: 'hd_172555', kind: 'hot', mass: 1.77, name: 'HD 172555', parallax: 34.7355, planets: [], ra: 281.362, radius: 1.75, spectral: 'A7V', temperature: 7760 },
	/** Derived: mass, radius and temperature from the A4V dwarf sequence. */
	{ absMagnitude: 2.13, dec: -36.6593, id: 'gj_1109', kind: 'hot', mass: 1.93, name: 'GJ 1109', parallax: 34.5439, planets: [], ra: 124.6389, radius: 1.79, spectral: 'A4m', temperature: 8250 },
	/** Derived: mass, radius and temperature from the A9V dwarf sequence. */
	{ absMagnitude: 2.8, dec: -34.7494, id: 'pi_piscis_austrini', kind: 'hot', mass: 1.75, name: 'Pi Piscis Austrini', parallax: 34.3871, planets: [], ra: 345.8742, radius: 1.75, spectral: 'A9V', temperature: 7400 },
	/** Derived: mass from a typical giant, radius from luminosity, temperature from the K1V dwarf sequence. Giant: a subgiant of 4.3 solar radii. */
	{ absMagnitude: 2.29, dec: -10.0645, id: '37_librae', kind: 'giant', mass: 1.5, name: '37 Librae', parallax: 34.3608, planets: [], ra: 233.5446, radius: 4.28, spectral: 'K1IV', temperature: 5170 },
	/** Derived: mass, radius and temperature from the A5V dwarf sequence. */
	{ absMagnitude: 2.89, dec: 65.4385, id: '8_draconis', kind: 'hot', mass: 1.88, name: '8 Draconis', parallax: 33.9667, planets: [], ra: 193.869, radius: 1.78, spectral: 'A5n', temperature: 8100 },
	/** Derived: mass, radius and temperature from the A9V dwarf sequence. */
	{ absMagnitude: 2.4, dec: 51.3672, id: 'iota_bootis', kind: 'hot', mass: 1.75, name: 'Iota Bootis', parallax: 33.8856, planets: [], ra: 214.0416, radius: 1.75, spectral: 'A9V', temperature: 7400 },
	/** Parallax from Hipparcos. Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: -0.31, dec: -17.9866, id: 'diphda', kind: 'giant', mass: 1.5, name: 'Diphda', parallax: 33.86, planets: [], ra: 10.8973, radius: 19.1, spectral: 'K0III', temperature: 4698 },
	/** Derived: mass, radius and temperature from the A3V dwarf sequence. */
	{ absMagnitude: 1.72, dec: -58.8012, id: 'beta_circini', kind: 'hot', mass: 1.86, name: 'Beta Circini', parallax: 33.8205, planets: [], ra: 229.3788, radius: 1.86, spectral: 'A3V', temperature: 8600 },
	/** Parallax from Hipparcos. Derived: mass and temperature from the A7V dwarf sequence, radius from luminosity. Giant: a subgiant of 3.3 solar radii. */
	{ absMagnitude: 0.88, dec: -61.9414, id: 'alpha_pictoris', kind: 'giant', mass: 1.77, name: 'Alpha Pictoris', parallax: 33.78, planets: [], ra: 102.0479, radius: 3.25, spectral: 'A7IV', temperature: 7760 },
	/** Parallax from Hipparcos. Derived: mass, radius and temperature from the B9V dwarf sequence. */
	{ absMagnitude: -0.3, dec: 29.0904, id: 'alpheratz', kind: 'hot', mass: 2.75, name: 'Alpheratz', parallax: 33.62, planets: [], ra: 2.0969, radius: 2.49, spectral: 'B9p', temperature: 10700 },
	/** Derived: mass, radius and temperature from the A0V dwarf sequence. */
	{ absMagnitude: 1.38, dec: 2.7073, id: 'gamma_ophiuchi', kind: 'hot', mass: 2.18, name: 'Gamma Ophiuchi', parallax: 33.6174, planets: [], ra: 266.9732, radius: 2.19, spectral: 'A0V', temperature: 9700 },
	/** Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 1.41, dec: -58.8532, id: 'gliese_404_1', kind: 'giant', mass: 1.5, name: 'Gliese 404.1', parallax: 33.5225, planets: [], ra: 163.3734, radius: 7.65, spectral: 'K0III-IV', temperature: 4879 },
	/** Spectral type estimated from B-V, HYG gives only the class Am. Derived: mass, radius and temperature from the A9.5V dwarf sequence. */
	{ absMagnitude: 2.48, dec: 55.173, id: 'nu2_draconis', kind: 'hot', mass: 1.68, name: 'Nu2 Draconis', parallax: 33.4187, planets: [], ra: 263.0665, radius: 1.74, spectral: 'A9.5V', temperature: 7310 },
	/** Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 0.69, dec: 67.6615, id: 'delta_draconis', kind: 'giant', mass: 1.5, name: 'Delta Draconis', parallax: 33.3499, planets: [], ra: 288.1384, radius: 11.5, spectral: 'G9III', temperature: 4767 },
	{
		absMagnitude: 2.41,
		dec: 35.6574,
		id: 'kappa_coronae_borealis',
		kind: 'giant',
		mass: 1.33,
		name: 'Kappa Coronae Borealis',
		parallax: 33.3432,
		planets: [
			{ distance: 2.5, mass: 635.7, name: 'kap CrB b', period: 1254 },
		],
		ra: 237.8081,
		radius: 4.68,
		spectral: 'K0III-IV',
		temperature: 4840,
	},
	/** Derived: mass from a typical giant, radius from luminosity, temperature from the G5V dwarf sequence. Giant: a subgiant of 2.8 solar radii. */
	{ absMagnitude: 2.68, dec: 10.0862, id: 'kappa_delphini', kind: 'giant', mass: 1.5, name: 'Kappa Delphini', parallax: 33.3213, planets: [], ra: 309.7824, radius: 2.81, spectral: 'G5IV', temperature: 5660 },
	/** Derived: mass, radius and temperature from the A5V dwarf sequence. */
	{ absMagnitude: 1.99, dec: -53.4494, id: 'theta_indi', kind: 'hot', mass: 1.88, name: 'Theta Indi', parallax: 33.0546, planets: [], ra: 319.9664, radius: 1.78, spectral: 'A5V', temperature: 8100 },
	/** Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 1.38, dec: 34.2149, id: '46_leonis_minoris', kind: 'giant', mass: 1.5, name: '46 Leonis Minoris', parallax: 32.9211, planets: [], ra: 163.3279, radius: 9.09, spectral: 'K0III-IV', temperature: 4649 },
	/** Derived: mass from a typical giant, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 0.7, dec: -47.2915, id: 'alpha_indi', kind: 'giant', mass: 1.5, name: 'Alpha Indi', parallax: 32.8988, planets: [], ra: 309.3917, radius: 11.6, spectral: 'K0III', temperature: 4748 },
	/** Derived: mass from the F0V dwarf sequence, radius from luminosity, temperature from B-V. */
	{ absMagnitude: 1.12, dec: -15.3986, id: 'xi_serpentis', kind: 'giant', mass: 1.61, name: 'Xi Serpentis', parallax: 32.8828, planets: [], ra: 264.3967, radius: 2.94, spectral: 'F0IIIp', temperature: 7712 },
	/** Derived: mass, radius and temperature from the A0V dwarf sequence. */
	{ absMagnitude: 0.46, dec: 38.3184, id: 'alpha2_canum_venaticorum', kind: 'hot', mass: 2.18, name: 'Alpha2 Canum Venaticorum', parallax: 32.7227, planets: [], ra: 194.0071, radius: 2.19, spectral: 'A0spe', temperature: 9700 },
];
