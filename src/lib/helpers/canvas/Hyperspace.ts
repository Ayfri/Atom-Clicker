import { CanvasLoop, easeOut, RadialGlow } from '#helpers/canvas/CanvasLoop.js';
import { paintStar } from '#helpers/canvas/starSprite.js';
import { prefersReducedMotion } from 'svelte/motion';

/** The arrival drops out of warp at this second, then the destination star grows while the streaks shrink back to points. */
const ARRIVE_DROP_S = 0.6;
/** Depth bands, far to near: the far streaks stay dim and blueshifted, the near ones bright and thicker, so the field reads in depth. */
const BANDS = [
	{ alpha: 0.55, color: '#9cc3ff', from: 0.6, to: 2, width: 0.9 },
	{ alpha: 0.75, color: '#d6e8ff', from: 0.3, to: 0.6, width: 1.2 },
	{ alpha: 0.95, color: '#ffffff', from: 0, to: 0.3, width: 1.6 },
] as const;
const BLOOM = new RadialGlow(
	[
		[0, 0.95],
		[0.25, 0.4],
		[1, 0],
	],
	{ size: 128 },
);
const BLOOM_FADE_S = 0.25;
/** Seconds of motion a streak shows: its length follows the speed, and a still field shows points. */
const BLUR_S = 0.12;
const CENTER_Y = 0.42;
const FLASH_FADE_S = 0.12;
const HALO = new RadialGlow(
	[
		[0, 0.5],
		[0.4, 0.12],
		[1, 0],
	],
	{ size: 128 },
);
const JUMP = { at: 1.8, peak: 2.05 } as const;
/** Depth a star wraps back to the far end at, in units of the field depth. */
const NEAR = 0.05;
const PLAY_S = 3.5;
/** The Orion drive pushes with nuclear charges behind its plate: each one flashes from behind the ship and kicks the speed up a notch. */
const PULSES = [0.3, 0.75, 1.1, 1.38, 1.6] as const;
const PULSE_KICK = 0.07;
const SHAKE_PX = 5;
/** Field depths per second at full warp: a star crosses the whole field in under half a second. */
const SPEED = 2.2;
const STAR_SIZE = { arrived: 120, cruise: 30 } as const;
const STILL_WARP = 0.18;
const STREAKS = 600;
const WARM = 'rgba(255, 170, 90, 0.6)';

/**
 * Stars on a disc, the golden angle around the centre and the R2 sequence for the radius and the depth: the same field on every load, spread
 * evenly. A golden step for the radius would follow the angle and line every star up on one spiral.
 */
const SEED_X = new Float32Array(STREAKS);
const SEED_Y = new Float32Array(STREAKS);
const SEED_Z = new Float32Array(STREAKS);
for (let i = 0; i < STREAKS; i++) {
	const angle = i * 2.39996;
	const radius = 0.08 + 0.92 * Math.sqrt((i * 0.7548777) % 1);
	SEED_X[i] = Math.cos(angle) * radius;
	SEED_Y[i] = Math.sin(angle) * radius;
	SEED_Z[i] = NEAR + (1 - NEAR) * ((i * 0.5698403) % 1);
}

const paintRim = (ctx: CanvasRenderingContext2D, half: number) => {
	const rim = ctx.createRadialGradient(half, half, half * 0.5, half, half, half * 1.15);
	rim.addColorStop(0, 'rgba(255, 170, 90, 0)');
	rim.addColorStop(1, WARM);
	ctx.fillStyle = rim;
	ctx.fillRect(0, 0, half * 2, half * 2);
};

const paintVignette = (ctx: CanvasRenderingContext2D, half: number) => {
	const vignette = ctx.createRadialGradient(half, half, half * 0.45, half, half, half);
	vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
	vignette.addColorStop(1, 'rgba(0, 0, 0, 0.7)');
	ctx.fillStyle = vignette;
	ctx.fillRect(0, 0, half * 2, half * 2);
};

/**
 * The flight seen from the ship, a starfield in perspective rushing out of the star it heads for. A departure fires the Orion pulses, then
 * jumps; an arrival drops out of warp and the destination grows. The loop only runs for the 3.5 s of a run and then stops: the hours in
 * between show the still frame, which the fixed seed makes identical after a reload.
 */
export class Hyperspace extends CanvasLoop {
	private color = '#ffffff';
	private readonly depths = Float32Array.from(SEED_Z);
	/** Seconds into the run, `PLAY_S` once it ended. */
	private elapsed = PLAY_S;
	private height = 0;
	private kind: 'arrive' | 'depart' | null = null;
	/** Before the first size, a canvas that can't run yet is not a hidden one: the run waits for the observers instead of skipping. */
	private measured = false;
	private onDone: (() => void) | null = null;
	private star: HTMLCanvasElement | null = null;
	private width = 0;

	constructor(canvas: HTMLCanvasElement) {
		super(canvas, 'canvas:hyperspace');
		this.observe();
	}

	/** A hidden, covered or reduced-motion canvas draws the still frame and finishes at once: nobody would see the run. */
	play(kind: 'arrive' | 'depart', color: string, onDone: () => void) {
		this.paint(color);
		this.kind = kind;
		this.elapsed = 0;
		this.onDone = onDone;
		if (prefersReducedMotion.current || (this.measured && !this.shown)) {
			this.end();
			this.redraw();
			return;
		}
		this.update();
	}

	/** The cruise frame: the stars stay where the last run left them, or at their seed after a load. */
	still(color: string) {
		this.paint(color);
		this.redraw();
	}

