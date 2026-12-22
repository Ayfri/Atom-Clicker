import { MathUtils, type PerspectiveCamera, Vector3 } from 'three/webgpu';
import { CosmosEras } from '#data/cosmos.js';
import { Body } from './bodies.js';
import { ChartStar } from './chartStar.js';
import { Eyepiece, type EyepieceHud, MIN_ELONGATION, SKY_DRIFT } from './eyepiece.js';
import { direction, type LookAround } from './lookAround.js';
import { orbitFade } from './orbits.js';
import { behindCamera } from './picking.js';
import type { Nebula } from './sky.js';
import { type SolarSystem, toward } from './solarSystem.js';
import { DEEP_SKY_DISTANCE, EARTH_ORBIT, EARTH_YEAR } from './space.js';
import { signalSprite } from './sprites.js';

export type Target = Body | ChartStar | Nebula;

interface ObservationOptions {
	camera: PerspectiveCamera;
	canvas: HTMLCanvasElement;
	/** Flies the camera to the eyepiece, `onEnd` runs once it lands. */
	fly: (to: () => Vector3, look: () => Vector3, onEnd: () => void) => void;
	hud: EyepieceHud;
	look: LookAround;
	/** The flight has landed, the player can hunt the signal now. */
	observing: () => void;
	/** Where the camera stands beside the Earth, facing the target. */
	observer: () => Vector3;
	/** Puts the bodies back at the scene's sky clock after a search moved them. */
	place: () => void;
	solar: SolarSystem;
}

const SIGNAL_SIZE = 44;

/**
 * The hunt for an undiscovered object from the eyepiece: the signal in the sky, the ring filling while it stays in the reticle, the
 * sky clock moved out of the Sun's glare, and the object condensing once found.
 */
export class Observation {
	/** The discovered object condensing, plus the companions growing in with it. */
	revealing: (Body | Nebula)[] = [];
	readonly signal = signalSprite();
	/** The object being hunted, null outside the search. */
	target: Target | null = null;

	readonly #camera: PerspectiveCamera;
	readonly #canvas: HTMLCanvasElement;
	readonly #eyepiece: Eyepiece;
	/** Scratch of the look point of the flight to the eyepiece. */
	readonly #heading = new Vector3();
	readonly #scratch = new Vector3();
	readonly #look: LookAround;
	readonly #options: ObservationOptions;
	readonly #solar: SolarSystem;
	/** Sky clock fast-forward played during a flight, it carries a target out of the Sun's glare. */
	#warp: { from: number; to: number } | null = null;

	constructor(options: ObservationOptions) {
		this.#camera = options.camera;
		this.#canvas = options.canvas;
		this.#eyepiece = new Eyepiece(options.hud);
		this.#look = options.look;
		this.#options = options;
		this.#solar = options.solar;
	}

	/** The ring is full, the signal is resolved. */
	get done() {
		return this.#eyepiece.progress >= 1;
	}

	/** Starts the found object condensing, a body brings the companions shown with it in alongside. */
	condense(target: Body | Nebula) {
		const companions = target instanceof Body ? this.#solar.companionsOf(target.object.id) : [];
		target.startReveal();
		if (target instanceof Body) target.showOrbit(orbitFade.value > 0);
		for (const companion of companions) companion.startReveal(false);
		this.revealing = [target, ...companions];
	}

	grow(dt: number) {
		if (!this.revealing.length) return;
		for (const body of this.revealing) body.updateReveal(dt);
		this.revealing = this.revealing.filter(body => body.revealTime >= 0);
	}

	/** Takes the signal and the ring off the screen and ends the search. */
	hide() {
		this.signal.visible = false;
		this.#eyepiece.hide();
		this.target = null;
	}

	/** Flies next to the Earth, aimed where the target will be once the warp ends, and shows the signal on landing. */
	start(target: Target, simTime: number) {
		const { fly, observer, observing } = this.#options;
		this.target = target;
		this.#warp = { from: simTime, to: this.#clearOfSun(target, simTime) };
		/** The starting view is aimed where the target will be once the warp ends, the flight lands looking past it. */
		const aim = () => {
			const toTarget = toward(target, observer());
			return { pitch: Math.asin(toTarget.y) + 0.35, yaw: Math.atan2(toTarget.x, toTarget.z) + 1.1 };
		};
		const look = () => {
			const { pitch, yaw } = aim();
			return observer().add(direction(yaw, pitch, this.#heading));
		};
		fly(() => observer(), look, () => {
			({ pitch: this.#look.pitch, yaw: this.#look.yaw } = aim());
			this.#eyepiece.progress = 0;
			this.#look.fovGoal = 50;
			this.signal.visible = true;
			observing();
		});
	}

	/** Drifts the sky, puts the signal on the target and fills the ring. Returns whether the signal is too faint at this field of view. */
	update(target: Target, dt: number) {
		const { position, scale } = this.signal;
		this.#look.yaw -= SKY_DRIFT * dt;
		this.#look.apply(this.#camera, this.#options.observer(), dt);

		if (target instanceof Body) position.copy(target.group.position);
		else position.copy(this.#camera.position).addScaledVector(target.direction, DEEP_SKY_DISTANCE);
		const distance = position.distanceTo(this.#camera.position);
		const viewHeight = 2 * distance * Math.tan(MathUtils.degToRad(this.#camera.fov) / 2);
		scale.setScalar((viewHeight * SIGNAL_SIZE) / this.#canvas.clientHeight);

		const behind = behindCamera(position, this.#camera, this.#scratch);
		const projected = this.#scratch.copy(position).project(this.#camera);
		const needsZoom = target instanceof ChartStar ? target.faint : target.object.era !== CosmosEras.NAKED_EYE;
		return this.#eyepiece.update(dt, projected, behind, this.#canvas.clientWidth, this.#canvas.clientHeight, this.#camera.fov, needsZoom);
	}

	/** The sky clock at progress `t` of the flight, null when no warp is running. */
	warpAt(t: number) {
		const warp = this.#warp;
		if (!warp) return null;
		if (t >= 1) this.#warp = null;
		return warp.from + (warp.to - warp.from) * t;
	}

	/** Earliest sky clock within a year where the target is `MIN_ELONGATION` from the Sun, or 90% of an inner planet's widest angle (Mercury ~23°). */
	#clearOfSun(target: Target, now: number) {
		const inner = target instanceof Body && target.around === 'sun' && target.look.distance < EARTH_ORBIT;
		const widest = inner ? Math.asin(target.look.distance / EARTH_ORBIT) * 0.9 : Infinity;
		const needed = Math.min(MIN_ELONGATION, widest);
		let clear = now;
		for (let time = now; time < now + EARTH_YEAR; time += 2) {
			this.#solar.place(time);
			const earth = this.#solar.earth.position;
			if (toward(target, earth).angleTo(earth.clone().negate()) >= needed) {
				clear = time;
				break;
			}
		}
		this.#options.place();
		return clear;
	}
}
