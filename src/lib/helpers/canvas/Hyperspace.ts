import { CanvasLoop, easeOut, RadialGlow } from '#helpers/canvas/CanvasLoop.js';
import { paintStar } from '#helpers/canvas/starSprite.js';
import { clamp, smoothstep } from '#helpers/math.js';
import { createRandom } from '#helpers/random.js';
import { prefersReducedMotion } from 'svelte/motion';

/** The arrival drops out of warp at this second, then the destination star grows while the streaks shrink back to points. */
const ARRIVE_DROP_S = 0.6;
/** Depth bands, far to near: far streaks are dim and blueshifted, near ones bright and thicker, so the field reads in depth. */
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
/** Seconds of motion a streak shows at full warp. */
const BLUR_S = 0.12;
const CENTER_Y = 0.42;
/** Depth over which a star fades in at the far end of the field. It never fades near the camera: that showed as streaks vanishing in front of a turned view. */
const FADE_FAR = 0.35;
/** The layer behind the streaks: faint points drifting at `speed` times their pace, `spread` times wider so they reach the corners while still far. */
const FAR = { alpha: 0.32, color: '#b4c2ea', count: 240, size: 1.3, speed: 0.2, spread: 2.6 } as const;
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
/**
 * The view turns up to `yaw` and `pitch` radians toward the cursor or drag, eased at `ease` per second,
 * with a `sway` slide so near stars shift more.
 */
const LOOK = { ease: 4, pitch: 0.28, sway: 0.05, yaw: 0.42 } as const;
/** Depth a star wraps back to the far end at: that close it is past the edge of a turned view up to about 2.5:1, a wider screen sees the wrap at its side. */
const NEAR = 0.02;
const PLAY_S = 3.5;
/** Each Orion pulse flashes from behind the ship and kicks the speed up a notch. */
const PULSES = [0.3, 0.75, 1.1, 1.38, 1.6] as const;
const PULSE_KICK = 0.07;
const SHAKE_PX = 5;
const SLICE_COUNT = 16;
/** Field depths per second at full warp: a star crosses the whole field in under half a second. */
const SPEED = 2.2;
/**
 * The destination in px: a point at the departure, `near` at the end of the cruise, `arrived` once the arrival run ends. It grows by the same
 * factor for each share of the trip, because a true 1/distance would stay a point until the last minutes.
 */
const STAR_SIZE = { arrived: 480, far: 12, near: 170 } as const;
const STILL_WARP = 0.18;
/** A cruise surge as the flight screen comes up over the Cosmos or leaves it: the warp jumps to `warp` and eases back over `seconds`. */
const SURGE = { seconds: 1.2, warp: 0.75 } as const;
const STREAKS = 420;
/** The looks a streak draws from, each with its share of the field: a tint mixed into its band's color by `mix` and a width factor. Each look strokes apart. */
const VARIANTS = [
	{ mix: 0.45, share: 0.3, tint: '#8fb4ff', width: 0.7 },
	{ mix: 0, share: 0.55, tint: '#ffffff', width: 1 },
	{ mix: 0.35, share: 0.15, tint: '#ffd2a8', width: 1.4 },
] as const;
const WARM = 'rgba(255, 170, 90, 0.6)';

const fadeAt = (z: number) => smoothstep((1 - z) / FADE_FAR);

const mixHex = (from: string, to: string, t: number) => {
	const channel = (offset: number) => Math.round(parseInt(from.slice(offset, offset + 2), 16) * (1 - t) + parseInt(to.slice(offset, offset + 2), 16) * t);
	return `rgb(${channel(1)}, ${channel(3)}, ${channel(5)})`;
};

