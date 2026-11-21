import { BoxGeometry, CylinderGeometry, Group, Matrix4, Quaternion, SphereGeometry, Vector3 } from 'three/webgpu';
import { PART_IDS, type PartId } from '#data/starship.js';
import { Buildable } from './buildable.js';
import { UP } from './space.js';

export type ShipParts = Readonly<Record<PartId, number>>;

/** Over half an Earth radius, far out of scale on purpose so the ship can be seen next to the Earth. */
export const SHIP_LENGTH = 0.9;
const QUARTER_TURN = Math.PI / 2;
/** Sides of a round part, each one a line of its wireframe: more of them fill the cage in. */
const RADIAL = 16;

/** Cylinder along the ship's +X axis from `from` to `to`. Three's cylinders stand along Y, so the geometry is turned, not the mesh. */
const rod = (radius: number, from: number, to: number, radial = RADIAL) =>
	new CylinderGeometry(radius, radius, to - from, radial).rotateZ(-QUARTER_TURN).translate((from + to) / 2, 0, 0);

const strut = (from: Vector3, to: Vector3) =>
	new CylinderGeometry(0.012, 0.012, from.distanceTo(to), 6).applyMatrix4(
		new Matrix4().compose(new Vector3().lerpVectors(from, to, 0.5), new Quaternion().setFromUnitVectors(UP, to.clone().sub(from).normalize()), new Vector3(1, 1, 1)),
	);

const struts = () =>
	[0, 1, 2, 3].map(i => {
		const [cos, sin] = [Math.cos(i * QUARTER_TURN), Math.sin(i * QUARTER_TURN)];
		return strut(new Vector3(-0.48, 0.25 * cos, 0.25 * sin), new Vector3(-0.27, 0.12 * cos, 0.12 * sin));
	});

const pod = (y: number) => new BoxGeometry(0.06, 0.06, 0.06).translate(0.04, y, 0);

/**
 * An Orion-style nuclear pulse ship, 1 long in its own space with the nose toward +X, scaled to `SHIP_LENGTH` by the group. Each part is
 * built on its own: the pusher plate and engine (`pulse`), the boom with its generators (`rtg`), the crew `hull` and the `charts` mast.
 */
export class Starship {
	readonly group = new Group();
	readonly parts: Readonly<Record<PartId, Buildable>> = {
		charts: new Buildable([new CylinderGeometry(0.008, 0.008, 0.1, 8).translate(0.28, 0.14, 0), new CylinderGeometry(0.05, 0.012, 0.03, 12).translate(0.28, 0.205, 0)], 'y'),
		hull: new Buildable([rod(0.1, 0.16, 0.4), new SphereGeometry(0.1, RADIAL, 8, 0, Math.PI * 2, 0, QUARTER_TURN).rotateZ(-QUARTER_TURN).translate(0.4, 0, 0)], 'x'),
		/** The neck up to the hull is part of the engine, so the hull's own progress starts on the crew section and reads at a glance. */
		pulse: new Buildable([rod(0.26, -0.5, -0.48, 32), ...struts(), rod(0.13, -0.27, -0.03), rod(0.04, -0.03, 0.16)], 'x'),
		rtg: new Buildable([new CylinderGeometry(0.012, 0.012, 0.7, 8).translate(0.04, 0, 0), pod(0.35), pod(-0.35)], 'y'),
	};

	constructor() {
		for (const id of PART_IDS) this.group.add(this.parts[id].group);
		this.group.scale.setScalar(SHIP_LENGTH);
	}
}
