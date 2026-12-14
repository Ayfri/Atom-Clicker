import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { UP } from './space.js';

export const QUARTER_TURN = Math.PI / 2;
/** Sides of a round part, each a line of its wireframe. */
export const RADIAL = 24;

/** Cylinder along +X, `open` for a tube. Three's cylinders stand along Y, so the geometry is turned, not the mesh. */
export const rod = (radius: number, from: number, to: number, radial = RADIAL, open = false) =>
	new CylinderGeometry(radius, radius, to - from, radial, 1, open).rotateZ(-QUARTER_TURN).translate((from + to) / 2, 0, 0);

/** Cone along +X, `rear` wide at the back and `front` at the nose end. */
export const cone = (rear: number, front: number, from: number, to: number, radial = RADIAL) =>
	new CylinderGeometry(front, rear, to - from, radial).rotateZ(-QUARTER_TURN).translate((from + to) / 2, 0, 0);

type Profile = readonly (readonly [x: number, radius: number])[];

/** Solid of revolution around X from `[x, radius]` points going out from the axis and back (counterclockwise, x right, radius up). Each segment has its own slope normal, so a short one at a rim is a chamfer catching the light. */
export const revolve = (profile: Profile, radial = RADIAL) => {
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

/** `length` along X, `radial` outward, `across` sideways, centered `radius` from the axis at `angle`. */
export const panel = (length: number, radial: number, across: number, x: number, radius: number, angle: number) =>
	new BoxGeometry(length, radial, across).rotateX(angle).translate(x, radius * Math.cos(angle), radius * Math.sin(angle));

export const strut = (from: Vector3, to: Vector3, radius = 0.012, radial = 6) =>
	new CylinderGeometry(radius, radius, from.distanceTo(to), radial).applyMatrix4(
		new Matrix4().compose(new Vector3().lerpVectors(from, to, 0.5), new Quaternion().setFromUnitVectors(UP, to.clone().sub(from).normalize()), new Vector3(1, 1, 1)),
	);
