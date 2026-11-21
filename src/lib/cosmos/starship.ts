import { Box3, BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, Matrix4, Quaternion, SphereGeometry, Vector3 } from 'three/webgpu';
import { PART_IDS, type PartId } from '#data/starship.js';
import { accented, Buildable } from './buildable.js';
import { OcclusionBake, unoccluded } from './occlusion.js';
import { UP } from './space.js';

export type ShipParts = Readonly<Record<PartId, number>>;

/** Over half an Earth radius, far out of scale on purpose so the ship can be seen next to the Earth. */
export const SHIP_LENGTH = 0.9;
const QUARTER_TURN = Math.PI / 2;
/** Sides of a round part, each one a line of its wireframe: more of them fill the cage in. */
const RADIAL = 24;
/** Angles around the ship's axis (0 is +Y, a quarter turn is +Z) of the parts that sit between the axes. */
const DIAGONALS = [1, 3, 5, 7].map(i => (i * Math.PI) / 4);
const AXES = [0, 1, 2, 3].map(i => i * QUARTER_TURN);

/**
 * Faces of the model never lie in the same plane: where two parts meet, one ends a few thousandths of the ship's length inside the other
 * (`SINK`) or stops short of it, because two coplanar faces flicker against each other, the wireframe lines included.
 */
const SINK = 0.01;

/**
 * Distance between the vertices of a part. The ambient occlusion is stored per vertex, so a contact only darkens if a vertex stands
 * near it: faces and sides longer than this are cut into rings and cells.
 */
const GRID = 0.05;
const cuts = (length: number) => Math.max(1, Math.ceil(length / GRID));

/** Cylinder along the ship's +X axis from `from` to `to`, its caps cut into rings like its side. */
const rod = (radius: number, from: number, to: number, radial = RADIAL) =>
	revolve(
		[
			[from, 0],
			[from, radius],
			[to, radius],
			[to, 0],
		],
		radial,
	);

/** Cone along +X from `from` to `to`, `rear` wide at the back and `front` at the nose end. Three's cylinders stand along Y, so the geometry is turned, not the mesh. */
const cone = (rear: number, front: number, from: number, to: number, radial = RADIAL) =>
	new CylinderGeometry(front, rear, to - from, radial, cuts(to - from))
		.rotateZ(-QUARTER_TURN)
		.translate((from + to) / 2, 0, 0);

type Profile = readonly (readonly [x: number, radius: number])[];

/** The profile with every segment longer than `GRID` cut in equal parts, they keep their slope, except the segments listed in `open`. */
const densify = (profile: Profile, open: readonly number[]): Profile =>
	profile.flatMap(([x0, r0], i) => {
		const [x1, r1] = profile[i + 1] ?? [x0, r0];
		const parts = open.includes(i) ? 1 : cuts(Math.hypot(x1 - x0, r1 - r0));
		return Array.from({ length: parts }, (_, part) => [x0 + ((x1 - x0) * part) / parts, r0 + ((r1 - r0) * part) / parts] as const);
	});

/**
 * Solid of revolution around the ship's X axis, from `[x, radius]` points going from the axis out and back (counterclockwise seen with x
 * to the right and the radius up). Every segment is shaded along its own slope with a hard edge to the next, so a short segment at a rim is
 * a chamfer that catches the light, and a round part still has smooth normals around the axis. The segments listed in `open` are never
 * cut: a face that nothing ever stands against has no occlusion to hold.
 */
const revolve = (rough: Profile, radial = RADIAL, open: readonly number[] = []) => {
	const profile = densify(rough, open);
	const [positions, normals, uvs, indices]: [number[], number[], number[], number[]] = [[], [], [], []];
	for (let i = 0; i + 1 < profile.length; i++) {
		const [x0, r0] = profile[i];
		const [x1, r1] = profile[i + 1];
		const size = Math.hypot(x1 - x0, r1 - r0);
		const [nx, nr] = [-(r1 - r0) / size, (x1 - x0) / size];
		const first = positions.length / 3;
		for (let k = 0; k <= radial; k++) {
			const [cos, sin] = [Math.cos((k / radial) * Math.PI * 2), Math.sin((k / radial) * Math.PI * 2)];
			positions.push(x0, r0 * cos, r0 * sin, x1, r1 * cos, r1 * sin);
			normals.push(nx, nr * cos, nr * sin, nx, nr * cos, nr * sin);
			uvs.push(k / radial, 0, k / radial, 1);
			if (k < radial) indices.push(first + 2 * k, first + 2 * k + 2, first + 2 * k + 1, first + 2 * k + 1, first + 2 * k + 2, first + 2 * k + 3);
		}
	}
	return new BufferGeometry()
		.setAttribute('position', new Float32BufferAttribute(positions, 3))
		.setAttribute('normal', new Float32BufferAttribute(normals, 3))
		.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
		.setIndex(indices);
};

