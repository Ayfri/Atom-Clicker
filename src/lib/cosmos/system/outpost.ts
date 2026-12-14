import { BoxGeometry, type BufferGeometry, CylinderGeometry, Group, MathUtils, SphereGeometry, Vector3 } from 'three/webgpu';
import { createRandom } from '#helpers/random.js';
import { accented, Buildable, type Look } from '../buildable.js';
import { cone, panel, QUARTER_TURN, revolve, rod, strut } from '../shapes.js';
import { TURN, UP } from '../space.js';
import { type Lamp, Lamps } from './lamps.js';

/** The base stands within this many degrees of a body's equator, out of the star's polar glare. */
const SITE_LATITUDE = 35;
export const BASE_REACH = 0.08;
/** How far the faceted sphere of a moon (48x34) dips under the true one: `(1 - cos(pi / 48)) + (1 - cos(pi / 68))`. Planets sag less. */
const FACET_SAG = 0.0032;
/** Height of the feet of the base's pieces, in radii: the surface curves away from the flat base and the facets dip, so a piece ending at the surface would hover at grazing angles. */
export const FOOTING = -(BASE_REACH ** 2 / 2 + FACET_SAG);

/** Where a colony's base stands on its world, as a unit vector from its center: its own stream of the body's seed, so it always stands in the same place. */
export const siteOf = (seed: number) => {
	const random = createRandom(seed + 2);
	const latitude = MathUtils.degToRad((random() * 2 - 1) * SITE_LATITUDE);
	const longitude = random() * TURN;
	return new Vector3(Math.cos(latitude) * Math.cos(longitude), Math.sin(latitude), Math.cos(latitude) * Math.sin(longitude));
};

/** Outposts are another model than the ship, so none of them reads the ship's occlusion volume. */
const paint = (base: string, accent: string, extra: Partial<Look> = {}): Look => ({ accent, base, gloss: 0.3, occlusion: false, ...extra });

/** How far a part that builds between `from` and `to` of its colony piece is built when the piece is at `fraction`. */
const share = (fraction: number, from: number, to: number) => (fraction >= to ? 1 : Math.max(0, (fraction - from) / (to - from)));

const around = (x: number, distance: number, angle: number) => new Vector3(x, distance * Math.cos(angle), distance * Math.sin(angle));

const STATION_DIAGONALS = [1, 3, 5, 7].map(i => (i * Math.PI) / 4);
const STATION_SIDES = [0, 1, 2, 3].map(i => i * QUARTER_TURN);
const TRUSS_FRAMES = [-0.1, -0.15, -0.2, -0.25];

/** Its z bars are thinner and shorter than its y bars, so the two never share a face at the corners. */
const squareFrame = (x: number) => [0.025, -0.025].flatMap(offset => [new BoxGeometry(0.006, 0.056, 0.006).translate(x, 0, offset), new BoxGeometry(0.005, 0.006, 0.05).translate(x, offset, 0)]);

const bracing = () =>
	TRUSS_FRAMES.slice(0, -1).flatMap((x, bay) =>
		STATION_SIDES.map((angle, face) => {
			const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
			const slide = (bay + face) % 2 ? 0.025 : -0.025;
			const at = (along: number, across: number) => new Vector3(along, 0.025 * cos - across * sin, 0.025 * sin + across * cos);
			return accented(strut(at(x, -slide), at(TRUSS_FRAMES[bay + 1], slide), 0.0025, 4));
		}),
	);

/** The spine of the station along its spin axis (+X, rear to front). The longerons start inside the service module, never on its front face. */
const spine = () => [
	rod(0.042, -0.3, -0.255, 20),
	accented(rod(0.044, -0.285, -0.27, 20, true)),
	rod(0.01, -0.26, -0.075, 8),
	...STATION_DIAGONALS.map(angle => rod(0.004, -0.26, -0.085, 4).translate(0, 0.035 * Math.cos(angle), 0.035 * Math.sin(angle))),
	...TRUSS_FRAMES.flatMap(squareFrame),
	...bracing(),
	rod(0.03, -0.08, 0.075, 16),
	revolve([
		[0.07, 0],
		[0.07, 0.04],
		[0.078, 0.046],
		[0.162, 0.046],
		[0.17, 0.04],
		[0.17, 0],
	]),
	accented(rod(0.0465, 0.088, 0.106, 24, true)),
	/** The port ends past its collar, or their caps would share a plane. */
	rod(0.02, 0.165, 0.205, 16),
	accented(rod(0.026, 0.19, 0.2, 16)),
	...[QUARTER_TURN, QUARTER_TURN * 3].flatMap(angle => [
		new CylinderGeometry(0.016, 0.016, 0.034, 12).translate(0, 0.06, 0).rotateX(angle).translate(0.135, 0, 0),
		accented(new CylinderGeometry(0.019, 0.019, 0.008, 12, 1, true).translate(0, 0.072, 0).rotateX(angle).translate(0.135, 0, 0)),
	]),
];

