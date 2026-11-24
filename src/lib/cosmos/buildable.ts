import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
	abs,
	atan,
	attribute,
	cameraPosition,
	cameraProjectionMatrix,
	color,
	dot,
	fwidth,
	length,
	max,
	mix,
	modelScale,
	normalLocal,
	normalWorld,
	oneMinus,
	PI,
	positionLocal,
	positionView,
	positionWorld,
	reflect,
	saturate,
	sin,
	smoothstep,
	step,
	texture3DLevel,
	uniform,
	vec2,
	vec3,
	vec4,
} from 'three/tsl';
import {
	type BufferGeometry,
	Color,
	EdgesGeometry,
	Float32BufferAttribute,
	Group,
	LineBasicNodeMaterial,
	LineSegments,
	MathUtils,
	Mesh,
	MeshBasicNodeMaterial,
	type Node,
	Vector2,
	Vector3,
} from 'three/webgpu';
import { centerOf, diffuse, fresnel, realism, sunFacing, sunlight, toon, toSun } from './shading.js';
import { C_SPAN, C_ZERO, type ShipVolume, volumeTexture } from './volumeFormat.js';

const CYAN = '#8ff5ff';
/**
 * Opacity of the wireframe of a part not built yet, with the ship small on screen and with it filling the screen: seen from far the same lines
 * crowd into a few pixels and add up to a glare, up close each one stands alone.
 */
const [WIRE_FAR, WIRE_NEAR] = [0.16, 0.55];
/**
 * Size of the model's unit length on screen, in half screen heights: about 0.5 for the whole ship in view, over 1 once it fills the screen.
 * The projection of the view's up vector is the matrix's vertical scale, whatever the field of view.
 */
const apparent = modelScale.x.mul(cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y).div(positionView.z.negate());
/** Angle in degrees above which two faces make a drawn edge. Low enough to draw every facet of a round part: at 30 a cylinder is two loose rings, not a cage. Flat caps stay empty. */
const EDGE_ANGLE = 1;
/** Share of the part's length behind the build front that glows. */
const GLOW_SPAN = 0.08;
/** Keeps the front just outside the part at 0 and 1, where float rounding on a vertex exactly at the bound would cut it. */
const MARGIN = 1e-3;
/** Where an unused seam sits: far outside the ship. */
const FAR = 9;
/** How much a seam darkens the paint. */
const SEAM = 0.3;
/** Light the ship gets from the Earth's side and from everywhere else, tinted by the Earth's blue. */
const EARTHSHINE = color('#7f9fd6');
const AMBIENT = 0.14;

const sunlit = mix(toon(sunFacing, 0).add(0.02), diffuse().mul(sunlight), realism);
const toEarth = centerOf('earth').sub(positionWorld).normalize();
const toCamera = cameraPosition.sub(positionWorld).normalize();
const halfway = toSun.add(toCamera).normalize();
const onSunSide = smoothstep(0, 0.25, sunFacing);
/** Sunlight of the realistic lighting follows the exposure, the cartoon one stays as picked. */
const exposure = mix(1, sunlight, realism);
/** Lightens the edges facing away from the camera, which separates a part from the one behind it. */
const rim = fresnel.pow(3).mul(0.1);
/** Bounds of the occlusion volume in ship space and its voxel edge: the placeholder covers the unit cube and reads "unoccluded" everywhere. */
const volumeMin = uniform(new Vector3());
const volumePush = uniform(0);
const volumeSize = uniform(new Vector3(1, 1, 1));
/**
 * The ship's occlusion, baked offline into a grid around it (see `bake:ship`) and read once per fragment with a trilinear fetch: `c0` in alpha and
 * the vector `c` in rgb give the occlusion facing `n` as `c0 + dot(c, n)`. The point is read one voxel off the surface along its normal, so
 * a fragment never reads the solid behind it. One node for every part: they keep sharing a shader, and the volume swaps in when its file arrives.
 */
const volume = texture3DLevel(volumeTexture(new Uint8Array([C_ZERO, C_ZERO, C_ZERO, 255]), [1, 1, 1]), positionLocal.add(normalLocal.mul(volumePush)).sub(volumeMin).div(volumeSize), 0);
const volumeDirection = volume.rgb.mul(255 / C_SPAN).sub(C_ZERO / C_SPAN);
/** How much of the light from everywhere a point of the paint receives, 1 in the open. */
const occlusion = oneMinus(saturate(oneMinus(volume.a.add(dot(volumeDirection, normalLocal))).mul(3)).mul(0.9));