/** Box of `length` along X, `radial` outward and `across` sideways, its center `radius` out from the axis at `angle`. */
const panel = (length: number, radial: number, across: number, x: number, radius: number, angle: number) =>
	new BoxGeometry(length, radial, across, cuts(length), cuts(radial), cuts(across)).rotateX(angle).translate(x, radius * Math.cos(angle), radius * Math.sin(angle));

const strut = (from: Vector3, to: Vector3, radius = 0.012) =>
	new CylinderGeometry(radius, radius, from.distanceTo(to), 6, cuts(from.distanceTo(to))).applyMatrix4(
		new Matrix4().compose(new Vector3().lerpVectors(from, to, 0.5), new Quaternion().setFromUnitVectors(UP, to.clone().sub(from).normalize()), new Vector3(1, 1, 1)),
	);

/** Shock absorbers from inside the pusher plate to inside the pulse unit magazine. */
const absorbers = () =>
	AXES.map(angle => {
		const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
		return strut(new Vector3(-0.49, 0.25 * cos, 0.25 * sin), new Vector3(-0.28, 0.105 * cos, 0.105 * sin));
	});

/** The control rods stand around the magazine, between the angles of the absorbers, from inside the shadow shield to a ring at their free end. */
const controlRods = () => [
	...[0, 1, 2, 3, 4, 5, 6, 7].map(i => {
		const angle = QUARTER_TURN / 4 + (i * Math.PI) / 4;
		return rod(0.007, -0.3, -0.1 + SINK, 5).translate(0, 0.17 * Math.cos(angle), 0.17 * Math.sin(angle));
	}),
	accented(new CylinderGeometry(0.17, 0.17, 0.008, RADIAL, 1, true).rotateZ(-QUARTER_TURN).translate(-0.29, 0, 0)),
];

/**
 * A square frame of the truss at `x`. Its z bars are thinner and shorter than its y bars, so the two never share a face where they cross
 * at the corners.
 */
const frame = (x: number) => [0.04, -0.04].flatMap(offset => [new BoxGeometry(0.008, 0.092, 0.008).translate(x, 0, offset), new BoxGeometry(0.006, 0.008, 0.084).translate(x, offset, 0)]);

/** Core and longerons from inside the shield cone to inside the cabin, joined by the frames. */
const truss = () => [
	rod(0.012, -0.03, 0.3 + SINK, 8),
	...DIAGONALS.map(angle => rod(0.007, 0, 0.3 + SINK, 4).translate(0, 0.057 * Math.cos(angle), 0.057 * Math.sin(angle))),
	...[0.09, 0.17, 0.25].flatMap(frame),
];

/** Rotates a piece of the dish from its own axis (+X, the way it faces) to the dish's place on top of the mast, tilted a little toward the nose. */
const dished = (geometry: BufferGeometry) => geometry.rotateZ(QUARTER_TURN - 0.4).translate(0.34, 0.2, 0);

/** A shell with a hollow face, a feed on a rod in front and a mast down to the cabin. */
const dish = () => [
	new CylinderGeometry(0.008, 0.008, 0.138, 8).translate(0.34, 0.134, 0),
	dished(
		revolve([
			[0, 0],
			[0.01, 0.03],
			[0.022, 0.06],
			[0.032, 0.09],
			[0.036, 0.09],
			[0.026, 0.06],
			[0.016, 0.03],
			[0.006, 0],
		]),
	),
	accented(dished(rod(0.004, 0.003, 0.075, 6))),
	accented(dished(new SphereGeometry(0.009, 8, 5).translate(0.078, 0, 0))),
];

/** A generator on the end of the boom, `side` is 1 or -1, its cooling fins in the accent color. */
const generator = (side: number) => [
	new CylinderGeometry(0.026, 0.026, 0.09, 12, 3).translate(0.06, side * 0.3, 0),
	...[0.27, 0.3, 0.33].map(y => accented(new CylinderGeometry(0.048, 0.048, 0.006, 12).translate(0.06, side * y, 0))),
];

