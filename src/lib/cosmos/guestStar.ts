import { color, length, max, oneMinus, pow, saturate, smoothstep, uniform, uv } from 'three/tsl';
import { AdditiveBlending, MathUtils, type Node, type PerspectiveCamera, Sprite, SpriteNodeMaterial, Vector3 } from 'three/webgpu';
import { flareIntensity, GUEST_STAR_LIFE } from '#data/guestStars.js';
import { projectAhead, type Rect } from './picking.js';
import { DEEP_SKY_DISTANCE } from './space.js';

/** Screen size of the guest star's quad in CSS px, its spikes reach the edges. */
const GUEST_SIZE = 96;
/** Distance a guest star keeps from the side edges of the view, so its quad is never clipped. */
export const GUEST_MARGIN = GUEST_SIZE / 2 + 8;
/** Screen radius, in CSS px, around the guest star that still counts as a catch: a fingertip on a small flare. */
const GUEST_PICK_RADIUS = 40;
/** Shortest spike, the ray fade needs its end past its start. */
const MIN_SPIKE = 0.1;

/**
 * A new star flaring in the sky: a bright core with a halo and two crossed diffraction spikes, drawn additively so the bloom turns it
 * into a glow. It is a direction from the camera, and every frame only writes two uniforms.
 */
export class GuestStarFlare {
	readonly direction = new Vector3();
	readonly sprite: Sprite;

	readonly #intensity = uniform(0);
	/** Reused by every projection of the flare, so picking and placing it never allocate. */
	readonly #scratch = new Vector3();
	readonly #spike = uniform(1);

	#age = 0;
	#still = false;

	constructor() {
		const offset = uv().sub(0.5);
		const radius = length(offset).mul(2);
		const ray = (along: Node<'float'>, across: Node<'float'>) =>
			oneMinus(smoothstep(0, 0.012, across.abs())).mul(oneMinus(smoothstep(0.02, this.#spike.mul(0.5), along.abs())));
		const core = pow(saturate(oneMinus(radius)), 6).mul(3);
		const halo = pow(saturate(oneMinus(radius)), 2).mul(0.35);
		const spikes = max(ray(offset.x, offset.y), ray(offset.y, offset.x)).mul(1.6);
		const material = new SpriteNodeMaterial({ blending: AdditiveBlending, depthWrite: false, transparent: true });
		material.colorNode = color('#fff1d6').mul(core.add(halo).add(spikes)).mul(this.#intensity);
		this.sprite = new Sprite(material);
		this.sprite.frustumCulled = false;
		this.sprite.visible = false;
	}

	get visible(): boolean {
		return this.sprite.visible;
	}

	/** The sky direction behind canvas point (`x`, `y`) in px from its top left corner, `width` and `height` being the canvas's size. Valid until the next call. */
	aim(x: number, y: number, width: number, height: number, camera: PerspectiveCamera) {
		camera.updateMatrixWorld();
		return this.#scratch.set((x / width) * 2 - 1, 1 - (y / height) * 2, 0.5).unproject(camera).sub(camera.position).normalize();
	}

	/** Whether a screen point is on the flare, it wins over any object behind it. */
	at(camera: PerspectiveCamera, rect: Rect, x: number, y: number) {
		const point = this.point(camera, rect);
		return point !== null && Math.hypot(x - point.x, y - point.y) <= GUEST_PICK_RADIUS;
	}

	/** Sizes and places the quad on the sky, a fixed number of px wide whatever the field of view. */
	fit(camera: PerspectiveCamera, height: number) {
		this.sprite.position.copy(camera.position).addScaledVector(this.direction, DEEP_SKY_DISTANCE);
		this.sprite.scale.setScalar((GUEST_SIZE * 2 * DEEP_SKY_DISTANCE * Math.tan(MathUtils.degToRad(camera.fov) / 2)) / height);
	}

	/** Client position of the flare, null while it is behind the camera. */
	point(camera: PerspectiveCamera, rect: Rect): { x: number; y: number } | null {
		if (!projectAhead(this.#scratch.copy(camera.position).addScaledVector(this.direction, DEEP_SKY_DISTANCE), camera, this.#scratch)) return null;
		return { x: rect.left + ((1 + this.#scratch.x) * rect.width) / 2, y: rect.top + ((1 - this.#scratch.y) * rect.height) / 2 };
	}

	/** `still` holds the flare steady, for players who asked for less motion. */
	show(direction: Vector3, still: boolean) {
		this.direction.copy(direction);
		this.#age = 0;
		this.#still = still;
		this.sprite.visible = true;
		this.update(0);
	}

	/** Advances the flare, false once its life is over and it hid itself. */
	update(dt: number): boolean {
		this.#age += dt;
		if (this.#age >= GUEST_STAR_LIFE) {
			this.hide();
			return false;
		}
		const intensity = flareIntensity(this.#age, this.#still);
		this.#intensity.value = intensity;
		this.#spike.value = this.#still ? 1 : Math.max(MIN_SPIKE, intensity);
		return true;
	}

	hide() {
		this.sprite.visible = false;
		this.#intensity.value = 0;
	}
}
