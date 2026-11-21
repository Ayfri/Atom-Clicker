import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
	abs,
	attribute,
	cameraPosition,
	color,
	dot,
	fwidth,
	length,
	max,
	mix,
	normalLocal,
	normalWorld,
	oneMinus,
	PI,
	positionLocal,
	positionWorld,
	reflect,
	saturate,
	sin,
	smoothstep,
	step,
	uniform,
	vec3,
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

const CYAN = '#8ff5ff';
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
/** Baked per vertex by `occlude`: how much of the sky a point of the paint sees, 1 in the open. */
const shade = attribute('occlusion', 'float');
/** The light of the Sun is blocked less than the light of the sky, so the creases of the sunlit side keep most of their brightness. */
const directShade = mix(1, shade, 0.6);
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

export interface Look {
	/** Second color: the pieces marked with `accented`. */
	accent: string;
	/** Range along the ship's x axis of a yellow and black hazard band. */
	band?: readonly [from: number, to: number];
	base: string;
	/** Strength of the foil's ripple, 0 for flat panels. */
	crinkle?: number;
	/** 0 for matt paint to 1 for polished metal: strength and tightness of the sun's glint and of the reflection of the Earth. */
	gloss?: number;
	/** The few lines drawn on the paint: rings around the part at x positions (3 at most), circles at radii on its flat faces (2) and seams along it at angles of the yz plane (2). */
	seams?: { angles?: readonly number[]; circles?: readonly number[]; rings?: readonly number[] };
}

const padded = (values: readonly number[] = [], size: number) => Array.from({ length: size }, (_, i) => values[i] ?? FAR);

/** Marks every vertex of a piece to be drawn in its part's accent color. */
export const accented = (geometry: BufferGeometry) => geometry.setAttribute('accent', new Float32BufferAttribute(new Float32Array(geometry.attributes.position.count).fill(1), 1));

/**
 * One part of a model with three states: a cyan wireframe (not built), solid metal (built), or metal up to a front moving along the
 * `axis` with the wireframe beyond it. The geometries are merged once, the build is a shader mask driven by `progress`. The metal is
 * painted in the shader (clean paint, a few seams, light from the Sun and the Earth, no texture): everything that differs between
 * parts is a uniform, so the parts built along the same axis share one shader. The geometry needs an `occlusion` attribute (see `occlude`),
 * which darkens the light of the sky and, less, the Sun's, in the creases.
 * @example const hull = new Buildable([cylinder, nose], 'x', { accent: '#46526a', base: '#e6e9ed', gloss: 0.2 }); hull.set(0.5);
 */
export class Buildable {
	readonly edges: LineSegments<EdgesGeometry, LineBasicNodeMaterial>;
	readonly group = new Group();
	readonly mesh: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
	readonly progress = uniform(0).setName('shipProgress');

	constructor(geometries: BufferGeometry[], axis: 'x' | 'y', { accent, band = [1, -1], base, crinkle: ripple = 0, gloss = 0.1, seams = {} }: Look) {
		for (const geometry of geometries) if (!geometry.hasAttribute('accent')) geometry.setAttribute('accent', new Float32BufferAttribute(new Float32Array(geometry.attributes.position.count), 1));
		const merged = mergeGeometries(geometries);
		merged.computeBoundingBox();
		const { max: top, min: bottom } = merged.boundingBox!;
		const progressAlong = positionLocal[axis];
		/** Uniforms, not constants: parts built along the same axis then share one shader and one pipeline instead of compiling their own. */
		const [from, to] = [uniform(bottom[axis] - MARGIN), uniform(top[axis] + MARGIN)];
		const front = mix(from, to, this.progress);
		/** Zero at 0 and 1, where nothing is being built. */
		const building = smoothstep(0, 0.02, this.progress).mul(oneMinus(smoothstep(0.98, 1, this.progress)));
		const glow = oneMinus(smoothstep(0, to.sub(from).mul(GLOW_SPAN), front.sub(progressAlong))).mul(building);

		const [bandFrom, bandTo] = [uniform(band[0]), uniform(band[1])];
		const inBand = step(bandFrom, p.x).mul(step(p.x, bandTo));
		const paint = mix(uniform(new Color(base)), uniform(new Color(accent)), attribute('accent', 'float'));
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
		const surface = mix(paint.mul(drift.mul(0.06).sub(joint.pow(3).mul(0.12)).add(1)).mul(oneMinus(lines.mul(SEAM))), mix(HAZARD[0], HAZARD[1], stripes), inBand);

		const shine = uniform(gloss);
		const normal = normalWorld.add(crinkle.mul(uniform(ripple).mul(0.35))).normalize();
		const glint = saturate(dot(normal, halfway)).pow(shine.mul(70).add(6));
		/** The cartoon lighting gets a hard glint, the realistic one the plain falloff. */
		const sunGlint = mix(smoothstep(0.35, 0.55, glint).mul(0.5), glint, realism).mul(shine).mul(onSunSide).mul(exposure);
		/** Polished metal also mirrors the Earth below it and the black sky elsewhere, more toward the edges. */
		const mirrored = mix(SPACE, EARTH_REFLECTION, smoothstep(-0.15, 0.7, dot(reflect(toCamera.negate(), normal), toEarth)));
		const reflectivity = shine.mul(oneMinus(dot(normal, toCamera).saturate()).pow(3).mul(0.5).add(0.15));
		const sheen = mix(vec3(1), surface.mul(1.3), shine);
		const earthLight = saturate(dot(normal, toEarth).mul(0.5).add(0.5)).pow(2);
		const lit = surface.mul(sunlit.mul(directShade).add(EARTHSHINE.mul(earthLight).mul(0.22).add(AMBIENT).mul(shade)));

		const metal = new MeshBasicNodeMaterial();
		metal.colorNode = mix(lit.add(sheen.mul(sunGlint).mul(directShade)).add(sheen.mul(mirrored).mul(reflectivity).mul(shade)).add(rim), color(CYAN).mul(1.5), glow);
		metal.maskNode = progressAlong.lessThanEqual(front);
		const wire = new LineBasicNodeMaterial({ color: CYAN, depthWrite: false, opacity: 0.55, transparent: true });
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
