import { color, length, mix, normalWorld, oneMinus, positionWorld, pow, smoothstep, uniform, uv } from 'three/tsl';
import {
	AdditiveBlending,
	CylinderGeometry,
	DoubleSide,
	Group,
	MathUtils,
	Mesh,
	MeshBasicNodeMaterial,
	type PerspectiveCamera,
	Quaternion,
	Sprite,
	SpriteNodeMaterial,
	Vector3,
} from 'three/webgpu';
import { fresnel } from '../shading.js';
import { cone } from '../shapes.js';
import { UP } from '../space.js';
import type { RouteClock } from './shipRoute.js';

const SIGNAL = '#4a90e2';
const EASE_SECONDS = 0.4;
const FLARE_SECONDS = 0.6;
/** Size of the light on the screen in px, and at least this share of the dish's width up close. */
const LIGHT_PX = 9;
const LIGHT_DISH = 0.6;
/** Sizes in ship radii, from the point the emitter stands on. */
const MAST = 0.45;
const DISH = 0.2;
/**
 * Where it stands in the ship's own space: on top of the pulse unit, between its control rods and behind the shadow shield, a solid hull
 * clear of the truss, the radiators and the RTG boom, and the dish turns above the shield's rim.
 */
export const EMITTER_MOUNT = new Vector3(-0.2, 0.11, 0);

/** Dark gunmetal shaded by the star at the origin, with a faint rim so its outline holds against black space. */
function gunmetal(shadow: string, lit: string) {
	const material = new MeshBasicNodeMaterial({ side: DoubleSide });
	const sun = normalWorld.dot(positionWorld.negate().normalize()).abs();
	material.colorNode = mix(color(shadow), color(lit), sun).add(color('#8fb4d8').mul(pow(fresnel, 3).mul(0.35)));
	return material;
}

/**
 * What the ship carries while it scans: a short mast with a dish that turns around the vertical axis with the beam, and a light at its tip
 * that pulses and flares when the beam detects a body. Its own object on the ship's group, it shares nothing with the baked hull.
 * @see Scanner
 */
export class ScanEmitter {
	/** World position of the dish, where the ship's beam leaves, as of the last `update`. */
	readonly dish = new Vector3();
	readonly group = new Group();

	readonly #body = new Group();
	readonly #bowl: Mesh;
	#flare = 0;
	#flares = 0;
	#level = 0;
	readonly #light: Sprite;
	readonly #radius: number;
	readonly #ship: Group;
	readonly #spin = new Quaternion();
	readonly #strength = uniform(0);
	/** Reduced motion: the dish stays put and the light shines steadily. */
	readonly #still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
	readonly #world = new Vector3();

	constructor(ship: Group, radius: number) {
		this.#ship = ship;
		this.#radius = radius;
		const mast = new Mesh(new CylinderGeometry(0.025 * radius, 0.03 * radius, MAST * radius, 8).translate(0, (MAST * radius) / 2, 0), gunmetal('#11161d', '#4d5866'));
		this.#bowl = new Mesh(cone(0.04 * radius, DISH * radius, 0, 0.07 * radius, 24), gunmetal('#151b23', '#5f6c7c'));
		this.#bowl.position.y = MAST * radius;
		this.#bowl.rotation.z = 0.5;
		this.#body.add(mast, this.#bowl);

		const glow = oneMinus(smoothstep(0, 0.5, length(uv().sub(0.5))));
		const material = new SpriteNodeMaterial({ blending: AdditiveBlending, depthTest: false, depthWrite: false, transparent: true });
		material.colorNode = mix(color(SIGNAL), color('#e3f2ff'), pow(glow, 6)).mul(pow(glow, 2).mul(this.#strength).mul(3));
		this.#light = new Sprite(material);
		this.#light.position.y = (MAST + 0.12) * radius;
		this.#light.renderOrder = 10;
		this.group.add(this.#body, this.#light);
		this.group.position.copy(EMITTER_MOUNT);
		this.group.visible = false;
		ship.add(this.group);
	}

	/** `turning` while the ship's pass turns, `azimuth` the beam's angle, `flares` the count of detections so far. */
	update({ dt, now }: RouteClock, camera: PerspectiveCamera, height: number, turning: boolean, azimuth: number, flares: number) {
		this.#level = turning ? Math.min(1, this.#level + dt / EASE_SECONDS) : Math.max(0, this.#level - dt / EASE_SECONDS);
		this.group.visible = this.#level > 0;
		if (!this.group.visible) {
			this.#flares = flares;
			return;
		}
		if (flares !== this.#flares) {
			this.#flares = flares;
			this.#flare = 1;
		}
		this.#flare = Math.max(0, this.#flare - dt / FLARE_SECONDS);
		/** The ship turns with its heading, so the dish takes the opposite turn to keep the beam's world angle. */
		if (!this.#still) this.group.quaternion.copy(this.#ship.quaternion).invert().multiply(this.#spin.setFromAxisAngle(UP, azimuth));
		this.#body.scale.setScalar(Math.max(this.#level, 1e-3));
		const pulse = this.#still ? 1 : 0.75 + 0.25 * Math.sin((now / 1000) * 3);
		this.#strength.value = this.#level * (pulse + 1.5 * this.#flare);
		this.#bowl.getWorldPosition(this.dish);
		this.#light.getWorldPosition(this.#world);
		const viewHeight = 2 * Math.tan(MathUtils.degToRad(camera.fov) / 2);
		const size = Math.max((viewHeight * this.#world.distanceTo(camera.position) * LIGHT_PX) / height, LIGHT_DISH * DISH * this.#radius * this.#level);
		this.#light.scale.setScalar(size * (1 + 0.8 * this.#flare));
	}
}
