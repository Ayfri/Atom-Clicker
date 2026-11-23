import { instancedBufferAttribute, length, max, mix, oneMinus, smoothstep, uv } from 'three/tsl';
import { AdditiveBlending, Color, InstancedBufferAttribute, MathUtils, type Node, PointsNodeMaterial, type Sprite, Vector3 } from 'three/webgpu';
import { apparentMagnitude, directionFrom, type NearbyStar, SOL, starColor } from '#data/stars.js';
import { realism, skyLight } from './shading.js';
import { instancedSprite } from './sky.js';
import { STAR_DISTANCE } from './space.js';

/** Real naked-eye limit: a fainter star only resolves zoomed in, like the telescope-era objects. */
const NAKED_EYE_MAGNITUDE = 6;
/** Sprite side in px of the faintest and of the brightest chart target. */
const SIZE = [16, 26] as const;

/**
 * A nearby star the player measures at the reticle, a third kind of target next to the bodies and the nebulae. `from` is the star the sky is
 * seen from, the Sun by default: the direction and the brightness are those of that sky.
 */
export class ChartStar {
	readonly direction: Vector3;
	/** A measured star stays observable: the manager picks the next target and refuses a repeat. */
	readonly discovered = false;
	readonly faint: boolean;

	constructor(
		readonly star: NearbyStar,
		readonly from: NearbyStar = SOL,
	) {
		this.direction = new Vector3(...directionFrom(from, star));
		this.faint = apparentMagnitude(star, from) > NAKED_EYE_MAGNITUDE;
	}
}

/** Where a chart star is on the screen, in client px. */
export interface ChartSpot {
	id: string;
	x: number;
	y: number;
}

/** The spot closest to a point and within `radius` px of it, null when none is. */
export function nearestChartStar(spots: readonly ChartSpot[], x: number, y: number, radius: number): ChartSpot | null {
	let nearest: ChartSpot | null = null;
	let nearestDistance = radius;
	for (const spot of spots) {
		const distance = Math.hypot(spot.x - x, spot.y - y);
		if (distance > nearestDistance) continue;
		nearest = spot;
		nearestDistance = distance;
	}
	return nearest;
}

/**
 * The chart targets in one instanced draw call, static in the sky group so a frame costs nothing extra. They are drawn far larger and
 * brighter than their magnitude gives, with a halo and four rays: the player has to pick each one out of the thousands of the random field,
 * where a star drawn to scale is one more dot. The faintest still gets `SIZE[0]`, the brightest `SIZE[1]`.
 */
export function chartStarField(stars: readonly ChartStar[]): Sprite {
	const data = new Float32Array(stars.length * 4);
	const tints = new Float32Array(stars.length * 3);
	stars.forEach(({ direction, from, star }, i) => {
		/** 1 for Sirius down to 0 at the naked-eye limit and beyond. */
		const prominence = MathUtils.clamp((NAKED_EYE_MAGNITUDE - apparentMagnitude(star, from)) / 7.5, 0, 1);
		const point = direction.clone().multiplyScalar(STAR_DISTANCE);
		data.set([point.x, point.y, point.z, MathUtils.lerp(SIZE[0], SIZE[1], prominence)], i * 4);
		tints.set(new Color(starColor(star)).multiplyScalar(MathUtils.lerp(1.1, 1.6, prominence)).toArray(), i * 3);
	});
	const star = instancedBufferAttribute<'vec4'>(new InstancedBufferAttribute(data, 4), 'vec4');
	const tint = instancedBufferAttribute<'vec3'>(new InstancedBufferAttribute(tints, 3), 'vec3');
	const offset = uv().sub(0.5);
	const radius = length(offset);
	const core = oneMinus(smoothstep(0.05, 0.13, radius));
	const fade = oneMinus(smoothstep(0.08, 0.5, radius));
	const ray = (along: Node<'float'>, across: Node<'float'>) => oneMinus(smoothstep(0, 0.02, across.abs())).mul(oneMinus(smoothstep(0.03, 0.5, along.abs())));
	const material = new PointsNodeMaterial({ blending: AdditiveBlending, depthWrite: false, sizeAttenuation: false, transparent: true });
	material.positionNode = star.xyz;
	/** The realistic lighting draws every star as a pinpoint: the targets shrink and lose their rays there, and keep their halo. */
	material.sizeNode = star.w.mul(mix(1, 0.6, realism));
	material.colorNode = tint.mul(skyLight(star.xyz));
	material.opacityNode = max(
		max(core, fade.mul(fade).mul(0.3)),
		ray(offset.x, offset.y)
			.add(ray(offset.y, offset.x))
			.mul(oneMinus(realism))
			.mul(0.6),
	);
	return instancedSprite(material, stars.length);
}
