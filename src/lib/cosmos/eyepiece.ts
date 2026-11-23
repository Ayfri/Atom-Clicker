import type { Vector3 } from 'three/webgpu';

export interface EyepieceHud {
	/** Chevron at the screen edge pointing at the signal while it is outside the reticle. */
	arrow: HTMLElement;
	/** Ring on the signal, filled through its `--progress` variable and written directly because it changes every frame. */
	progress: HTMLElement;
}

/** Objects past the naked eye era only resolve below this field of view. */
const REFRACTOR_FOV = 25;
/** Smallest angle between a target and the Sun, closer ones are waited out so the player never observes into the glare. */
export const MIN_ELONGATION = (35 * Math.PI) / 180;
/** Without a clock drive the sky slides out of the eyepiece as the Earth turns, real telescopes had the same problem. */
export const SKY_DRIFT = 0.016;
const RETICLE_RADIUS = 56;

/** The hold on a signal shared by every scene with an eyepiece: the ring fills while the signal stays in the reticle, the arrow points at it otherwise. */
export class Eyepiece {
	progress = 0;
	readonly hud: EyepieceHud;

	constructor(hud: EyepieceHud) {
		this.hud = hud;
	}

	hide() {
		this.hud.arrow.style.opacity = '0';
		this.hud.progress.style.opacity = '0';
	}

	/** `projected` is the signal in normalized device coordinates, a `z` above 1 is behind the camera. Returns whether it is too faint at this field of view. */
	update(dt: number, projected: Vector3, width: number, height: number, fov: number, needsZoom: boolean) {
		const behind = projected.z > 1;
		const x = (projected.x * width) / 2;
		const y = (-projected.y * height) / 2;
		const inside = !behind && Math.hypot(x, y) < RETICLE_RADIUS;
		const faint = inside && needsZoom && fov > REFRACTOR_FOV;
		/** Zooming in resolves faster but makes the drift carry the signal out of the reticle sooner. */
		const rate = 0.1 * (55 / fov);
		this.progress = inside && !faint ? Math.min(1, this.progress + dt * rate) : Math.max(0, this.progress - dt * 0.06);
		const onScreen = !behind && Math.abs(projected.x) < 0.92 && Math.abs(projected.y) < 0.92;
		const ring = this.hud.progress.style;
		ring.opacity = onScreen ? '1' : '0';
		ring.transform = `translate(${x}px, ${y}px)`;
		ring.setProperty('--progress', String(this.progress));
		this.hud.arrow.style.opacity = inside || onScreen ? '0' : '1';
		if (!onScreen) {
			const angle = Math.atan2(behind ? -y : y, behind ? -x : x);
			const radius = Math.min(width, height) / 2 - 36;
			this.hud.arrow.style.transform = `translate(${Math.cos(angle) * radius}px, ${Math.sin(angle) * radius}px) rotate(${angle}rad)`;
		}
		return faint;
	}
}