/** The field cut in depth slices, each with the look of its band and its own fade, see `FADE_FAR`. */
const SLICES = Array.from({ length: SLICE_COUNT }, (_, i) => {
	const from = NEAR + ((1 - NEAR) * i) / SLICE_COUNT;
	const to = NEAR + ((1 - NEAR) * (i + 1)) / SLICE_COUNT;
	const z = (from + to) / 2;
	const band = BANDS.find(band => z >= band.from && z < band.to)!;
	return {
		alpha: band.alpha * fadeAt(z),
		from,
		looks: VARIANTS.map(variant => ({ color: mixHex(band.color, variant.tint, variant.mix), width: band.width * variant.width })),
		to,
	};
});

/** Seeded, so the field is the same on every load. Plain random avoids the rows and spirals a low-discrepancy sequence draws in a field this sparse. */
const random = createRandom(0x5eed1e);

/** Stars on a disc around the centre, each with a length factor and a look from `VARIANTS`. */
const SEED_L = new Float32Array(STREAKS);
const SEED_LOOK = new Uint8Array(STREAKS);
const SEED_X = new Float32Array(STREAKS);
const SEED_Y = new Float32Array(STREAKS);
const SEED_Z = new Float32Array(STREAKS);
for (let i = 0; i < STREAKS; i++) {
	const angle = random() * Math.PI * 2;
	const radius = 0.08 + 0.92 * Math.sqrt(random());
	SEED_X[i] = Math.cos(angle) * radius;
	SEED_Y[i] = Math.sin(angle) * radius;
	SEED_Z[i] = NEAR + (1 - NEAR) * random();
	SEED_L[i] = 0.6 + 0.8 * random();
	let pick = random();
	SEED_LOOK[i] = VARIANTS.findIndex(variant => (pick -= variant.share) < 0);
}
const BUCKETS = SLICE_COUNT * VARIANTS.length;

const FAR_X = new Float32Array(FAR.count);
const FAR_Y = new Float32Array(FAR.count);
const FAR_Z = new Float32Array(FAR.count);
for (let i = 0; i < FAR.count; i++) {
	const angle = random() * Math.PI * 2;
	const radius = FAR.spread * Math.sqrt(random());
	FAR_X[i] = Math.cos(angle) * radius;
	FAR_Y[i] = Math.sin(angle) * radius;
	FAR_Z[i] = NEAR + (1 - NEAR) * random();
}

/** Where `Hyperspace.project` writes, so a frame allocates nothing. */
const AT = { x: 0, y: 0, z: 0 };
const MIN_Z = 0.005;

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
 * The flight seen from the ship: a departure pulses then jumps, an arrival drops out of warp and the destination grows. In between it cruises
 * at `STILL_WARP` (a frozen field read as a stuck screen). The loop stops while hidden or covered, reduced motion cruises as a still frame.
 */
export class Hyperspace extends CanvasLoop {
	private readonly abort = new AbortController();
	/** An arrival run just ended: the star keeps its size while the panel fades over the system. */
	private arrived = false;
	/** Scratch of `bucket`. */
	private readonly buckets = {
		next: new Uint16Array(BUCKETS + 1),
		of: new Uint16Array(STREAKS),
		order: new Uint16Array(STREAKS),
		starts: new Uint16Array(BUCKETS + 1),
	};
	private color = '#ffffff';
	private cruising = false;
	private readonly depths = Float32Array.from(SEED_Z);
	/** Where a touch drag started, in client px. */
	private drag: { x: number; y: number } | null = null;
	/** Seconds into the run, `PLAY_S` once it ended. */
	private elapsed = PLAY_S;
	private readonly farDepths = Float32Array.from(FAR_Z);
	private height = 0;
	private kind: 'arrive' | 'depart' | null = null;
	/** The view's turn and the turn it eases toward. */
	private readonly look = { goalPitch: 0, goalYaw: 0, pitch: 0, yaw: 0 };
	/** Before the first size, a canvas that can't run yet is not a hidden one: the run waits for the observers instead of skipping. */
	private measured = false;
	private onDone: (() => void) | null = null;
	private star: HTMLCanvasElement | null = null;
	private surgeLeft = 0;
	/** The view's turn of this frame, read by `project`. */
	private readonly turn = { cosPitch: 1, cosYaw: 1, sinPitch: 0, sinYaw: 0, swayX: 0, swayY: 0 };
	private width = 0;

