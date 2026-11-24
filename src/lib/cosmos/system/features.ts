/**
 * Features of the generated worlds. Each reads its strength from a uniform of the archetype's shared shader and 0 hides it, so a world
 * without a feature bakes the same shader as one with, at the cost of its noise calls.
 */
import { abs, asin, atan, cos, fract, length, max, mix, mx_fractal_noise_float, mx_noise_float, oneMinus, sin, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { surfacePoint } from '../shading.js';

type Float = Node<'float'>;
type Offset = Node<'vec3'>;
type Rgb = Node<'vec3'>;

/**
 * Strength of the fine grains, which are finer than a texel of the 512 wide bake and would alias there: the baker writes 0 at that width
 * and 1 from 1024. A uniform, so a width change never recompiles a shader.
 */
export const grainStrength = uniform(0);

export const fbm = (point: Node<'vec3'>, octaves: number) => mx_fractal_noise_float(point, octaves, 2, 0.5);

const latitude = asin(surfacePoint.y);
const longitude = atan(surfacePoint.z.negate(), surfacePoint.x);

/** A direction on the sphere picked by the world's offset, `k` puts two features of one world apart. */
const placeOf = (o: Offset, k: number) => vec3(sin(o.x.mul(k)), sin(o.y.mul(k * 1.3)).mul(0.7), cos(o.z.mul(k * 0.7))).normalize();

/**
 * Where the surface is, in spots of half size `along` (around the parallel) and `across` (along the meridian), around a latitude and
 * longitude picked by the offset and `k`. The length is 1 on the spot's edge. The longitude wraps through its sine and cosine, a spot on
 * the seam of the map stays whole.
 */
function spotAt(o: Offset, k: number, along: Float | number, across: Float | number) {
	const center = sin(o.x.mul(k)).mul(0.6);
	const turn = longitude.sub(o.y.mul(k));
	return vec2(atan(sin(turn), cos(turn)).mul(cos(center)).div(along), latitude.sub(center).div(across));
}

/**
 * A crater with a bowl, a raised lip and bright rays, its size drawn from the offset between `size` and one and a half times that.
 * `lift` is how much the lip and rays brighten the ground, the pale worlds take less so they stay under the bloom threshold.
 */
export function impact(ground: Rgb, o: Offset, k: number, size: number, strength: Float, lift = 0.2) {
	const away = surfacePoint.sub(placeOf(o, k));
	const distance = length(away);
	const radius = fract(o.z.mul(k)).mul(size * 0.5).add(size);
	const bowl = oneMinus(smoothstep(radius.mul(0.8), radius, distance));
	const lip = oneMinus(smoothstep(0, radius.mul(0.2), abs(distance.sub(radius.mul(1.05)))));
	/** Noise read along the direction away from the crater, so the streaks run radially and fade with distance. */
	const streaks = smoothstep(0.25, 0.65, mx_noise_float(away.div(max(distance, 1e-4)).mul(9).add(o)));
	const rays = streaks.mul(oneMinus(smoothstep(radius, radius.mul(7), distance))).mul(smoothstep(radius, radius.mul(1.3), distance));
	return ground.mul(oneMinus(bowl.mul(0.3).mul(strength))).add(max(lip.mul(0.5), rays.mul(0.6)).mul(strength).mul(lift));
}

/** Rift valleys: thin dark lines where a low-frequency noise crosses zero, so they wind and fork across the whole world. */
export function rift(ground: Rgb, o: Offset, strength: Float) {
	const line = abs(fbm(surfacePoint.mul(1.6).add(o.yzx), 2));
	return ground.mul(oneMinus(oneMinus(smoothstep(0.012, 0.045, line)).mul(strength).mul(0.35)));
}

/** A cyclone of a water world: two spiral arms around a clear eye, 0 away from it. Its strength is the cloud cover it reaches. */
export function cyclone(o: Offset) {
	const offset = spotAt(o, 2.9, 0.5, 0.5);
	const spot = length(offset);
	const arms = sin(atan(offset.y, offset.x).mul(2).sub(spot.mul(6))).mul(0.5).add(0.5);
	return oneMinus(smoothstep(0.35, 1, spot)).mul(arms.mul(0.6).add(0.4)).mul(smoothstep(0.08, 0.16, spot));
}

/** Storms of a gas giant as [k, size against the great one]: the great storm and a smaller one elsewhere. */
const STORMS = [
	[1.7, 1],
	[4.1, 0.45],
] as const;

/** Anticyclone ovals like Jupiter's Great Red Spot, a pale hollow around a swirling core in the dark and pale colors. `strength` sizes them, 0 for none. */
export function storms(surface: Rgb, dark: Rgb, pale: Rgb, o: Offset, strength: Float) {
	const present = smoothstep(0, 0.05, strength);
	return STORMS.reduce<Rgb>((shown, [k, scale]) => {
		const along = strength.mul(0.1).add(0.1).mul(scale);
		const offset = spotAt(o, k, along, along.mul(0.55));
		const spot = length(offset);
		const spiral = sin(atan(offset.y, offset.x).add(spot.mul(5))).mul(0.5).add(0.5);
		const hollow = oneMinus(smoothstep(0.1, 0.25, abs(spot.sub(1.15)))).mul(0.6);
		const core = oneMinus(smoothstep(0.75, 0.95, spot));
		return mix(mix(shown, pale, hollow.mul(present)), mix(dark.mul(0.75), pale, spiral.mul(spot)), core.mul(present));
	}, surface);
}

/** Turbulent jets: streaks along the parallels, with a finer grain for the close-up. */
export function jets(surface: Rgb, o: Offset, strength: Float) {
	const streaks = mx_noise_float(surfacePoint.mul(vec3(3, 40, 3)).add(o)).mul(0.5).add(0.5);
	const grain = mx_noise_float(surfacePoint.mul(vec3(6, 85, 6)).add(o.zxy));
	return surface.mul(mix(1, streaks.mul(0.4).add(0.8), strength)).mul(grain.mul(0.05).mul(strength).mul(grainStrength).add(1));
}
