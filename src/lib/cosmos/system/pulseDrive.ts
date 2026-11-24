import { cameraPosition, dot, modelWorldMatrix, oneMinus, smoothstep, uniform, vec4 } from 'three/tsl';
import { Group, MathUtils, type Sprite } from 'three/webgpu';
import { glowSprite } from '../sprites.js';

/** Pulse units set off behind the pusher plate each second of a trip. */
export const PULSES_PER_SECOND = 1.2;
/** How far the plate is driven toward the hull by a pulse, in the ship's own units (1 long). The shock absorbers shorten by as much, see `Look.slide`. */
export const PUMP_TRAVEL = 0.03;
/** Back face of the pusher plate on the ship's axis, nose toward +X. */
const PLATE_BACK = -0.5;
/** The plate is driven in this share of a period, then it eases back over the rest: a quick compression and a slow return. */
const COMPRESSION = 0.12;
/** Seconds the pump and the glow take to fade in at the start of a trip and out at its end. */
const ENGAGE_SECONDS = 0.4;
/** Distance behind the plate's back face of the glow's center. */
const GLOW_GAP = 0.03;
const GLOW_STRENGTH = 0.35;
/** Size of the glow at rest and with the plate fully driven. */
const GLOW_SIZE = [0.3, 0.5] as const;
/** The plate is back to its rest below this share of the pump, so the drive is hidden. */
const IDLE = 0.002;

/**
 * Where the camera stands against the plate, 1 behind it or beside it and 0 in front, with a soft edge: the plate and the parts ahead of it hide
 * the glow from the front, but the glow is a flat disc facing the camera at the plate's depth, so a view from the nose side saw it through
 * the shield and the discs around it.
 */
const FROM_BEHIND = oneMinus(smoothstep(-0.1, 0.35, dot(cameraPosition.sub(modelWorldMatrix.mul(vec4(0, 0, 0, 1)).xyz).normalize(), modelWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz.normalize())));

/** What the drive reads of the ship: its group, the group of its pusher plate and the slide of the part that holds the shock absorbers. */
export interface DriveShip {
	group: Group;
	parts: { plate: { group: Group }; pulse: { slide: { value: number } } };
}

/**
 * The Orion drive at work while the ship flies a trip: the pusher plate is driven toward the hull by each pulse, quickly, and eases back
 * slowly, the shock absorbers behind it shorten and stretch with it, and a soft glow behind it follows the stroke. The plate's group moves
 * and the absorbers' vertices slide in the shader (the geometry and the baked occlusion stay as they are), the glow hangs on the ship's
 * group. A frame sets a few uniforms and transforms, so it allocates nothing. Parked, the plate is at rest and the glow hidden, and the
 * stroke fades in and out around a trip so nothing snaps.
 */
export class PulseDrive {
	readonly glow: Sprite;
	/** Added to the ship's group by the constructor. */
	readonly group = new Group();

	readonly #level = uniform(0);
	readonly #plate: Group;
	readonly #slide: { value: number };
	/** Share of the drive that is on, 0 parked to 1 in a trip. */
	#engage = 0;
	#last = 0;

	constructor({ group, parts }: DriveShip) {
		this.#plate = parts.plate.group;
		this.#slide = parts.pulse.slide;
		this.glow = glowSprite('#cfe0ff', 2, this.#level.mul(FROM_BEHIND));
		this.group.add(this.glow);
		this.group.visible = false;
		group.add(this.group);
	}

	/** `now` is the wall clock in ms: the rhythm never depends on the scene's pace. */
	update(now: number, firing: boolean) {
		const seconds = Math.min(Math.max(now - this.#last, 0) / 1000, 0.1);
		this.#last = now;
		this.#engage += ((firing ? 1 : 0) - this.#engage) * (1 - Math.exp(-seconds / ENGAGE_SECONDS));
		const idle = !firing && this.#engage < IDLE;
		if (idle) this.#engage = 0;
		this.group.visible = !idle;
		if (idle) {
			this.#plate.position.x = this.#slide.value = 0;
			return;
		}
		const phase = ((now * PULSES_PER_SECOND) / 1000) % 1;
		const stroke = phase < COMPRESSION ? MathUtils.smoothstep(phase, 0, COMPRESSION) : 1 - MathUtils.smoothstep(phase, COMPRESSION, 1);
		const pump = stroke * this.#engage;
		const travel = pump * PUMP_TRAVEL;
		this.#plate.position.x = this.#slide.value = travel;
		this.glow.position.x = PLATE_BACK - GLOW_GAP + travel;
		this.#level.value = pump * pump * GLOW_STRENGTH;
		this.glow.scale.setScalar(GLOW_SIZE[0] + (GLOW_SIZE[1] - GLOW_SIZE[0]) * pump);
	}
}