	protected draw(dt: number): boolean {
		const { ctx, depths, height, width } = this;
		const playing = this.kind !== null;
		if (playing) this.elapsed = Math.min(PLAY_S, this.elapsed + dt);
		const t = this.elapsed;
		const warp = this.warp();
		if (playing) {
			const step = warp * SPEED * dt;
			for (let i = 0; i < STREAKS; i++) {
				const z = depths[i] - step;
				depths[i] = z < NEAR ? z + 1 - NEAR : z;
			}
		}
		const flash = this.flash();
		const bloom = this.bloom();
		const shake = SHAKE_PX * flash;
		const cx = width / 2 + shake * Math.sin(t * 97);
		const cy = height * CENTER_Y + shake * Math.cos(t * 83);
		const focal = 0.22 * Math.hypot(width, height);
		const trail = warp * SPEED * BLUR_S;

		ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
		ctx.clearRect(0, 0, width, height);

		const ahead = Math.max(width, height) * 0.9;
		ctx.globalAlpha = 0.25 + 0.35 * warp;
		ctx.drawImage(HALO.sprite(this.color), cx - ahead / 2, cy - ahead / 2, ahead, ahead);

		ctx.lineCap = 'round';
		for (const band of BANDS) {
			ctx.globalAlpha = band.alpha * (0.55 + 0.45 * warp);
			ctx.strokeStyle = band.color;
			ctx.lineWidth = band.width;
			ctx.beginPath();
			for (let i = 0; i < STREAKS; i++) {
				const z = depths[i];
				if (z < band.from || z >= band.to) continue;
				const x = SEED_X[i] * focal;
				const y = SEED_Y[i] * focal;
				const tail = z + trail;
				ctx.moveTo(cx + x / tail, cy + y / tail);
				ctx.lineTo(cx + x / z, cy + y / z);
			}
			ctx.stroke();
		}

		const size = this.starSize();
		ctx.globalAlpha = 1;
		if (this.star) ctx.drawImage(this.star, cx - size / 2, cy - size / 2, size, size);

		ctx.drawImage(this.sprite('vignette', paintVignette, 256), 0, 0, width, height);
		/** Light adds up instead of painting over: a flash brightens the streaks and the dark between them stays dark. */
		ctx.globalCompositeOperation = 'lighter';
		if (bloom > 0) {
			const glow = Math.max(width, height) * (0.4 + 0.6 * bloom);
			ctx.globalAlpha = 0.85 * bloom;
			ctx.drawImage(BLOOM.sprite('#dce9ff'), cx - glow / 2, cy - glow / 2, glow, glow);
		}
		if (flash > 0) {
			ctx.globalAlpha = 0.5 * flash;
			ctx.drawImage(this.sprite('rim', paintRim, 256), 0, 0, width, height);
		}
		ctx.globalCompositeOperation = 'source-over';
		ctx.globalAlpha = 1;

		if (playing && t >= PLAY_S) this.end();
		return this.kind !== null;
	}

	protected resize(width: number, height: number) {
		this.fit(width, height, 1.5);
		this.width = width;
		this.height = height;
		this.measured = true;
		this.redraw();
	}

	/** The white bloom of the jump into warp, and a softer one when the arrival drops out of it. */
	private bloom(): number {
		if (this.kind === null) return 0;
		const since = this.elapsed - (this.kind === 'depart' ? JUMP.peak : ARRIVE_DROP_S);
		return since < 0 ? 0 : (this.kind === 'depart' ? 1 : 0.6) * Math.exp(-since / BLOOM_FADE_S);
	}

	private end() {
		this.kind = null;
		this.elapsed = PLAY_S;
		const done = this.onDone;
		this.onDone = null;
		done?.();
	}

	/** The warm light of the last Orion pulse, wrapping around the pusher plate from behind the ship. */
	private flash(): number {
		if (this.kind !== 'depart') return 0;
		let flash = 0;
		for (const at of PULSES) if (this.elapsed >= at) flash = Math.max(flash, Math.exp(-(this.elapsed - at) / FLASH_FADE_S));
		return flash;
	}

	private paint(color: string) {
		this.color = color;
		this.star = this.sprite(`star:${color}`, paintStar(color), 128);
	}

	private starSize(): number {
		if (this.kind !== 'arrive' || this.elapsed < ARRIVE_DROP_S) return STAR_SIZE.cruise;
		const grow = (this.elapsed - ARRIVE_DROP_S) / (PLAY_S - ARRIVE_DROP_S);
		return STAR_SIZE.cruise + (STAR_SIZE.arrived - STAR_SIZE.cruise) * easeOut(grow);
	}

	/**
	 * Warp strength from 0 to 1. A departure creeps forward, steps up with each pulse, jumps to 1 between `JUMP.at` and `JUMP.peak` then settles
	 * to cruise; an arrival punches back to 1 by `ARRIVE_DROP_S` then falls to a standstill.
	 */
	private warp(): number {
		const t = this.elapsed;
		if (this.kind === 'depart') {
			const pulsed = 0.04 + PULSE_KICK * PULSES.length;
			if (t < JUMP.at) {
				let warp = 0.04;
				for (const at of PULSES) if (t > at) warp += PULSE_KICK * easeOut(Math.min(1, (t - at) / 0.15));
				return warp;
			}
			if (t < JUMP.peak) return pulsed + (1 - pulsed) * ((t - JUMP.at) / (JUMP.peak - JUMP.at)) ** 2;
			return 1 - (1 - STILL_WARP) * easeOut((t - JUMP.peak) / (PLAY_S - JUMP.peak));
		}
		if (this.kind === 'arrive') {
			if (t < ARRIVE_DROP_S) return STILL_WARP + (1 - STILL_WARP) * (t / ARRIVE_DROP_S) ** 2;
			return 1 - easeOut((t - ARRIVE_DROP_S) / (PLAY_S - ARRIVE_DROP_S));
		}
		return STILL_WARP;
	}
}
