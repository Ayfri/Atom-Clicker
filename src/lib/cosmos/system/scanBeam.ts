import { attribute, color, cos, fract, fwidth, mix, oneMinus, positionLocal, positionView, round, sin, smoothstep, time, uniform, vec3 } from 'three/tsl';
import { AdditiveBlending, BufferGeometry, DoubleSide, Float32BufferAttribute, MathUtils, Mesh, MeshBasicNodeMaterial, type Node } from 'three/webgpu';

const SIGNAL = '#4a90e2';
/** How far the sheet reaches above and below the horizon. */
const ELEVATION = MathUtils.degToRad(17);
const RINGS = 6;
const RANGE_STEPS = 12;
const ARC_STEPS = 12;
const ELEVATION_LINES = 4;
/** The beam is this much thicker in the middle of its length than at its ends. */
const BULGE = 0.15;
/** Scene units from the camera inside which the beam fades out, so it never fills the screen next to the ship. */
const NEAR_CAMERA = [1.5, 8] as const;
/** Where the faces stand across the thickness and where the top and bottom stand in the elevation, in shares of both: past them the beam fades out. */
const FACES = [-0.6, 0.6] as const;
const CAPS = [-0.65, 0.65] as const;
/** Share of the range over which the beam fades in from its origin, and from where it fades out at its far end. */
const FADE_IN = 0.15;
const FADE_OUT = 0.75;

type Float = ReturnType<typeof uniform<'float'>>;

/** One pixel-wide line at each whole number of `x`, softened by its own derivative, and gone where the lines come closer than 3 px. */
const gridLine = (x: Node<'float'>) => {
	const px = fwidth(x).max(1e-4);
	return oneMinus(smoothstep(0.5, 1.5, x.sub(round(x)).abs().div(px))).mul(oneMinus(smoothstep(0.3, 0.6, px)));
};

/**
 * The faces and the top and bottom of a slab whose profile is the vertical sector, as `shape` = (range share, elevation share, side from -1
 * to 1 across the thickness, 1 on the top and bottom). Positions are on the sector's plane, the vertex shader gives them their thickness.
 */
function slab(radius: number) {
	const [positions, shapes, indices]: number[][] = [[], [], []];
	const patch = (rows: number, columns: number, at: (range: number, along: number) => readonly [number, number, number, number, number, number]) => {
		const first = positions.length / 3;
		for (let row = 0; row <= rows; row++)
			for (let column = 0; column <= columns; column++) {
				const [x, y, ...shape] = at(row / rows, column / columns);
				positions.push(x * radius, y * radius, 0);
				shapes.push(...shape);
			}
		for (let row = 0; row < rows; row++)
			for (let column = 0; column < columns; column++) {
				const corner = first + row * (columns + 1) + column;
				indices.push(corner, corner + 1, corner + columns + 1, corner + 1, corner + columns + 2, corner + columns + 1);
			}
	};
	for (const side of FACES)
		patch(RANGE_STEPS, ARC_STEPS, (range, along) => {
			const lift = 2 * along - 1;
			return [range * Math.cos(lift * ELEVATION), range * Math.sin(lift * ELEVATION), range, lift, side, 0];
		});
	for (const lift of CAPS)
		patch(RANGE_STEPS, 2, (range, along) => [range * Math.cos(lift * ELEVATION), range * Math.sin(lift * ELEVATION), range, lift, 2 * along - 1, 1]);
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
	geometry.setAttribute('shape', new Float32BufferAttribute(shapes, 4));
	geometry.setIndex(indices);
	return geometry;
}

/**
 * A scan beam: one slim vertical slab, a sector `ELEVATION` either side of the horizon and `radius` long, that turns around the vertical axis
 * through the mesh's position. Its range rings and elevation lines are antialiased by derivative, so they stay one pixel at any zoom, and a
 * scanline travels out along it. It is `thickness` thick (scene units, set each frame), `BULGE` thicker in the middle than at its ends, and
 * every boundary (the long sides, the ends, the top and bottom, the camera's near range) fades out smoothly, the grid and scanline included.
 * Its trailing face is dimmer. `angle` is the azimuth of the leading face, written every
 * frame; with `still` there is no scanline.
 * @see Scanner
 */
export function scanBeam(radius: number, still: boolean) {
	const angle: Float = uniform(0);
	const thickness: Float = uniform(0.1);
	const [c, s] = [cos(angle), sin(angle)];
	const shape = attribute('shape', 'vec4');
	const [range, lift, side, cap] = [shape.x, shape.y, shape.z, shape.w];
	const material = new MeshBasicNodeMaterial({ blending: AdditiveBlending, depthWrite: false, side: DoubleSide, transparent: true });
	const across = side.mul(thickness).mul(sin(range.mul(Math.PI)).mul(BULGE).add(1)).mul(0.5);
	material.positionNode = vec3(positionLocal.x.mul(c).add(across.mul(s)), positionLocal.y, across.mul(c).sub(positionLocal.x.mul(s)));
	material.colorNode = color(SIGNAL).mul(2);
	const rings = gridLine(range.mul(RINGS));
	const crosses = gridLine(lift.mul(ELEVATION_LINES / 2)).mul(oneMinus(cap));
	const scanline = oneMinus(smoothstep(0, 0.07, range.sub(fract(time.mul(0.22))).abs())).mul(still ? 0 : 0.15);
	const ends = smoothstep(0, FADE_IN, range).mul(oneMinus(smoothstep(FADE_OUT, 1, range)));
	const sides = oneMinus(smoothstep(0.55, 1, side.abs()));
	const tops = oneMinus(smoothstep(0.6, 1, lift.abs()));
	const camera = smoothstep(NEAR_CAMERA[0], NEAR_CAMERA[1], positionView.z.negate());
	const trailing = mix(1, 0.45, side.mul(0.5).add(0.5));
	material.opacityNode = rings.max(crosses).mul(0.2).add(0.03).add(scanline).mul(ends).mul(sides).mul(tops).mul(camera).mul(trailing);
	const mesh = new Mesh(slab(radius), material);
	mesh.frustumCulled = false;
	mesh.visible = false;
	return { angle, mesh, thickness };
}