/** Puts a fetched volume in place of the placeholder, every part reads it from the next frame on. */
export const useOcclusionVolume = ({ dims, min, voxel, voxels }: ShipVolume) => {
	volume.value = volumeTexture(voxels, dims);
	volumeMin.value.set(...min);
	volumePush.value = voxel;
	volumeSize.value.set(dims[0] * voxel, dims[1] * voxel, dims[2] * voxel);
};

/**
 * Light that bounces off paint in a crease keeps a part from going grey (Jimenez et al. 2016, as in Filament's `gtaoMultiBounce`): a pale
 * paint gets back most of the occluded light, a dark one almost none, and the light takes the paint's own colour.
 */
const multiBounce = (visibility: Node<'float'>, albedo: Node<'vec3'>) => {
	const [a, b, c] = [albedo.mul(2.0404).sub(0.3324), albedo.mul(-4.7951).add(0.6417), albedo.mul(2.7552).add(0.6903)];
	return max(vec3(visibility), visibility.mul(a).add(b).mul(visibility).add(c).mul(visibility));
};
const SPACE = color('#04060a');
const EARTH_REFLECTION = color('#6f98dc');

const p = positionLocal;
/** Large, slow variation of the paint that no seam draws: a slight tone drift across a big surface. */
const drift = sin(p.x.mul(9).add(1.3)).mul(sin(p.y.mul(11).add(2.1))).mul(sin(p.z.mul(10).add(0.7)));
/** Pixel footprint of the model's axes: a seam is one pixel wide whatever the distance, and fades out once the ship is under ~70 px. */
const footprint = fwidth(p);
const nearEnough = oneMinus(smoothstep(0.006, 0.014, max(max(footprint.x, footprint.y), footprint.z)));
/** A line one pixel wide where `distance` is 0, antialiased by how fast `distance` changes under the pixel. */
function thin(distance: Node<'float'>, rate: Node<'float'>): Node<'float'>;
function thin(distance: Node<'vec2'>, rate: Node<'float'>): Node<'vec2'>;
function thin(distance: Node<'vec3'>, rate: Node<'float'>): Node<'vec3'>;
/** TSL types `smoothstep` for floats only, it takes vectors too and returns the same type. */
function thin(distance: Node<'float'> | Node<'vec2'> | Node<'vec3'>, rate: Node<'float'>) {
	return oneMinus(smoothstep(0, max(rate.mul(1.2), 1e-4), distance as Node<'float'>)) as Node<'float'> | Node<'vec2'> | Node<'vec3'>;
}
const radius = length(p.yz);
const direction = p.yz.div(max(radius, 1e-5));
/** A seam along the half-plane through the ship's axis at a direction `side` of the yz plane, nothing for a zero vector. */
const along = (side: Node<'vec2'>) => {
	const distance = abs(direction.x.mul(side.y).sub(direction.y.mul(side.x))).mul(radius);
	return thin(distance, fwidth(distance)).mul(step(0.001, dot(direction, side)));
};
const ringWeight = saturate(oneMinus(abs(normalLocal.x)));
const capWeight = saturate(abs(normalLocal.x));
const HAZARD = [color('#1c1c1c'), color('#d8a516')] as const;
const stripes = step(0.5, p.y.add(p.z).mul(12).fract());
/** A low-frequency ripple for the normal of a foil, fixed to the model so it only glints as the camera moves. */
const crinkle = vec3(sin(p.x.mul(23).add(1.7)).mul(sin(p.y.mul(19).add(0.3))), sin(p.y.mul(21).add(2.2)).mul(sin(p.z.mul(25).add(1.1))), sin(p.z.mul(17).add(0.9)).mul(sin(p.x.mul(27).add(2.9))));
/** Angle around the ship's axis. It jumps by a full turn on the half-plane y < 0, z = 0: what reads it keeps a whole number of periods per turn, or stays clear of that line. */
const angle = atan(p.z, p.y);
/** A fixed number from 0 to 1 per whole `cell`, the same every frame. */
const random = (cell: Node<'float'> | Node<'vec2'>) => sin(dot(vec2(cell as Node<'vec2'>), vec2(12.9898, 78.233))).mul(43758.5453).fract();
/** Ragged outline of the soot, a whole number of waves per turn. */
const streaks = sin(angle.mul(23)).mul(sin(angle.mul(7).add(1.3))).mul(0.15);
const TEMPER = color('#8a5a34');
const GLASS = color('#161d2b');
const LAMP = color('#ffd9a3');

