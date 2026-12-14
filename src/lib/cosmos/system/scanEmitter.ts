import { color, length, oneMinus, pow, smoothstep, uniform, uv } from 'three/tsl';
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
import { cone } from '../shapes.js';
import { UP } from '../space.js';
import type { RouteClock } from './shipRoute.js';

const SIGNAL = '#4a90e2';
const EASE_SECONDS = 0.4;
const FLARE_SECONDS = 0.6;
/** Size of the light on the screen in px, and how much a pulse and a flare add. */
const LIGHT_PX = 9;
/** Sizes in ship radii, from the point the emitter stands on. */
const BASE = 0.3;
const MAST = 0.45;

/**
 * What the ship carries while it scans: a short mast with a dish that turns around the vertical axis with the beam, and a light at its tip
 * that pulses and flares when the beam detects a body. Its own object on the ship's group, it shares nothing with the baked hull.
 * @see Scanner
 */
export class ScanEmitter {
	readonly group = new Group();

	readonly #body = new Group();
	#flare = 0;
	#flares = 0;
	#level = 0;
	readonly #light: Sprite;
	readonly #ship: Group;
	readonly #spin = new Quaternion();
	readonly #strength = uniform(0);
	/** Reduced motion: the dish stays put and the light shines steadily. */
	readonly #still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
	readonly #world = new Vector3();

	constructor(ship: Group, radius: number) {
		this.#ship = ship;
		const metal = new MeshBasicNodeMaterial({ color: '#8e9bab' });
		const dish = new MeshBasicNodeMaterial({ color: '#c9d3df', side: DoubleSide });
		const mast = new Mesh(new CylinderGeometry(0.025 * radius, 0.03 * radius, MAST * radius, 8).translate(0, (MAST * radius) / 2, 0), metal);
		const bowl = new Mesh(cone(0.04 * radius, 0.2 * radius, 0, 0.07 * radius, 16), dish);
		bowl.position.y = MAST * radius;
		bowl.rotation.z = 0.5;
		this.#body.add(mast, bowl);

		const glow = oneMinus(smoothstep(0, 0.5, length(uv().sub(0.5))));
		const material = new SpriteNodeMaterial({ blending: AdditiveBlending, depthTest: false, depthWrite: false, transparent: true });
		material.colorNode = color(SIGNAL).mul(pow(glow, 2).mul(this.#strength).mul(3));
		this.#light = new Sprite(material);
		this.#light.position.y = (MAST + 0.12) * radius;
		this.#light.renderOrder = 10;
		this.group.add(this.#body, this.#light);
		this.group.position.y = BASE * radius;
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
		this.#light.getWorldPosition(this.#world);
		const viewHeight = 2 * Math.tan(MathUtils.degToRad(camera.fov) / 2);
		this.#light.scale.setScalar((viewHeight * this.#world.distanceTo(camera.position) * LIGHT_PX * (1 + 0.8 * this.#flare)) / height);
	}
}
