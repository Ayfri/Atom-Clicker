import { color, fwidth, length, max, mix, oneMinus, pow, saturate, smoothstep, uv } from 'three/tsl';
import { AdditiveBlending, MathUtils, type PerspectiveCamera, Sprite, SpriteNodeMaterial } from 'three/webgpu';
import { orbitOf } from '#data/systemLayout.js';
import type { GeneratedSystem } from '#data/systems.js';
import { type Orbit, orbitPoint, TURN } from '#helpers/kepler.js';
import { createRandom, fnv1a } from '#helpers/random.js';
import { extentOf, starLook, starTint } from './looks.js';

/** The sprite spans this many disc radii, the rest is the glow. */
const GLOW_REACH = 4;
/** Fewest CSS pixels of the disc's radius: a far companion stays a bright point instead of flickering under a pixel. */
const LEAST_PIXELS = 2.5;
const MAX_INCLINATION = MathUtils.degToRad(8);

export interface CompanionLook {
	orbit: Orbit;
	radius: number;
	tint: string;
}

/**
 * A binary's second star, drawn from the star's id alone: smaller and cooler than the primary, on a circular orbit 1.2 to 1.4 times past the
 * farthest orbit point of the system, its period from Kepler's third law on the outermost body so it is the slowest thing in the sky.
 */
export function companionLook(system: GeneratedSystem): CompanionLook {
	const random = createRandom(fnv1a(`${system.star.id}:companion`));
	const outer = system.bodies
		.filter(body => body.parent === null)
		.map(body => orbitOf(system, body))
		.reduce((farthest, orbit) => (orbit.distance > farthest.distance ? orbit : farthest));
	const distance = extentOf(system) * (1.2 + 0.2 * random());
	const radius = starLook(system).radius * (0.5 + 0.35 * random());
	const temperature = (system.star.temperature ?? 0) * (0.65 + 0.25 * random());
	return {
		orbit: {
			distance,
			inclination: MAX_INCLINATION * random(),
			node: TURN * random(),
			period: outer.period * (distance / outer.distance) ** 1.5,
			phase: TURN * random(),
		},
		radius,
		tint: starTint(temperature),
	};
}

/** A purely visual companion star: it lights nothing and is never picked, and a culled sprite costs no draw off screen. */
export class Companion {
	readonly look: CompanionLook;
	readonly sprite: Sprite;

	constructor(system: GeneratedSystem) {
		this.look = companionLook(system);
		/** In disc radii from the center. */
		const reach = length(uv().sub(0.5)).mul(2 * GLOW_REACH);
		const disc = oneMinus(smoothstep(1, max(fwidth(reach), 0.05).add(1), reach));
		const glow = pow(saturate(oneMinus(reach.div(GLOW_REACH))), 4).mul(0.6);
		const material = new SpriteNodeMaterial({ blending: AdditiveBlending, depthWrite: false, transparent: true });
		/** Under the bloom threshold (1), like a small Sun in `Sun.fit`: a few pixels over it flickered in the bloom redrawn every other frame. */
		material.colorNode = color(this.look.tint).mul(mix(glow, mix(0.98, 0.8, reach.mul(reach)), disc));
		this.sprite = new Sprite(material);
	}

	/** Moves it along its orbit to scene time `time` and keeps its disc at least `LEAST_PIXELS` wide on a screen `height` CSS pixels tall. */
	place(time: number, camera: PerspectiveCamera, height: number) {
		const { orbit, radius } = this.look;
		orbitPoint(orbit, orbit.phase + (time / orbit.period) * TURN, this.sprite.position);
		const unitsPerPixel = (2 * Math.tan(MathUtils.degToRad(camera.fov) / 2) * this.sprite.position.distanceTo(camera.position)) / height;
		this.sprite.scale.setScalar(2 * GLOW_REACH * Math.max(radius, LEAST_PIXELS * unitsPerPixel));
	}
}