const ring = () => [
	rod(0.05, -0.045, 0.045, 24),
	...[-0.045, 0.035].map(from => accented(rod(0.052, from, from + 0.01, 24, true))),
	...[0, 1, 2, 3].map(i => new CylinderGeometry(0.008, 0.008, 0.127, 8).translate(0, 0.1085, 0).rotateX(i * QUARTER_TURN)),
	revolve(
		[
			[-0.03, 0.176],
			[-0.03, 0.209],
			[-0.024, 0.215],
			[0.024, 0.215],
			[0.03, 0.209],
			[0.03, 0.176],
			[0.024, 0.17],
			[-0.024, 0.17],
			[-0.03, 0.176],
		],
		40,
	),
	accented(rod(0.217, -0.012, 0.012, 40, true)),
	...Array.from({ length: 12 }, (_, i) => accented(panel(0.068, 0.056, 0.012, 0, 0.193, (i * Math.PI) / 6))),
];

const wings = () =>
	[0, Math.PI].flatMap(angle => [
		panel(0.03, 0.2, 0.003, -0.295, 0.15, angle),
		panel(0.03, 0.2, 0.003, -0.255, 0.15, angle),
		accented(panel(0.006, 0.205, 0.005, -0.275, 0.1525, angle)),
		accented(panel(0.024, 0.014, 0.014, -0.275, 0.048, angle)),
	]);

/** The manifold is shorter than the fin so their ends never share a plane. */
const fins = () => [QUARTER_TURN, QUARTER_TURN * 3].flatMap(angle => [panel(0.13, 0.11, 0.003, -0.165, 0.095, angle), accented(panel(0.12, 0.02, 0.008, -0.165, 0.035, angle))]);

const STATION_LAMPS: readonly Lamp[] = [
	{ at: new Vector3(-0.275, -0.254, 0), color: '#ff3b30', owner: 0, size: 0.005 },
	{ at: new Vector3(-0.275, 0.254, 0), color: '#34e06b', owner: 0, size: 0.005 },
	{ at: new Vector3(0.208, 0, 0), blink: true, color: '#ffffff', owner: 0, size: 0.005 },
	{ at: new Vector3(0.135, 0, 0.08), color: '#ffffff', owner: 0, size: 0.005 },
	{ at: new Vector3(0.135, 0, -0.08), color: '#ffffff', owner: 0, size: 0.005 },
];

/**
 * The orbital station of a colony, about as long as the ship: spin axis along X, origin at the center of the ring (nothing is farther
 * than 0.4 from it). The spine builds first, then the ring (`rotor`), the wings and the radiators. The lamps light once it is done.
 */
export class Station {
	readonly group = new Group();
	readonly lamps = new Lamps(STATION_LAMPS);
	readonly parts: Readonly<Record<'arrays' | 'frame' | 'radiators' | 'ring', Buildable>> = {
		arrays: new Buildable(wings(), 'y', paint('#1b2a55', '#c0c6cf', { cells: { origin: [-0.31, 0.05], size: [0.01, 0.025] }, gloss: 0.6 })),
		frame: new Buildable(
			spine(),
			'x',
			paint('#d9dde2', '#6f7784', { gloss: 0.45, seams: { angles: [0.7, 3.8], rings: [0.125, 0.15] }, windows: { count: 8, x: [0.09, 0.104] } }),
		),
		radiators: new Buildable(fins(), 'x', paint('#dfe3e8', '#8c95a4', { cells: { origin: [-0.23, 0.04], size: [0.026, 0.11] }, gloss: 0.35 })),
		/** 48 windows put a gap center every 4 periods: the 12 collars, a twelfth of a turn apart, sit in the gaps. */
		ring: new Buildable(ring(), 'r', paint('#e8ebef', '#3d4860', { gloss: 0.25, seams: { rings: [-0.02, 0.02] }, windows: { count: 48, x: [-0.012, 0.012] } })),
	};
	readonly rotor = new Group();

	constructor() {
		this.rotor.add(this.parts.ring.group);
		this.group.add(this.parts.frame.group, this.rotor, this.parts.arrays.group, this.parts.radiators.group, this.lamps.mesh);
	}

	set(fraction: number) {
		const { arrays, frame, radiators, ring } = this.parts;
		frame.set(share(fraction, 0, 0.35));
		ring.set(share(fraction, 0.35, 0.75));
		arrays.set(share(fraction, 0.75, 0.9));
		radiators.set(share(fraction, 0.9, 1));
		this.lamps.set(0, fraction >= 1);
	}
}

