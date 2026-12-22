import {
	cameraPosition,
	color,
	dot,
	float,
	fwidth,
	length,
	max,
	min,
	mix,
	normalView,
	normalWorld,
	normalWorldGeometry,
	oneMinus,
	positionLocal,
	positionViewDirection,
	positionWorld,
	pow,
	remapClamp,
	saturate,
	select,
	smoothstep,
	uniform,
	vec3,
} from 'three/tsl';
import { BackSide, type Material, Mesh, MeshBasicNodeMaterial, type Node, SphereGeometry, Vector3 } from 'three/webgpu';
import { SCENE_PACE } from '#helpers/kepler.js';
import { EARTH_ORBIT, RADII, type RoundBody } from './space.js';

/** Sun at the origin, so the light direction is the way back to it. */
export const toSun = positionWorld.negate().normalize();
export const sunFacing = dot(normalWorld, toSun);
export const fresnel = oneMinus(saturate(dot(normalView, positionViewDirection)));
export const surfacePoint = positionLocal.normalize();

/** 0 for the cartoon lighting, 1 for the realistic one, eased in between. */
export const realism = uniform(0);
/** Clock factor in realistic lighting: a day takes 18 minutes, a year over 5 hours. */
const REALISTIC_PACE = 0.05;
/** Scene seconds per real second, slower as the light turns realistic. */
export const scenePace = () => SCENE_PACE * REALISTIC_PACE ** realism.value;
/** Squared distance from the Sun the view is exposed for, since sunlight falls off with its square. */
export const exposure = uniform(EARTH_ORBIT ** 2);
/** Sunlight against the exposure, softened by a power law (the plain ratio leaves Jupiter a dark smudge) and capped so inner planets seen from far out don't burn white. */
export const sunlight = min(pow(exposure.div(dot(positionWorld, positionWorld)), 0.5), 3);
/** How much the Sun or a sunlit body in view dazzles, 0 to 1, see `GlareMeter`. */
export const glare = uniform(0);
/** Share of the sky's light left in the realistic lighting, where a dazzled eye loses every star. */
export const darkSky = oneMinus(realism.mul(glare));
/** Set by `Sun.fit` each frame: the way to the Sun and cosines of the disc's edge (`inner`, `outer`) and of the glare halo (`haloInner`, `haloOuter`). */
export const sunView = { direction: uniform(new Vector3(0, 0, -1)), haloInner: uniform(1), haloOuter: uniform(1), inner: uniform(1), outer: uniform(1) };
/** `darkSky` toward `direction`, starless around the Sun. The disc stays dark: from beyond the sky shell, stars would draw over it. */
export const skyLight = (direction: Node<'vec3'>) => {
	const toward = dot(direction.normalize(), sunView.direction);
	const halo = smoothstep(sunView.haloOuter, sunView.haloInner, toward);
	return oneMinus(realism.mul(max(glare, halo))).mul(oneMinus(smoothstep(sunView.outer, sunView.inner, toward)));
};
/** 1 in high quality, 0 in low: the extra shading terms fade out instead of recompiling every body's material. */
export const detail = uniform(1);

/** Realistic diffuse light, `regolith` blends in lunar-Lambert backscatter (a full Moon is a flat disc). Averaged over the pixel, otherwise thin crescents and edge-on limbs blink. */
export function diffuse(regolith = 0) {
	const width = max(fwidth(sunFacing), 1e-4);
	const half = width.mul(0.5);
	const incidence = select(sunFacing.greaterThan(half), sunFacing, pow(max(sunFacing.add(half), 0), 2).div(width.mul(2)));
	if (!regolith) return incidence;
	const toCamera = dot(normalWorld, cameraPosition.sub(positionWorld).normalize());
	/** Held at the pixel's own spread, at the limb the backscatter ratio would spike toward 2 on a single pixel. */
	const emission = max(toCamera, fwidth(toCamera));
	return mix(incidence, incidence.mul(2).div(max(incidence.add(emission), 1e-3)), regolith);
}

/** A soft edge between two flat color areas, so regions blend instead of switching abruptly. */
export const edge = (at: number, value: Node<'float'>, width = 0.04) => smoothstep(at - width, at + width, value);

export const toon = (light: Node<'float'>, night: number) =>
	float(night)
		.add(smoothstep(-0.12, 0.08, light).mul(0.55 - night))
		.add(smoothstep(0.1, 0.5, light).mul(0.45));