/**
 * An Orion-style nuclear pulse ship, 1 long in its own space with the nose toward +X, scaled to `SHIP_LENGTH` by the group. Back to
 * front: the pusher `plate`, the `pulse` magazine with its `rods`, the `shadow` and `shield` discs, then the `truss` that carries
 * everything else up to the `cabin`. Each part is built on its own, along the axis that reads best, and painted in its own colors:
 * tungsten, lead and carbon for the drive, white and aluminium for the crew, gold foil on the battery bank and the telescope.
 */
export class Starship {
	readonly group = new Group();
	readonly parts: Readonly<Record<PartId, Buildable>> = {
		antenna: new Buildable(dish(), 'y', { accent: '#aeb5be', base: '#f1f3f5', gloss: 0.2 }),
		battery: new Buildable(
			[QUARTER_TURN, QUARTER_TURN * 3].map(angle => panel(0.09, 0.075, 0.05, 0.15, 0.0655, angle)),
			'x',
			{ accent: '#8c6d24', base: '#d4ad52', crinkle: 1, gloss: 0.75 },
		),
		cabin: new Buildable(
			[
				revolve(
					[
						[0.3, 0],
						[0.3, 0.074],
						[0.306, 0.08],
						[0.395, 0.08],
					],
					RADIAL,
				),
				new SphereGeometry(0.08, RADIAL, 10, 0, Math.PI * 2, 0, QUARTER_TURN).rotateZ(-QUARTER_TURN).translate(0.395, 0, 0),
				accented(rod(0.083, 0.335, 0.365)),
			],
			'x',
			{ accent: '#3d4860', base: '#e8ebef', gloss: 0.25, seams: { angles: [0.7, 3.8], rings: [0.318, 0.385] } },
		),
		charts: new Buildable(
			[
				new SphereGeometry(0.022, 10, 6).translate(0.478, 0, 0),
				...[0, 1, 2].map(i => rod(0.01, 0.455, 0.5, 8).translate(0, 0.045 * Math.cos((i * Math.PI * 2) / 3), 0.045 * Math.sin((i * Math.PI * 2) / 3))),
			],
			'x',
			{ accent: '#98a4b6', base: '#2f3541', gloss: 0.5 },
		),
		clock: new Buildable([new BoxGeometry(0.06, 0.04, 0.04).translate(0.36, 0, -0.09), new CylinderGeometry(0.014, 0.014, 0.03, 12).translate(0.36, 0.03, -0.09)], 'x', {
			accent: '#2c313b',
			base: '#b8bec7',
			gloss: 0.5,
		}),
		computer: new Buildable([rod(0.095, 0.295, 0.325, 16)], 'x', { accent: '#8c95a4', base: '#5d6470', gloss: 0.45 }),
		life: new Buildable(
			[0, Math.PI].map(angle => new SphereGeometry(0.03, 16, 10).translate(0.245, 0.07 * Math.cos(angle), 0)),
			'x',
			{ accent: '#9fa7b1', base: '#eceff2', gloss: 0.3 },
		),
		plate: new Buildable(
			[
				revolve(
					[
						[-0.5, 0],
						[-0.5, 0.254],
						[-0.496, 0.26],
						[-0.484, 0.26],
						[-0.48, 0.254],
						[-0.48, 0],
					],
					56,
					[0],
				),
			],
			'y',
			{ accent: '#6a6f7a', base: '#4a4e57', gloss: 0.55, seams: { angles: [0.5, 2.6], circles: [0.1, 0.19] } },
		),
		pulse: new Buildable(
			[
				...absorbers(),
				revolve([
					[-0.3, 0],
					[-0.3, 0.112],
					[-0.292, 0.12],
					[-0.1 + SINK, 0.12],
					[-0.1 + SINK, 0],
				]),
				rod(0.135, -0.22, -0.19),
			],
			'x',
			{ accent: '#585d67', band: [-0.221, -0.189], base: '#80868f', gloss: 0.5, seams: { angles: [1.2], rings: [-0.265, -0.15] } },
		),
		radiators: new Buildable(
			DIAGONALS.flatMap(angle => [panel(0.14, 0.108, 0.004, 0.19, 0.106, angle), accented(panel(0.12, 0.008, 0.012, 0.19, 0.075, angle))]),
			'x',
			{ accent: '#8d949f', base: '#23262c', gloss: 0.06 },
		),
		rods: new Buildable(controlRods(), 'x', { accent: '#c8ccd2', base: '#2d3036', gloss: 0.5 }),
		rtg: new Buildable([new CylinderGeometry(0.012, 0.012, 0.64, 8, cuts(0.64)).translate(0.06, 0, 0), ...generator(1), ...generator(-1)], 'y', { accent: '#b8bdc6', base: '#2a2c32', gloss: 0.5 }),
		shadow: new Buildable(
			[
				revolve(
					[
						[-0.1, 0],
						[-0.1, 0.18],
						[-0.09, 0.19],
						[-0.05, 0.19],
						[-0.04, 0.18],
						[-0.04, 0],
					],
					40,
				),
			],
			'x',
			{ accent: '#55585d', base: '#6f7378', gloss: 0.35, seams: { angles: [0.9, 3.9], circles: [0.09, 0.15] } },
		),
		shield: new Buildable(
			[
				revolve([
					[-0.04 - SINK, 0],
					[-0.04 - SINK, 0.14],
					[0.06, 0.04],
					[0.06, 0],
				]),
			],
			'x',
			{ accent: '#a3aab4', base: '#dadde2', gloss: 0.2, seams: { angles: [2.2] } },
		),
		telescope: new Buildable(
			[
				rod(0.022, 0.33, 0.44, 16).translate(0, 0, 0.095),
				accented(rod(0.03, 0.43, 0.46, 16).translate(0, 0, 0.095)),
				accented(new BoxGeometry(0.026, 0.02, 0.04).translate(0.35, 0, 0.085)),
			],
			'x',
			{ accent: '#2b2f38', base: '#d2ab50', crinkle: 1, gloss: 0.7 },
		),
		thrusters: new Buildable(
			DIAGONALS.map(angle => cone(0.026, 0.012, -0.04 - SINK, 0.04, 12).translate(0, 0.165 * Math.cos(angle), 0.165 * Math.sin(angle))),
			'x',
			{ accent: '#8b95a5', base: '#40444c', gloss: 0.5 },
		),
		truss: new Buildable(truss(), 'x', { accent: '#7f8691', base: '#b6bcc5', gloss: 0.6 }),
	};