/** Every piece of the base is modeled with its up along local +X, which the paint's rings, circles, windows and cells are drawn around. Its group turns that onto the base's +Y. */
const UPRIGHT = QUARTER_TURN;
type Piece = 'berm' | 'habitat' | 'mast' | 'pad' | 'service';
const LAYOUT: Readonly<Record<Piece, readonly [x: number, z: number]>> = { berm: [-0.04, -0.006], habitat: [-0.04, -0.006], mast: [-0.022, 0.04], pad: [0.014, 0], service: [0.016, 0.044] };

/** The H's crossbar ends inside its bars. */
const pad = () => [
	revolve(
		[
			[FOOTING, 0.03],
			[0.0012, 0.03],
			[0.0018, 0.0294],
			[0.0018, 0],
		],
		40,
	),
	accented(
		revolve(
			[
				[0.0016, 0.0235],
				[0.0021, 0.0235],
				[0.0021, 0.0205],
				[0.0016, 0.0205],
			],
			32,
		),
	),
	...[1, -1].map(side => accented(new BoxGeometry(0.0006, 0.012, 0.0018).translate(0.0019, 0, side * 0.004))),
	accented(new BoxGeometry(0.0005, 0.0018, 0.0072).translate(0.00185, 0, 0)),
];

const farm = () => [
	...[1, -1].flatMap(side => [
		rod(0.0045, FOOTING, 0.011, 16, true).translate(0, 0, side * 0.0055),
		new SphereGeometry(0.0045, 16, 4, 0, Math.PI * 2, 0, QUARTER_TURN).rotateZ(-QUARTER_TURN).translate(0.011, 0, side * 0.0055),
	]),
	accented(new BoxGeometry(0.018, 0.0025, 0.0025).translate(0.009 + FOOTING / 2, -0.008, 0)),
	accented(new BoxGeometry(0.0015, 0.0015, 0.012).translate(0.015, -0.008, -0.006)),
	strut(new Vector3(0.0008, 0, -0.006), new Vector3(0.0008, 0, -0.016), 0.0006),
];

const MODULES = [
	[0.018, 0.014],
	[0.004, -0.024],
] as const;

const habitat = () => [
	rod(0.011, FOOTING, 0.006, 24, true),
	new SphereGeometry(0.011, 24, 6, 0, Math.PI * 2, 0, QUARTER_TURN).rotateZ(-QUARTER_TURN).translate(0.006, 0, 0),
	accented(rod(0.0112, 0.0042, 0.0058, 24, true)),
	accented(rod(0.0025, 0.0165, 0.018, 12)),
	...MODULES.flatMap(([y, z]) => [rod(0.0065, FOOTING, 0.0045, 20, true).translate(0, y, z), cone(0.0065, 0.0025, 0.0045, 0.0075, 20).translate(0, y, z)]),
	...MODULES.map(([y, z]) => {
		const [dome, module] = [Math.hypot(y, z), Math.atan2(z, y)];
		return strut(around(0.0022, 0.0105, module), around(0.0022, dome - 0.006, module), 0.0022, 8);
	}),
	new BoxGeometry(0.0045 - FOOTING, 0.013, 0.005).translate((0.0045 + FOOTING) / 2, -0.0155, 0),
	accented(new BoxGeometry(0.0035, 0.0006, 0.0035).translate(0.0022, -0.0222, 0)),
];

const berm = () => [
	revolve(
		[
			[FOOTING, 0.0195],
			[0.001, 0.017],
			[0.0035, 0.0118],
			[0.0035, 0.0105],
		],
		32,
	),
	...MODULES.map(([y, z]) =>
		revolve(
			[
				[FOOTING, 0.0105],
				[0.0025, 0.007],
				[0.0025, 0.006],
			],
			16,
		).translate(0, y, z),
	),
];

/** Leans a dish toward the sky from its own axis (+X, the way it faces) and sets it on top of the mast. */
const dished = (geometry: BufferGeometry) => geometry.rotateZ(0.6).translate(0.0295, 0.0025, 0);

