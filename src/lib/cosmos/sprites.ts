import { color, float, fract, instancedBufferAttribute, length, oneMinus, pow, saturate, sin, smoothstep, time, uv } from 'three/tsl';
import { AdditiveBlending, Color, InstancedBufferAttribute, MathUtils, type Node, type PerspectiveCamera, PointsNodeMaterial, Sprite, SpriteNodeMaterial } from 'three/webgpu';
import type { Body, BodyObject } from './bodies.js';
import { realism } from './shading.js';

/** Share of the view's height. */
const PREVIEW_SIZE = 0.04;

const radial = () => length(uv().sub(0.5)).mul(2);

/** `count` sprites in one draw call, never culled: their positions live in instanced attributes, not on the object. */
export const instancedSprite = (material: PointsNodeMaterial, count: number) => {
	const sprite = new Sprite(material);
	sprite.count = count;
	sprite.frustumCulled = false;
	return sprite;
};

export function glowSprite(tint: string, falloff: number, strength: number | Node<'float'>) {
	const material = new SpriteNodeMaterial({ blending: AdditiveBlending, depthWrite: false, transparent: true });
	material.colorNode = color(tint).mul(pow(saturate(oneMinus(radial())), falloff)).mul(strength);
	return new Sprite(material);
}

/** Pulsing light on the Earth where an instrument is being built. */
export function beaconSprite() {
	const distance = radial();
	const phase = fract(time.mul(0.8));
	const ring = oneMinus(smoothstep(0, 0.1, distance.sub(phase).abs())).mul(oneMinus(phase));
	const core = pow(saturate(oneMinus(distance)), 8).mul(sin(time.mul(4)).mul(0.4).add(1));
	const material = new SpriteNodeMaterial({ blending: AdditiveBlending, depthWrite: false, transparent: true });
	material.colorNode = color('#ffd27a').mul(core.mul(2.5).add(ring));
	return new Sprite(material);
}

/** Drawn over everything, the player has to find it even behind a planet. */
export function signalSprite() {
	const distance = radial();
	const phase = fract(time.mul(0.5));
	const ring = oneMinus(smoothstep(0, 0.07, distance.sub(phase).abs())).mul(oneMinus(phase));
	const core = pow(saturate(oneMinus(distance)), 6).mul(sin(time.mul(3)).mul(0.3).add(0.9));
	const material = new SpriteNodeMaterial({ blending: AdditiveBlending, depthTest: false, depthWrite: false, transparent: true });
	material.colorNode = color('#8ff5ff').mul(core.mul(2.2).add(ring.mul(1.3)));
	const sprite = new Sprite(material);
	sprite.renderOrder = 10;
	sprite.visible = false;
	return sprite;
}

/** A faint ring and dot of constant screen size where the ship will park, drawn over everything like the signals. */
export function previewSprite(tint: string) {
	const distance = radial();
	const ring = oneMinus(smoothstep(0, 0.08, distance.sub(0.75).abs()));
	const dot = pow(saturate(oneMinus(distance.mul(4))), 2);
	const material = new SpriteNodeMaterial({ blending: AdditiveBlending, depthTest: false, depthWrite: false, sizeAttenuation: false, transparent: true });
	material.colorNode = color(tint).mul(ring.add(dot).mul(0.35));
	const sprite = new Sprite(material);
	sprite.renderOrder = 9;
	sprite.scale.setScalar(PREVIEW_SIZE);
	sprite.visible = false;
	return sprite;
}

/** A dot on its orbit where each body is, so a body shrunk to a pixel stays findable. */
export class PlanetMarkers {
	readonly sprite: Sprite;
	readonly #bodies: readonly Body<BodyObject>[];
	readonly #markers: InstancedBufferAttribute;
	/** Opacity factor per dot, so a small body can be dimmer than a planet. */
	readonly #strengths: readonly number[];

	constructor(bodies: readonly Body<BodyObject>[], strengths: readonly number[] = bodies.map(() => 1)) {
		this.#bodies = bodies;
		this.#strengths = strengths;
		this.#markers = new InstancedBufferAttribute(new Float32Array(bodies.length * 4), 4);
		const marker = instancedBufferAttribute<'vec4'>(this.#markers, 'vec4');
		const tints = new Float32Array(bodies.flatMap(({ object }) => new Color(object.color).toArray()));
		const material = new PointsNodeMaterial({ depthWrite: false, sizeAttenuation: false, transparent: true });
		material.positionNode = marker.xyz;
		material.sizeNode = float(6);
		material.colorNode = instancedBufferAttribute<'vec3'>(new InstancedBufferAttribute(tints, 3), 'vec3');
		material.opacityNode = oneMinus(smoothstep(0.3, 0.5, length(uv().sub(0.5)))).mul(marker.w);
		this.sprite = instancedSprite(material, bodies.length);
	}

	/** Each dot fades in as its body shrinks from 4 to 1.5 px. Hidden at the eyepiece, where it would point at the target, and in realistic lighting. */
	update(camera: PerspectiveCamera, height: number, observing: boolean) {
		const shown = 1 - realism.value;
		this.sprite.visible = !observing && shown > 0;
		if (!this.sprite.visible) return;
		const pixelsPerUnit = height / 2 / Math.tan(MathUtils.degToRad(camera.fov) / 2);
		for (let i = 0; i < this.#bodies.length; i++) {
			const { discovered, group, look } = this.#bodies[i];
			const pixels = (look.radius / group.position.distanceTo(camera.position)) * pixelsPerUnit;
			const opacity = discovered && group.visible ? 1 - MathUtils.smoothstep(pixels, 1.5, 4) : 0;
			this.#markers.setXYZW(i, group.position.x, group.position.y, group.position.z, opacity * shown * 0.9 * this.#strengths[i]);
		}
		this.#markers.needsUpdate = true;
	}
}