	/** `progress` is the share of the trip covered, from 0 to 1, read on each frame. */
	constructor(
		canvas: HTMLCanvasElement,
		private readonly progress: () => number,
	) {
		super(canvas, 'canvas:hyperspace');
		const { signal } = this.abort;
		canvas.addEventListener('pointerdown', this.onDown, { signal });
		canvas.addEventListener('pointermove', this.onMove, { signal });
		for (const type of ['pointercancel', 'pointerleave', 'pointerup'] as const) canvas.addEventListener(type, this.onRelease, { signal });
		this.observe();
	}

	override destroy() {
		this.abort.abort();
		super.destroy();
	}

	/** A hidden, covered or reduced-motion canvas draws the still frame and finishes at once: nobody would see the run. */
	play(kind: 'arrive' | 'depart', color: string, onDone: () => void) {
		this.paint(color);
		this.arrived = false;
		this.cruising = false;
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

	/** The field between runs, moving on from where the last run left the stars. */
	cruise(color: string) {
		this.paint(color);
		this.arrived = false;
		this.cruising = !prefersReducedMotion.current;
		if (this.cruising) this.update();
		this.redraw();
	}

	/** A run in progress keeps its own speed. */
	surge() {
		if (prefersReducedMotion.current) return;
		this.surgeLeft = SURGE.seconds;
		this.update();
	}

	protected draw(dt: number): boolean {
		const { ctx, depths, farDepths, height, width } = this;
		const playing = this.kind !== null;
		if (playing) this.elapsed = Math.min(PLAY_S, this.elapsed + dt);
		this.surgeLeft = Math.max(0, this.surgeLeft - dt);
		const t = this.elapsed;
		const warp = this.warp();
		if (playing || this.cruising || this.surgeLeft > 0) {
			const step = warp * SPEED * dt;
			for (let i = 0; i < STREAKS; i++) {
				const z = depths[i] - step;
				depths[i] = z < NEAR ? z + 1 - NEAR : z;
			}
			for (let i = 0; i < FAR.count; i++) {
				const z = farDepths[i] - step * FAR.speed;
				farDepths[i] = z < NEAR ? z + 1 - NEAR : z;
			}
		}
		const { look, turn } = this;
		const eased = 1 - Math.exp(-dt * LOOK.ease);
		look.yaw += (look.goalYaw - look.yaw) * eased;
		look.pitch += (look.goalPitch - look.pitch) * eased;
		turn.cosYaw = Math.cos(look.yaw);
		turn.sinYaw = Math.sin(look.yaw);
		turn.cosPitch = Math.cos(look.pitch);
		turn.sinPitch = Math.sin(look.pitch);
		turn.swayX = (look.yaw / LOOK.yaw) * LOOK.sway;
		turn.swayY = (look.pitch / LOOK.pitch) * LOOK.sway;

		const flash = this.flash();
		const bloom = this.bloom();
		const shake = SHAKE_PX * flash;
		const cx = width / 2 + shake * Math.sin(t * 97);
		const cy = height * CENTER_Y + shake * Math.cos(t * 83);
		const focal = 0.22 * Math.hypot(width, height);
		/** Grows faster than the speed: short dashes at cruise, long streaks only near full warp. */
		const trail = warp * (0.25 + 0.75 * warp) * SPEED * BLUR_S;

		ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
		ctx.clearRect(0, 0, width, height);

		/** The star ahead lies at infinity: only the turn moves it, never the sway. */
		this.project(turn.swayX, turn.swayY, 1e6);
		const starX = cx + (focal * AT.x) / AT.z;
		const starY = cy + (focal * AT.y) / AT.z;
		const size = this.starSize();
		const ahead = Math.max(width, height) * (0.08 + 0.82 * Math.min(1, size / STAR_SIZE.near));
		ctx.globalAlpha = 0.25 + 0.35 * warp;
		ctx.drawImage(HALO.sprite(this.color), starX - ahead / 2, starY - ahead / 2, ahead, ahead);

		ctx.fillStyle = FAR.color;
		for (let i = 0; i < FAR.count; i++) {
			const z = farDepths[i];
			this.project(FAR_X[i], FAR_Y[i], z);
			if (AT.z < MIN_Z) continue;
			const size = FAR.size * (1.5 - z);
			ctx.globalAlpha = FAR.alpha * fadeAt(z);
			ctx.fillRect(cx + (focal * AT.x) / AT.z - size / 2, cy + (focal * AT.y) / AT.z - size / 2, size, size);
		}

		ctx.lineCap = 'round';
		const { order, starts } = this.bucket();
		for (let s = 0; s < SLICE_COUNT; s++) {
			const slice = SLICES[s];
			ctx.globalAlpha = slice.alpha * (0.55 + 0.45 * warp);
			for (let variant = 0; variant < VARIANTS.length; variant++) {
				const b = s * VARIANTS.length + variant;
				if (starts[b] === starts[b + 1]) continue;
				ctx.strokeStyle = slice.looks[variant].color;
				ctx.lineWidth = slice.looks[variant].width;
				ctx.beginPath();
				for (let k = starts[b]; k < starts[b + 1]; k++) {
					const i = order[k];
					const z = depths[i];
					this.project(SEED_X[i], SEED_Y[i], z + trail * SEED_L[i]);
					if (AT.z < MIN_Z) continue;
					const tailX = cx + (focal * AT.x) / AT.z;
					const tailY = cy + (focal * AT.y) / AT.z;
					this.project(SEED_X[i], SEED_Y[i], z);
					if (AT.z < MIN_Z) continue;
					ctx.moveTo(tailX, tailY);
					ctx.lineTo(cx + (focal * AT.x) / AT.z, cy + (focal * AT.y) / AT.z);
				}
				ctx.stroke();
			}
		}

		ctx.globalAlpha = 1;
		if (this.star) ctx.drawImage(this.star, starX - size / 2, starY - size / 2, size, size);

		ctx.drawImage(this.sprite('vignette', paintVignette, 256), 0, 0, width, height);
		/** Light adds up instead of painting over: a flash brightens the streaks and the dark between them stays dark. */
		ctx.globalCompositeOperation = 'lighter';
		if (bloom > 0) {
			const glow = Math.max(width, height) * (0.4 + 0.6 * bloom);
			ctx.globalAlpha = 0.85 * bloom;
			ctx.drawImage(BLOOM.sprite('#dce9ff'), starX - glow / 2, starY - glow / 2, glow, glow);
		}
		if (flash > 0) {
			ctx.globalAlpha = 0.5 * flash;
			ctx.drawImage(this.sprite('rim', paintRim, 256), 0, 0, width, height);
		}
		ctx.globalCompositeOperation = 'source-over';
		ctx.globalAlpha = 1;

		if (playing && t >= PLAY_S) this.end();
		const turning = Math.abs(look.goalYaw - look.yaw) + Math.abs(look.goalPitch - look.pitch) > 1e-4;
		return this.kind !== null || this.cruising || this.surgeLeft > 0 || turning;
	}

	protected resize(width: number, height: number) {
		this.fit(width, height, 1.5);
		this.width = width;
		this.height = height;
		this.measured = true;
		this.redraw();
	}

	/** The jump into warp blooms white, the arrival's drop out of it softer. */
	private bloom(): number {
		if (this.kind === null) return 0;
		const since = this.elapsed - (this.kind === 'depart' ? JUMP.peak : ARRIVE_DROP_S);
		return since < 0 ? 0 : (this.kind === 'depart' ? 1 : 0.6) * Math.exp(-since / BLOOM_FADE_S);
	}

	private end() {
		this.arrived = this.kind === 'arrive';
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

	/** Turns the view toward `x`, `y`, from -1 to 1 across the canvas. Reduced motion keeps it straight ahead. */
	private aim(x: number, y: number) {
		const reach = prefersReducedMotion.current ? 0 : 1;
		this.look.goalYaw = clamp(x, -1, 1) * LOOK.yaw * reach;
		this.look.goalPitch = clamp(y, -1, 1) * LOOK.pitch * reach;
		this.update();
	}

	/** Counting-sorts the streaks into one stroke per slice and look (`BUCKETS`), without allocating. */
	private bucket() {
		const { next, of, order, starts } = this.buckets;
		starts.fill(0);
		for (let i = 0; i < STREAKS; i++) {
			const slice = Math.min(SLICE_COUNT - 1, Math.floor(((this.depths[i] - NEAR) / (1 - NEAR)) * SLICE_COUNT));
			of[i] = slice * VARIANTS.length + SEED_LOOK[i];
			starts[of[i] + 1]++;
		}
		for (let b = 0; b < BUCKETS; b++) starts[b + 1] += starts[b];
		next.set(starts);
		for (let i = 0; i < STREAKS; i++) order[next[of[i]]++] = i;
		return this.buckets;
	}

	private readonly onDown = (event: PointerEvent) => {
		/** A second finger would restart the drag from its own spot and jump the view. */
		if (event.pointerType === 'mouse' || this.drag) return;
		this.canvas.setPointerCapture(event.pointerId);
		this.drag = { x: event.clientX, y: event.clientY };
	};

	/** A mouse aims where it points, a finger drags the view the way it moves, like turning the head. */
	private readonly onMove = (event: PointerEvent) => {
		if (event.pointerType === 'mouse') this.aim((event.offsetX / this.width) * 2 - 1, (event.offsetY / this.height) * 2 - 1);
		else if (this.drag) this.aim((this.drag.x - event.clientX) / (this.width / 2), (this.drag.y - event.clientY) / (this.height / 2));
	};

	/** The view eases back to the star ahead once the finger lifts or the mouse leaves. */
	private readonly onRelease = (event: PointerEvent) => {
		if (event.pointerType === 'mouse' && event.type !== 'pointerleave') return;
		this.drag = null;
		this.aim(0, 0);
	};

	private paint(color: string) {
		this.color = color;
		this.star = this.sprite(`star:${color}`, paintStar(color), 256);
	}

	/** Writes into `AT` the point `x`, `y` (field units) at depth `z` as the turned view sees it: `AT.x / AT.z` and `AT.y / AT.z` are its screen offsets in focal lengths. */
	private project(x: number, y: number, z: number) {
		const { cosPitch, cosYaw, sinPitch, sinYaw, swayX, swayY } = this.turn;
		const px = x - swayX;
		const py = y - swayY;
		const turnedZ = px * sinYaw + z * cosYaw;
		AT.x = px * cosYaw - z * sinYaw;
		AT.y = py * cosPitch - turnedZ * sinPitch;
		AT.z = py * sinPitch + turnedZ * cosPitch;
	}

	private starSize(): number {
		const { arrived, far, near } = STAR_SIZE;
		if (this.arrived) return arrived;
		if (this.kind !== 'arrive' || this.elapsed < ARRIVE_DROP_S) return far * (near / far) ** this.progress();
		const grow = (this.elapsed - ARRIVE_DROP_S) / (PLAY_S - ARRIVE_DROP_S);
		return near + (arrived - near) * easeOut(grow);
	}

	/**
	 * Warp strength from 0 to 1: a departure creeps, steps up per pulse, jumps between `JUMP.at` and `JUMP.peak` then settles.
	 * An arrival punches back to 1 by `ARRIVE_DROP_S` then falls to a standstill.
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
		return STILL_WARP + (SURGE.warp - STILL_WARP) * (this.surgeLeft / SURGE.seconds) ** 2;
	}
}