	/** Middle of the ship's bounding box, in the group's parent space while the group is at the origin and unturned, scaled like the ship. */
	readonly center = new Vector3();
	/** Radius of the sphere around `center` that holds the whole ship. */
	readonly radius: number;

	/**
	 * The occlusion of each part once baked, kept for the whole page: the model is the same every time, so a ship created when the Cosmos
	 * reopens gets it at once instead of baking again. About 40 KB (9000 floats).
	 */
	static readonly baked = new Map<PartId, Float32Array>();
	#bake: OcclusionBake | null = null;

	constructor() {
		for (const id of PART_IDS) this.group.add(this.parts[id].group);
		const geometries = PART_IDS.map(id => this.parts[id].mesh.geometry);
		const pending = PART_IDS.filter(id => !Starship.baked.has(id));
		for (const id of PART_IDS) {
			const cached = Starship.baked.get(id);
			this.parts[id].mesh.geometry.setAttribute('occlusion', cached ? new Float32BufferAttribute(cached, 1) : unoccluded(this.parts[id].mesh.geometry));
		}
		if (pending.length) {
			this.#bake = new OcclusionBake(geometries, pending.map(id => this.parts[id].mesh.geometry), (index, occlusion) => {
				occlusion.needsUpdate = true;
				Starship.baked.set(pending[index], occlusion.array as Float32Array);
			});
		}
		this.group.scale.setScalar(SHIP_LENGTH);
		const box = new Box3().setFromObject(this.group);
		box.getCenter(this.center);
		this.radius = box.getSize(new Vector3()).length() / 2;
	}

	/** Whether some part still waits for its occlusion. */
	get baking() {
		return this.#bake !== null;
	}

	/**
	 * Bakes the occlusion of the parts that have none yet, in build order, for about `budgetMs` (all of it by default). A part shows no
	 * occlusion until its bake is done.
	 */
	bake(budgetMs = Infinity) {
		if (this.#bake?.step(budgetMs)) this.#bake = null;
	}

	/**
	 * Shows only the first parts of `PART_IDS`, `share` of them rounded up: 0 shows none and 1 shows the whole ship. Only hides, a part
	 * keeps its own build progress.
	 */
	reveal(share: number) {
		const shown = Math.ceil(share * PART_IDS.length);
		PART_IDS.forEach((id, index) => (this.parts[id].group.visible = index < shown));
	}
}
