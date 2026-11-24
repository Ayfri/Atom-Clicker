import { uniform } from 'three/tsl';
import { Group, type Sprite } from 'three/webgpu';
import { glowSprite } from '../sprites.js';

/** Pulse units set off behind the pusher plate each second of a trip. */
export const PULSES_PER_SECOND = 2.5;
/** Back face of the pusher plate on the ship's axis, in the ship's own units (nose toward +X, 1 long). */
const PLATE_BACK = -0.5;
const FLASH_STRENGTH = 1.2;
const PLATE_STRENGTH = 0.3;

/**
 * The glow of the Orion drive while the ship flies a trip: a bright flash behind the pusher plate at a steady rhythm, and a faint glow on the plate
 * that rises right after each flash and fades slower. It hangs on the ship's group and is driven by two uniforms and the sprites' scale, so a frame
 * allocates nothing, and it is hidden while the ship is parked.
 */
export class PulseDrive {
	readonly flash: Sprite;
	/** Add it to the ship's group. */
	readonly group = new Group();
	readonly plate: Sprite;

	readonly #flashLevel = uniform(0);
	readonly #plateLevel = uniform(0);

	constructor() {
		this.flash = glowSprite('#bcd8ff', 3, this.#flashLevel);
		this.flash.position.x = PLATE_BACK - 0.06;
		this.plate = glowSprite('#ffcf9a', 2, this.#plateLevel);
		this.plate.position.x = PLATE_BACK - 0.01;
		this.plate.scale.setScalar(0.75);
		this.group.add(this.flash, this.plate);
		this.group.visible = false;
	}

	/** `now` is the wall clock in ms: the rhythm never depends on the scene's pace. */
	update(now: number, firing: boolean) {
		this.group.visible = firing;
		if (!firing) return;
		const phase = ((now * PULSES_PER_SECOND) / 1000) % 1;
		const flash = Math.exp(-phase * 12);
		this.#flashLevel.value = flash * FLASH_STRENGTH;
		this.flash.scale.setScalar(0.3 + 0.5 * flash);
		this.#plateLevel.value = (1 - Math.exp(-phase * 25)) * Math.exp(-phase * 3.2) * PLATE_STRENGTH;
	}
}
