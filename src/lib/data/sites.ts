import { ELEMENTS, elementBySymbol, LORE, zs, type Element } from '#data/elements.js';

export type SiteId = 'accelerator' | 'bigbang' | 'cosmic' | 'decay' | 'lowmass' | 'massive' | 'neutron' | 'reactor' | 'whitedwarf';

interface Site {
	/** One sentence on what the source really is, shown on its card. */
	blurb: string;
	color: string;
	/** Shown while it is locked. */
	gate: string;
	glyph: string;
	name: string;
	/** Cosmos object whose discovery opens it. */
	object?: string;
	/** Elements whose identification opens it, for the sites no Cosmos object gates. */
	opensWith?: string;
	short: string;
}

export interface Seed {
	/** Elements forged elsewhere first. */
	needs: number[];
	/** Cosmos object to discover first. */
	object?: string;
	why: string;
}

export interface Chain {
	/** Z → what must happen before that step can start. */
	seeds: Record<number, Seed>;
	steps: number[];
}

export const SITES: Record<SiteId, Site> = {
	accelerator: {
		blurb: 'Particle accelerators fuse a beam and a target into superheavy elements, a few atoms at a time.',
		color: '#8a93a6',
		gate: 'Identify fermium',
		glyph: '⊕',
		name: 'Accelerator',
		opensWith: 'Fm',
		short: 'Accelerator',
	},
	bigbang: {
		blurb: 'The first minutes of the universe made hydrogen, helium and a trace of lithium.',
		color: '#9db8ff',
		gate: 'Given',
		glyph: '☀',
		name: 'Big Bang',
		short: 'Big Bang',
	},
	cosmic: {
		blurb: 'Fast nuclei from space chip carbon, nitrogen and oxygen into lighter beryllium and boron.',
		color: '#6ff0c4',
		gate: 'Find the cosmic rays',
		glyph: '⇶',
		name: 'Cosmic rays',
		object: 'cosmic_rays',
		short: 'Cosmic rays',
	},
	decay: {
		blurb: 'Uranium and thorium decay through a chain of short-lived radioactive elements.',
		color: '#c6f36b',
		gate: 'Identify uranium and thorium',
		glyph: '☢',
		name: 'Radioactive decay',
		opensWith: 'U Th',
		short: 'Decay',
	},
	lowmass: {
		blurb: 'Stars like the Sun swell into red giants and slowly build heavier elements by catching neutrons.',
		color: '#ffb36b',
		gate: 'Discover Mira',
		glyph: '⬤',
		name: 'Dying low-mass stars',
		object: 'mira',
		short: 'Red giants',
	},
	massive: {
		blurb: 'Stars over eight times the Sun end as supernovae that forge and scatter everything up to iron and beyond.',
		color: '#ff6b8b',
		gate: 'Discover the Crab Nebula',
		glyph: '✸',
		name: 'Exploding massive stars',
		object: 'crab_nebula',
		short: 'Supernovae',
	},
	neutron: {
		blurb: 'Two neutron stars colliding throw out gold, platinum and the heaviest elements in a flash of rapid neutron capture.',
		color: '#b98aff',
		gate: 'Detect the GW170817 kilonova',
		glyph: '✺',
		name: 'Merging neutron stars',
		object: 'kilonova',
		short: 'Kilonova',
	},
	reactor: {
		blurb: 'Your reactor bombards uranium into elements nature barely leaves on Earth.',
		color: '#8a93a6',
		gate: 'Identify uranium',
		glyph: '⚛',
		name: 'Reactor',
		opensWith: 'U',
		short: 'Reactor',
	},
	whitedwarf: {
		blurb: 'A white dwarf that grows too heavy detonates, making most of the iron in the universe.',
		color: '#e6ecff',
		gate: "Discover Tycho's Supernova",
		glyph: '◎',
		name: 'Exploding white dwarfs',
		object: 'tycho',
		short: 'White dwarfs',
	},
};

export const SITE_IDS = Object.keys(SITES) as SiteId[];

/** Beam then target of each element's discovery reaction, both forged elsewhere first. */
const BEAMS: Record<string, string> = {
	Bh: 'Cr Bi', Cn: 'Zn Pb', Db: 'N Cf', Ds: 'Ni Pb', Fl: 'Ca Pu', Hs: 'Fe Pb', Lr: 'B Cf', Lv: 'Ca Cm', Mc: 'Ca Am', Md: 'He Es', Mt: 'Fe Bi', Nh: 'Zn Bi',
	No: 'Ne U', Og: 'Ca Cf', Rf: 'C Cf', Rg: 'Ni Bi', Sg: 'O Cf', Ts: 'Ca Bk',
};

const ACCELERATED = ELEMENTS.slice(100);