const mast = () => {
	const bays = 4;
	const level = (i: number) => 0.0012 + (i * (0.034 - 0.0012)) / bays;
	const reach = (i: number) => 0.0035 - ((0.0035 - 0.0014) * i) / bays;
	const corner = (i: number, leg: number) => around(level(i), reach(i), (leg * TURN) / 3);
	return [
		new BoxGeometry(0.0012 - FOOTING, 0.009, 0.009).translate((0.0012 + FOOTING) / 2, 0, 0),
		...[0, 1, 2].map(leg => strut(corner(0, leg), corner(bays, leg), 0.0005, 4)),
		...Array.from({ length: bays }, (_, bay) =>
			[0, 1, 2].flatMap(leg => [strut(corner(bay + 1, leg), corner(bay + 1, (leg + 1) % 3), 0.0003, 3), strut(corner(bay, leg), corner(bay + 1, (leg + 1) % 3), 0.0003, 3)]),
		).flat(),
		accented(new BoxGeometry(0.0008, 0.006, 0.006).translate(0.027, 0, 0)),
		accented(
			dished(
				revolve(
					[
						[0, 0],
						[0.0005, 0.0015],
						[0.0011, 0.003],
						[0.0016, 0.0045],
						[0.0018, 0.0045],
						[0.0013, 0.003],
						[0.0008, 0.0015],
						[0.0003, 0],
					],
					16,
				),
			),
		),
		accented(dished(rod(0.0002, 0.0003, 0.004, 4))),
		accented(dished(new SphereGeometry(0.0005, 8, 5).translate(0.004, 0, 0))),
		new BoxGeometry(0.003, 0.004, 0.003).translate(0.0024, -0.0025, 0),
	];
};

const BASE_LAMPS: Readonly<Record<Piece, readonly Lamp[]>> = {
	berm: [],
	habitat: [{ at: new Vector3(0.0052, -0.0222, 0), color: '#ffffff', owner: 1, size: 0.0005 }],
	mast: [
		{ at: new Vector3(0.0345, 0, 0), blink: true, color: '#ff3b30', owner: 2, size: 0.0009 },
		{ at: new Vector3(0.0345, 0, 0), color: '#4a90e2', owner: 2, scan: true, size: 0.0013 },
	],
	pad: Array.from({ length: 8 }, (_, i) => ({ at: around(0.0022, 0.0315, (i * TURN) / 8), color: '#ffb347', owner: 0, size: 0.0006 })),
	service: [{ at: new Vector3(0.0162, -0.008, 0), color: '#ffb347', owner: 0, size: 0.0007 }],
};

/** The surface base of a colony in radii of its world: a landing pad with a fuel farm, a habitat with a berm, and a comms mast. A child of the world's mesh, it turns with the surface. */
export class Base {
	readonly group = new Group();
	readonly lamps: Lamps;
	readonly parts: Readonly<Record<Piece, Buildable>> = {
		berm: new Buildable(berm(), 'r', paint('#867b6d', '#6c6357', { cells: { origin: [FOOTING, 0], size: [0.0014, 0.0035] }, gloss: 0.02 })),
		habitat: new Buildable(habitat(), 'x', paint('#eceff2', '#3d4860', { gloss: 0.3, ground: 0.006, seams: { rings: [0.006, 0.0105] }, windows: { count: 16, x: [0.0045, 0.0055] } })),
		mast: new Buildable(mast(), 'x', paint('#9aa2ad', '#f1f3f5', { gloss: 0.45, ground: 0.004 })),
		pad: new Buildable(pad(), 'r', paint('#8e939a', '#e2b33c', { gloss: 0.08, seams: { angles: [0.4, 0.4 + Math.PI], circles: [0.011, 0.024] } })),
		service: new Buildable(farm(), 'x', paint('#e6e9ed', '#c98a2c', { gloss: 0.35, ground: 0.004, seams: { rings: [0.004, 0.009] } })),
	};

	constructor() {
		const lamps: Lamp[] = [];
		for (const piece of Object.keys(LAYOUT) as Piece[]) {
			const { group } = this.parts[piece];
			group.position.set(LAYOUT[piece][0], 0, LAYOUT[piece][1]);
			group.rotation.z = UPRIGHT;
			group.updateMatrix();
			for (const lamp of BASE_LAMPS[piece]) lamps.push({ ...lamp, at: lamp.at.clone().applyMatrix4(group.matrix) });
			this.group.add(group);
		}
		this.lamps = new Lamps(lamps);
		this.group.add(this.lamps.mesh);
	}

	place(normal: Vector3, radius: number) {
		this.group.position.copy(normal).multiplyScalar(radius);
		this.group.quaternion.setFromUnitVectors(UP, normal);
		this.group.scale.setScalar(radius);
	}

	/** The mast's tip pulses while the Comms mast's sweep turns. */
	scan(on: boolean) {
		this.lamps.scanning.value = on ? 1 : 0;
	}

	set([pad, habitat, mast]: readonly [number, number, number]) {
		const { berm, habitat: dome, mast: tower, pad: slab, service } = this.parts;
		slab.set(share(pad, 0, 0.6));
		service.set(share(pad, 0.6, 1));
		dome.set(share(habitat, 0, 0.7));
		berm.set(share(habitat, 0.7, 1));
		tower.set(mast);
		this.lamps.set(0, pad >= 1);
		this.lamps.set(1, habitat >= 1);
		this.lamps.set(2, mast >= 1);
	}
}