export interface Look {
	/** Second color: the pieces marked with `accented`. */
	accent: string;
	/** Range along the ship's x axis of a yellow and black hazard band. */
	band?: readonly [from: number, to: number];
	base: string;
	/** Cells with thin bright lines between them on the base color, laid out along x and outward from the axis: where the first cell starts and the size of one. */
	cells?: { origin: readonly [x: number, radius: number]; size: readonly [x: number, radius: number] };
	/** Strength of the foil's ripple, 0 for flat panels. */
	crinkle?: number;
	/** 0 for matt paint to 1 for polished metal: strength and tightness of the sun's glint and of the reflection of the Earth. */
	gloss?: number;
	/**
	 * For a part standing on a surface at local x = 0 with its up along +x (build axis `'x'`): faces darken toward that surface over this height,
	 * which stands in for the occlusion of a model without a volume, and the build sweep starts there, its footing below is underground.
	 */
	ground?: number;
	/** `false` for a model other than the ship: the ship's occlusion volume covers its own space, so anything else reads it at random places. */
	occlusion?: false;
	/** Radius of the soot burnt onto the faces that look backward, darkest at the axis. */
	scorch?: number;
	/** The few lines drawn on the paint: rings around the part at x positions (3 at most), circles at radii on its flat faces (2) and seams along it at angles of the yz plane (2). */
	seams?: { angles?: readonly number[]; circles?: readonly number[]; rings?: readonly number[] };
	/**
	 * Lets the part's `slide` uniform move its vertices along x: the vertices at `to` or past it (lower x, `to` < `from`) move by all of `slide`,
	 * the ones between `to` and `from` by a share growing linearly, and the ones at `from` or before it stay. It stretches what joins a part that
	 * moves to a part that doesn't (the shock absorbers behind the pusher plate) instead of passing through it.
	 */
	slide?: { from: number; to: number };
	/** A row of `count` windows (an even number) around the accent pieces between two x positions, most of them lit. */
	windows?: { count: number; x: readonly [from: number, to: number] };
}

/** Smallest and largest distance from the x axis over the vertices of a geometry. */
const reachOf = ({ attributes: { position } }: BufferGeometry) => {
	let [near, far] = [Infinity, 0];
	for (let i = 0; i < position.count; i++) {
		const distance = Math.hypot(position.getY(i), position.getZ(i));
		near = Math.min(near, distance);
		far = Math.max(far, distance);
	}
	return [near, far] as const;
};

const padded = (values: readonly number[] = [], size: number) => Array.from({ length: size }, (_, i) => values[i] ?? FAR);

/** Marks every vertex of a piece to be drawn in its part's accent color. */
export const accented = (geometry: BufferGeometry) => geometry.setAttribute('accent', new Float32BufferAttribute(new Float32Array(geometry.attributes.position.count).fill(1), 1));

/**
 * One part of a model with three states: a cyan wireframe (not built), solid metal (built), or metal up to a front moving along the
 * `axis` (`'r'` is the distance from the x axis, a sweep from the hub out) with the wireframe beyond it. The geometries are merged once, the build is a shader mask driven by `progress`. The metal is
 * painted in the shader (clean paint, a few seams, light from the Sun and the Earth, no texture): everything that differs between
 * parts is a uniform, so the parts built along the same axis share one shader. The occlusion of the whole ship comes from one volume
 * (`useOcclusionVolume`), which darkens the light of the sky and, less, the Sun's, in the creases.
 * @example const hull = new Buildable([cylinder, nose], 'x', { accent: '#46526a', base: '#e6e9ed', gloss: 0.2 }); hull.set(0.5);
 */
export class Buildable {
	readonly edges: LineSegments<EdgesGeometry, LineBasicNodeMaterial>;
	readonly group = new Group();
	readonly mesh: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
	readonly progress = uniform(0).setName('shipProgress');
	/** Distance in x the part's vertices are moved by, see `Look.slide`. */
	readonly slide = uniform(0);