/** No `u` in the vowels: "a uranium target". */
function withArticle(symbol: string): string {
	const name = elementBySymbol(symbol).name.toLowerCase();
	return `${/^[aeio]/.test(name) ? 'an' : 'a'} ${name}`;
}

/** Each site forges what it makes most of in Johnson's data, except by design Li, the decay chain, Np and Pu (reactor), Pb and Bi. */
export const CHAINS: Record<SiteId, Chain> = {
	accelerator: {
		seeds: Object.fromEntries(
			ACCELERATED.map(element => {
				const reaction = BEAMS[element.symbol];
				const [beam, target] = reaction.split(' ').map(withArticle);
				return [element.z, { needs: zs(reaction), why: `${beam[0].toUpperCase()}${beam.slice(1)} beam on ${target} target.` }];
			}),
		),
		steps: ACCELERATED.map(element => element.z),
	},
	bigbang: { seeds: { 3: { needs: [], object: 'cmb', why: "The Big Bang's lithium shows in the oldest light there is." } }, steps: zs('H He Li') },
	cosmic: { seeds: { 4: { needs: zs('C N O'), why: 'Cosmic rays chip it off carbon, nitrogen and oxygen.' } }, steps: zs('Be B') },
	decay: { seeds: { 84: { needs: zs('U Th'), why: 'These are born from uranium and thorium decaying.' } }, steps: zs('Po At Rn Fr Ra Ac Pa') },
	lowmass: {
		seeds: { 6: { needs: zs('He'), why: 'A red giant fuses helium into carbon.' }, 38: { needs: zs('Fe'), why: 'Slow neutron capture builds on iron seeds.' } },
		steps: zs('C N Sr Y Zr Nb Mo Cd Sn Te Ba La Ce Nd Hf W Hg Tl Pb Bi'),
	},
	massive: {
		seeds: { 8: { needs: zs('He'), why: 'A massive star fuses helium into oxygen.' } },
		steps: zs('O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ga Ge As Se Br Kr Rb'),
	},
	neutron: {
		seeds: { 44: { needs: zs('Fe'), why: 'Rapid neutron capture builds on iron seeds.' } },
		steps: zs('Ru Rh Pd Ag In Sb I Xe Cs Pr Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Ta Re Os Ir Pt Au Th U'),
	},
	reactor: { seeds: { 43: { needs: zs('U'), why: 'The reactor splits and bombards uranium.' } }, steps: zs('Tc Pm Np Pu Am Cm Bk Cf Es Fm') },
	whitedwarf: {
		seeds: { 22: { needs: zs('C O'), why: 'A white dwarf is the carbon and oxygen core a star leaves behind.' } },
		steps: zs('Ti V Cr Mn Fe Co Ni Cu Zn'),
	},
};

/** Nuclei per second at study level 0: each site's slowest element takes 10 days. */
export const BASE_RATES = Object.fromEntries(
	SITE_IDS.map(id => [id, Math.max(...CHAINS[id].steps.map(z => ELEMENTS[z - 1].need)) / (10 * 86_400)]),
) as Record<SiteId, number>;

export const FORGED_BY: Record<number, SiteId> = Object.fromEntries(SITE_IDS.flatMap(id => CHAINS[id].steps.map(z => [z, id])));

/** For elements whose lore names no specific reaction. */
const SITE_REACTIONS: Partial<Record<SiteId, string>> = {
	lowmass: 'slow neutron capture in a red giant',
	massive: 'neutron capture in a massive star',
	neutron: 'rapid neutron capture in a kilonova',
	whitedwarf: 'a white dwarf detonating',
};

export const reactionOf = (element: Element): string => LORE[element.symbol]?.reaction ?? SITE_REACTIONS[FORGED_BY[element.z]] ?? '';

export const DECAY_SITES: SiteId[] = ['accelerator', 'decay'];

/** Per open decay site, times `1 + study level`. */
export const DECAY_EVENTS_PER_SECOND = 0.5;

export const siteStudyCost = (level: number) => 1e9 * 4 ** level;

/** Identified elements that make the next forge buyable: the first forge is free, the second needs 5 elements, the third 15... */
export const FORGE_MILESTONES = [5, 15, 35, 70];

export const MAX_FORGES = 1 + FORGE_MILESTONES.length;

/** A source holding a forge stops while this many of the elements it forged are unread, so time away never forges far ahead of reading. */
export const MAX_UNREAD = 2;

/** A forge costs this many seconds of Starlight production when bought. */
export const FORGE_COST_SECONDS = 1800;

/** Shared Collider injections that synthesize element `z` past 118: 30K for 119, then ×1.5 per element. */
export const colliderGoal = (z: number) => 30_000 * 1.5 ** (z - 119);
