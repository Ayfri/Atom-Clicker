import { attribute, color, cos, fract, fwidth, modelViewMatrix, oneMinus, round, sin, smoothstep, time, uniform, vec3, vec4 } from 'three/tsl';
import { AdditiveBlending, BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicNodeMaterial, type Node, type Vector3 } from 'three/webgpu';

const SIGNAL = '#4a90e2';
const RINGS = 6;
const LENGTH_LINES = 8;
/** Rows along the range, packed toward the origin (`share²`) so the near end follows the camera's distance closely. */
const RANGE_STEPS = 32;
const AROUND_STEPS = 24;
/** Half the cone's height as a share of the range, and the px it keeps on the screen: at least the first to read from afar, at most the second so it never fills the view. */
const SPREAD = 0.125;
const TALL_PX = [1.5, 100] as const;
/** Half its width on the screen: a flat cone, a fan standing on the plane it sweeps. */
const THIN_PX = 1.5;

type Float = ReturnType<typeof uniform<'float'>>;

/** Where a beam starts, in scene units from its origin, at full opacity, and its half width there. */
export interface BeamStart {
	from: number;
	mouth: number;
}

/**
 * Half height per unit of range of the beam `radius` long leaving `origin` at `angle`, for a view `pixel` units per px at distance 1. One value for the
 * whole beam keeps its edges straight from any place: a limit applied point by point bends them into a corner where it starts to bite.
 */
export function beamSpread(origin: Vector3, angle: number, radius: number, camera: Vector3, pixel: number) {
	const [x, y, z] = [camera.x - origin.x, camera.y - origin.y, camera.z - origin.z];
	const squared = x * x + y * y + z * z;
	const along = x * Math.cos(angle) - z * Math.sin(angle);
	/** The beam looks tallest where the distance to the camera over the range is smallest, at `nearest` = 1 / range. */
	const nearest = Math.max(1 / radius, along / squared);
	return Math.min(SPREAD, TALL_PX[1] * pixel * Math.sqrt(Math.max(0, squared * nearest * nearest - 2 * along * nearest + 1)));
}

/** One pixel-wide line at each whole number of `x`, softened by its own derivative, and gone where the lines come closer than 3 px. */
const gridLine = (x: Node<'float'>) => {
	const px = fwidth(x).max(1e-4);
	return oneMinus(smoothstep(0.5, 1.5, x.sub(round(x)).abs().div(px))).mul(oneMinus(smoothstep(0.3, 0.6, px)));
};

/** A tube along the range as `shape` = (range share, turn share around it): the vertex shader opens it into the cone. */
function tube(radius: number) {
	const [positions, shapes, indices]: number[][] = [[], [], []];
	for (let row = 0; row <= RANGE_STEPS; row++)
		for (let column = 0; column <= AROUND_STEPS; column++) {
			const range = (row / RANGE_STEPS) ** 2;
			positions.push(range * radius, 0, 0);
			shapes.push(range, column / AROUND_STEPS);
		}
	for (let row = 0; row < RANGE_STEPS; row++)
		for (let column = 0; column < AROUND_STEPS; column++) {
			const corner = row * (AROUND_STEPS + 1) + column;
			indices.push(corner, corner + 1, corner + AROUND_STEPS + 1, corner + 1, corner + AROUND_STEPS + 2, corner + AROUND_STEPS + 1);
		}
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
	geometry.setAttribute('shape', new Float32BufferAttribute(shapes, 2));
	geometry.setIndex(indices);
	return geometry;
}

/**
 * A scan beam `radius` long turning around the vertical axis: a flat cone as tall as `spread` opens it and `THIN_PX` wide on screen, with
 * rings and lines antialiased by derivative and a scanline (none with `still`). `angle`, `pixel` and `spread` (see `beamSpread`) are written every frame,
 * `start` (a share of the range) when the beam changes origin.
 * @see Scanner
 */
export function scanBeam(radius: number, still: boolean, { from, mouth }: BeamStart, pixel: Float) {
	const angle: Float = uniform(0);
	const spread: Float = uniform(SPREAD);
	const shape = attribute('shape', 'vec2');
	const [range, turn] = [shape.x, shape.y.mul(Math.PI * 2)];
	const material = new MeshBasicNodeMaterial({ blending: AdditiveBlending, depthWrite: false, side: DoubleSide, transparent: true });
	const along = vec3(cos(angle), 0, sin(angle).negate());
	const center = along.mul(range.mul(radius));
	const px = modelViewMatrix.mul(vec4(center, 1)).z.negate().max(1e-3).mul(pixel);
	const tall = range.mul(radius).mul(spread).max(mouth).max(px.mul(TALL_PX[0]));
	const wide = px.mul(THIN_PX).max(mouth).min(tall);
	material.positionNode = center.add(vec3(along.z.negate(), 0, along.x).mul(cos(turn).mul(wide))).add(vec3(0, sin(turn).mul(tall), 0));
	material.colorNode = color(SIGNAL);
	const start: Float = uniform(from / radius);
	const rings = gridLine(range.mul(RINGS));
	const lines = gridLine(shape.y.mul(LENGTH_LINES));
	const scanline = oneMinus(smoothstep(0, 0.05, range.sub(fract(time.mul(0.22))).abs())).mul(still ? 0 : 0.35);
	/** A sharp start, softened over a pixel, then a curved fade to nothing at the far end: half way out it is down to 18%, a straight fade read as solid until the last fifth. */
	const ends = smoothstep(start, start.add(1e-3), range).mul(oneMinus(range.sub(start).div(oneMinus(start)).clamp(0, 1)).pow(2.5));
	material.opacityNode = rings.max(lines).mul(0.13).add(0.18).add(scanline.mul(0.35)).mul(ends);
	const mesh = new Mesh(tube(radius), material);
	mesh.frustumCulled = false;
	mesh.visible = false;
	return { angle, from: start, mesh, spread };
}