	constructor(
		geometries: BufferGeometry[],
		axis: 'r' | 'x' | 'y',
		{ accent, band = [1, -1], base, cells, crinkle: ripple = 0, gloss = 0.1, ground, occlusion: sampled, scorch = 0, seams = {}, slide: sliding, windows }: Look,
	) {
		for (const geometry of geometries) if (!geometry.hasAttribute('accent')) geometry.setAttribute('accent', new Float32BufferAttribute(new Float32Array(geometry.attributes.position.count), 1));
		const merged = mergeGeometries(geometries);
		merged.computeBoundingBox();
		const { max: top, min: bottom } = merged.boundingBox!;
		/** The `'r'` front is a cylinder around x, so it holds still while the part spins around x. */
		const progressAlong = axis === 'r' ? radius : positionLocal[axis];
		const [low, high] = axis === 'r' ? reachOf(merged) : [bottom[axis], top[axis]];
		/** Uniforms, not constants: parts built along the same axis then share one shader and one pipeline instead of compiling their own. */
		const [from, to] = [uniform((ground === undefined ? low : 0) - MARGIN), uniform(high + MARGIN)];
		const front = mix(from, to, this.progress);
		/** Zero at 0 and 1, where nothing is being built. */
		const building = smoothstep(0, 0.02, this.progress).mul(oneMinus(smoothstep(0.98, 1, this.progress)));
		const glow = oneMinus(smoothstep(0, to.sub(from).mul(GLOW_SPAN), front.sub(progressAlong))).mul(building);

		const [bandFrom, bandTo] = [uniform(band[0]), uniform(band[1])];
		const inBand = step(bandFrom, p.x).mul(step(p.x, bandTo));
		const marked = attribute('accent', 'float');
		const trim = uniform(new Color(accent));
		const paint = mix(uniform(new Color(base)), trim, marked);
		/** Darker toward the part's two ends, where it meets its neighbours. */
		const joint = oneMinus(sin(saturate(progressAlong.sub(from).div(to.sub(from))).mul(PI)));
		const [first, second] = (seams.angles ?? []).map(angle => uniform(new Vector2(Math.cos(angle), Math.sin(angle))));
		const none = uniform(new Vector2());
		const rings = thin(abs(p.x.sub(uniform(new Vector3(...padded(seams.rings, 3))))), footprint.x);
		const circles = thin(abs(radius.sub(uniform(new Vector2(...padded(seams.circles, 2))))), fwidth(radius));
		const lines = max(
			max(max(rings.x, rings.y), rings.z).mul(ringWeight),
			max(max(circles.x, circles.y).mul(capWeight), max(along(first ?? none), along(second ?? none))),
		).mul(nearEnough);
		const painted = paint.mul(drift.mul(0.06).sub(joint.pow(3).mul(0.12)).add(1)).mul(oneMinus(lines.mul(SEAM)));

		const cellAt = vec2(p.x, radius).sub(uniform(new Vector2(...(cells?.origin ?? [0, 0])))).div(uniform(new Vector2(...(cells?.size ?? [1, 1]))));
		const cellRate = fwidth(cellAt);
		/** Cells under two pixels melt into one tone, their lines would flicker. */
		const resolved = oneMinus(smoothstep(0.2, 0.5, max(cellRate.x, cellRate.y))).mul(uniform(cells ? 1 : 0)).mul(oneMinus(marked));
		const toGrid = abs(cellAt.sub(0.5).fract().sub(0.5));
		const grid = max(thin(toGrid.x, cellRate.x), thin(toGrid.y, cellRate.y)).mul(resolved);
		/** No two cells of a panel have quite the same tone. */
		const celled = mix(painted.mul(random(cellAt.floor()).sub(0.5).mul(0.35).mul(resolved).add(1)), trim.mul(0.7), grid.mul(0.6));

		const reach = uniform(scorch);
		const soot = oneMinus(smoothstep(reach.mul(0.2), max(reach, 1e-4), radius.add(streaks.mul(reach)))).mul(saturate(normalLocal.x.negate()));
		/** Soot at the axis, and a ring of heat-tinted metal where it thins out. */
		const scorched = mix(celled.mul(oneMinus(soot.mul(0.7))), TEMPER, soot.mul(oneMinus(soot)).mul(0.6));
		const surface = mix(scorched, mix(HAZARD[0], HAZARD[1], stripes), inBand);

		const around = angle.div(Math.PI * 2).mul(uniform(windows?.count ?? 0));
		const [paneFrom, paneTo] = [uniform(windows?.x[0] ?? 0), uniform(windows?.x[1] ?? 0)];
		const blur = max(footprint.x, 1e-5);
		/** The rate is capped: on the line where `angle` jumps it is huge, and that line has to stay the gap between two windows it is. */
		const pane = oneMinus(smoothstep(0.25, fwidth(around).clamp(1e-4, 0.2).add(0.25), abs(around.fract().sub(0.5))))
			.mul(smoothstep(paneFrom.sub(blur), paneFrom, p.x))
			.mul(oneMinus(smoothstep(paneTo, paneTo.add(blur), p.x)))
			.mul(ringWeight)
			.mul(marked);
		const glass = mix(GLASS, LAMP.mul(1.2), step(0.25, random(around.floor())));

		const shine = uniform(gloss);
		const normal = normalWorld.add(crinkle.mul(uniform(ripple).mul(0.35))).normalize();
		const mirror = saturate(dot(normal, halfway));
		/**
		 * The Sun on the metal, in three nested parts: a wide sheen that shows from most angles (a round part only meets the exact mirror angle
		 * when the camera stands just right, so a tight glint alone is almost never on screen), the glint, and in its middle the Sun itself, a
		 * small spot bright enough to bloom. Hard steps for the cartoon lighting, plain falloffs for the realistic one.
		 */
		const drawn = smoothstep(0.62, 0.74, mirror).mul(0.22).add(smoothstep(0.9, 0.93, mirror).mul(0.4)).add(smoothstep(0.985, 0.993, mirror).mul(1.2));
		const physical = mirror
			.pow(shine.mul(12).add(3))
			.mul(0.3)
			.add(mirror.pow(shine.mul(70).add(6)))
			.add(mirror.pow(shine.mul(700).add(60)).mul(2.5));
		const sunGlint = mix(drawn, physical, realism).mul(shine).mul(onSunSide).mul(exposure);
		/** Polished metal also mirrors the Earth below it and the black sky elsewhere, more toward the edges. */
		const mirrored = mix(SPACE, EARTH_REFLECTION, smoothstep(-0.15, 0.7, dot(reflect(toCamera.negate(), normal), toEarth)));
		const reflectivity = shine.mul(oneMinus(dot(normal, toCamera).saturate()).pow(3).mul(0.5).add(0.15));
		const sheen = mix(vec3(1), surface.mul(1.3), shine);
		const earthLight = saturate(dot(normal, toEarth).mul(0.5).add(0.5)).pow(2);
		/** Half the paint colour as the albedo of the bounce: at full value white paint gets back nearly all the light a crease loses (0.6 reads 0.87), and the occlusion stops showing on the pale parts. */
		const rise = uniform(ground ?? 0);
		/** Faces darken toward the surface a grounded part stands on, 1 for a part without `ground`. */
		const contact = mix(1, mix(0.5, 1, smoothstep(0, max(rise, 1e-4), p.x)), step(1e-6, rise));
		const open = mix(1, occlusion, uniform(sampled === false ? 0 : 1)).mul(contact);
		const shade = multiBounce(open, saturate(surface).mul(0.5));
		/** The light of the Sun is blocked less than the light of the sky, so the creases of the sunlit side keep most of their brightness. */
		const directShade = mix(vec3(1), shade, 0.6);
		const lit = surface.mul(sunlit.mul(directShade).add(EARTHSHINE.mul(earthLight).mul(0.22).add(AMBIENT).mul(shade)));

		const metal = new MeshBasicNodeMaterial();
		metal.colorNode = mix(mix(lit.add(sheen.mul(sunGlint).mul(directShade)).add(sheen.mul(mirrored).mul(reflectivity).mul(open)).add(rim), glass, pane), color(CYAN).mul(1.5), glow);
		/** Uniforms again: a part without a slide keeps the shared shader, with a share of 0 everywhere over the range 0 to -1. */
		const [slideFrom, slideTo] = [uniform(sliding?.from ?? 0), uniform(sliding?.to ?? -1)];
		metal.positionNode = positionLocal.add(vec3(this.slide.mul(saturate(slideFrom.sub(positionLocal.x).div(slideFrom.sub(slideTo)))), 0, 0));
		metal.maskNode = progressAlong.lessThanEqual(front);
		const wire = new LineBasicNodeMaterial({ color: CYAN, depthWrite: false, transparent: true });
		wire.opacityNode = mix(WIRE_FAR, WIRE_NEAR, smoothstep(0.3, 1.2, apparent));
		wire.maskNode = progressAlong.greaterThan(front);

		this.mesh = new Mesh(merged, metal);
		this.edges = new LineSegments(new EdgesGeometry(merged, EDGE_ANGLE), wire);
		this.group.add(this.mesh, this.edges);
		this.set(0);
	}

	set(fraction: number) {
		const built = MathUtils.clamp(fraction, 0, 1);
		this.progress.value = built;
		this.mesh.visible = built > 0;
		this.edges.visible = built < 1;
	}
}