/** `shade` dims the lit band only, the night outline isn't sunlit. */
export const outline = (lit: string, night: string, shade: Node<'vec3'> = vec3(1)) =>
	color(lit)
		.mul(edge(0.72, fresnel))
		.mul(smoothstep(-0.25, 0.1, sunFacing))
		.mul(shade)
		.add(color(night).mul(edge(0.86, fresnel)).mul(oneMinus(smoothstep(-0.25, 0.1, sunFacing))));

/** Starts as the signal's cyan glow and cools down to the surface. */
export const condense = (lit: Node<'vec3'>, reveal: Node<'float'>) => mix(color('#8ff5ff').mul(3), lit, reveal);

export type Rim = readonly [lit: string, night: string, strength: number];
const ICY_RIM: Rim = ['#ffffff', '#26356e', 0.25];

export interface Finish {
	/** Light added on the night side: earthshine on the Moon. */
	glow?: Node<'vec3'>;
	/** Dimming toward the limb of a thick atmosphere, 0.3 is a Jupiter. High quality only. */
	limb?: number;
	rim?: Rim;
	/** Tints the sunlight: eclipses, Saturn's ring shadow. */
	shade?: Node<'vec3'>;
}

export function bodyMaterial(reveal: Node<'float'>, albedo: Node<'vec3'>, { glow, limb = 0, rim: [rimLit, rimNight, strength] = ICY_RIM, shade = vec3(1) }: Finish = {}) {
	const limbDarkening = limb ? oneMinus(pow(fresnel, 2).mul(detail.mul(limb))) : float(1);
	/** Shadows only dim the sunlight: on the night floor and outline they printed the shadow's line twice. */
	const cartoon = toon(sunFacing, 0).mul(shade).add(0.02);
	/** Airless bodies get the backscatter, thick atmospheres keep their limb darkening alone. */
	const realistic = diffuse(limb ? 0 : 0.7).mul(shade).mul(sunlight);
	const sunlit = albedo.mul(mix(cartoon, realistic, realism)).mul(limbDarkening);
	const night = oneMinus(smoothstep(-0.12, 0.08, sunFacing));
	const lit = glow ? sunlit.add(albedo.mul(glow).mul(detail).mul(night).mul(mix(1, sunlight, realism))) : sunlit;
	const material = new MeshBasicNodeMaterial();
	material.colorNode = condense(lit.add(outline(rimLit, rimNight, shade).mul(oneMinus(realism).mul(strength))), reveal);
	return material;
}

const newCenter = () => uniform(new Vector3());
/** World position of every body's center, for the shadows. A uniform is never dropped: a scene built while the previous one disposes would capture the same one. */
const centers = new Map<string, ReturnType<typeof newCenter>>();
export const centerOf = (id: string) => centers.get(id) ?? centers.set(id, newCenter()).get(id)!;

/** A Solar System body by name, or a generated one by the id its `Body` writes its center under and its radius. */
type Occluder =RoundBody | { id: string; radius: number };

/** Sunlight left once the shadows of `occluders` are cast. The Sun is much bigger than life here, its real angular size keeps shadows crisp enough to read. */
export function eclipse(occluders: readonly Occluder[]) {
	return occluders.reduce<Node<'float'>>((light, occluder) => {
		const { id, radius } = typeof occluder === 'string' ? { id: occluder, radius: RADII[occluder] } : occluder;
		const toOccluder = centerOf(id).sub(positionWorld);
		const along = dot(toOccluder, toSun);
		const miss = length(toOccluder.sub(toSun.mul(along)));
		const soft = along.mul(0.004).add(radius * 0.12);
		const covered = oneMinus(smoothstep(soft.negate().add(radius), soft.add(radius), miss)).mul(smoothstep(0, radius, along));
		return light.mul(oneMinus(covered.mul(0.94)));
	}, float(1));
}

export const sphere = (radius: number, material: Material, detail = 64) => new Mesh(new SphereGeometry(radius, detail, Math.round(detail * 0.7)), material);

/** Back-face shell: a haze fading outward from the lit limb. */
export function hazeShell(radius: number, tint: string, reveal: Node<'float'>, strength: number) {
	const facing = dot(normalWorldGeometry, toSun);
	const shellFresnel = oneMinus(dot(normalView, positionViewDirection).abs());
	const material = new MeshBasicNodeMaterial({ depthWrite: false, side: BackSide, transparent: true });
	material.colorNode = color(tint).mul(mix(1, sunlight, realism));
	material.opacityNode = pow(remapClamp(shellFresnel, 0.7, 1, 1, 0), 2).mul(smoothstep(-0.4, 0.8, facing)).mul(reveal).mul(strength);
	return sphere(radius, material, 48);
}
