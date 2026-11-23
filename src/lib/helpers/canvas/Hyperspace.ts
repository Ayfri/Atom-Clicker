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
/** Seconds of motion a streak shows at full warp, see `trail` in `draw` for slower speeds. */
const BLUR_S = 0.12;
const CENTER_Y = 0.42;
/**
 * Depth over which a star fades in at the far end of the field, so none pops in. Near the camera it stays lit and flies off the edge of
 * the screen: a fade there showed as streaks vanishing right in front of a turned view.
 */
const FADE_FAR = 0.35;
/**
 * The layer behind the streaks: faint points drifting out at `speed` times the streaks' pace, which puts depth behind the field. They
 * spread `spread` times wider so they reach the corners while still far.
 */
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
 * The view turns at most `yaw` and `pitch` radians toward the cursor, or with a drag on a touch screen, and eases toward that at `ease` per
 * second. It also slides `sway` field units sideways with the turn, so near stars shift more than far ones and the field reads in 3D.
 */
const LOOK = { ease: 4, pitch: 0.28, sway: 0.05, yaw: 0.42 } as const;
/**
 * Depth a star wraps back to the far end at, in units of the field depth: that close it is past the edge of a turned view on screens up to
 * about 2.5:1, a wider one can see the last stars of a turn wrap at its side.
 */
const NEAR = 0.02;
const PLAY_S = 3.5;
/** The Orion drive pushes with nuclear charges behind its plate: each one flashes from behind the ship and kicks the speed up a notch. */
const PULSES = [0.3, 0.75, 1.1, 1.38, 1.6] as const;
const PULSE_KICK = 0.07;
const SHAKE_PX = 5;
const SLICE_COUNT = 16;
/** Field depths per second at full warp: a star crosses the whole field in under half a second. */
const SPEED = 2.2;
const STAR_SIZE = { arrived: 120, cruise: 30 } as const;
const STILL_WARP = 0.18;
/** A cruise surge, played as the flight screen comes up over the Cosmos or leaves it: the warp jumps to `warp` and eases back over `seconds`. */
const SURGE = { seconds: 1.2, warp: 0.75 } as const;
const STREAKS = 420;
/**
 * The looks a streak draws from, with the share of the field each one takes: a tint mixed into its band's color by `mix` and a width
 * factor, so the streaks differ a little in color and thickness. Each look strokes apart, a stroke takes a single color and width.
 */
const VARIANTS = [
	{ mix: 0.45, share: 0.3, tint: '#8fb4ff', width: 0.7 },
	{ mix: 0, share: 0.55, tint: '#ffffff', width: 1 },
	{ mix: 0.35, share: 0.15, tint: '#ffd2a8', width: 1.4 },
] as const;
const WARM = 'rgba(255, 170, 90, 0.6)';

const smoothstep = (t: number) => {
	const x = Math.min(1, Math.max(0, t));
	return x * x * (3 - 2 * x);
};

/** How much of a star at depth `z` shows, from 0 at the far end of the field to 1 past `FADE_FAR`. */
const fadeAt = (z: number) => smoothstep((1 - z) / FADE_FAR);

/** `#rrggbb` colors mixed `t` of the way from `from` to `to`. */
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

/**
 * Seeded mulberry32, so the field is the same on every load. Plain random spreads the stars without the rows and spirals a low-discrepancy
 * sequence draws in a field this sparse.
 */
const random = (() => {
	let state = 0x5eed1e;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
})();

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
/** One stroke per slice and look, see `Hyperspace.bucket`. */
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

/** Where `Hyperspace.project` writes, so a frame projects every star without allocating. */
const AT = { x: 0, y: 0, z: 0 };
/** Points this close to the view plane or behind it are not drawn. */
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
 * The flight seen from the ship, a starfield in perspective rushing out of the star it heads for. A departure fires the Orion pulses, then
 * jumps; an arrival drops out of warp and the destination grows. Between the two the field keeps cruising at `STILL_WARP`, the speed a
 * departure settles to, because a frozen field read as a stuck screen: the loop runs while the flight screen is on screen and stops when
 * it is hidden or covered. Under reduced motion the cruise is a still frame.
 */
export class Hyperspace extends CanvasLoop {
	private readonly abort = new AbortController();
	/** Scratch of `bucket`: the next write position per bucket, each streak's bucket, the sorted streaks and the bucket bounds. */
	private readonly buckets = {
		next: new Uint16Array(BUCKETS + 1),
		of: new Uint16Array(STREAKS),
		order: new Uint16Array(STREAKS),
		starts: new Uint16Array(BUCKETS + 1),
	};
	private color = '#ffffff';
	private cruising = false;
	private readonly depths = Float32Array.from(SEED_Z);
	/** Where a touch drag started, in client px, null without one. */
	private drag: { x: number; y: number } | null = null;
	/** Seconds into the run, `PLAY_S` once it ended. */
	private elapsed = PLAY_S;
	private readonly farDepths = Float32Array.from(FAR_Z);
	private height = 0;
	private kind: 'arrive' | 'depart' | null = null;
	/** The view's turn and the turn it eases toward, see `LOOK`. */
	private readonly look = { goalPitch: 0, goalYaw: 0, pitch: 0, yaw: 0 };
	/** Before the first size, a canvas that can't run yet is not a hidden one: the run waits for the observers instead of skipping. */
	private measured = false;
	private onDone: (() => void) | null = null;
	private star: HTMLCanvasElement | null = null;
	/** Seconds left of the cruise surge, 0 without one. */
	private surgeLeft = 0;
	/** The view's turn of this frame, read by `project`. */
	private readonly turn = { cosPitch: 1, cosYaw: 1, sinPitch: 0, sinYaw: 0, swayX: 0, swayY: 0 };
	private width = 0;

	constructor(canvas: HTMLCanvasElement) {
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

	/** The field between runs, moving on from where the last run left the stars, or from their seed after a load. */
	cruise(color: string) {
		this.paint(color);
		this.cruising = !prefersReducedMotion.current;
		if (this.cruising) this.update();
		this.redraw();
	}

	/** Plays the cruise surge, see `SURGE`. A run in progress keeps its own speed. */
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
		/** The length grows faster than the speed: short dashes at cruise, long streaks only near full warp. */
		const trail = warp * (0.25 + 0.75 * warp) * SPEED * BLUR_S;

		ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
		ctx.clearRect(0, 0, width, height);

		/** The star ahead lies at infinity: only the turn moves it, never the sway. */
		this.project(turn.swayX, turn.swayY, 1e6);
		const starX = cx + (focal * AT.x) / AT.z;
		const starY = cy + (focal * AT.y) / AT.z;
		const ahead = Math.max(width, height) * 0.9;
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

		const size = this.starSize();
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

	/** Turns the view toward `x`, `y`, from -1 to 1 across the canvas. Reduced motion keeps it straight ahead. */
	private aim(x: number, y: number) {
		const reach = prefersReducedMotion.current ? 0 : 1;
		this.look.goalYaw = Math.min(1, Math.max(-1, x)) * LOOK.yaw * reach;
		this.look.goalPitch = Math.min(1, Math.max(-1, y)) * LOOK.pitch * reach;
		this.update();
	}

	/**
	 * Sorts the streaks by slice and look into `order` with a counting sort, `starts[b]` to `starts[b + 1]` being bucket b: one pass instead of
	 * scanning every streak for each of the `BUCKETS` strokes, and no allocation.
	 */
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
		this.star = this.sprite(`star:${color}`, paintStar(color), 128);
	}

	/**
	 * Writes into `AT` the point at `x`, `y` (field units) and depth `z` as the turned view sees it, after the sway: `AT.x / AT.z` and
	 * `AT.y / AT.z` are its screen offsets in focal lengths, `AT.z` its depth along the view.
	 */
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
		if (this.kind !== 'arrive' || this.elapsed < ARRIVE_DROP_S) return STAR_SIZE.cruise;
		const grow = (this.elapsed - ARRIVE_DROP_S) / (PLAY_S - ARRIVE_DROP_S);
		return STAR_SIZE.cruise + (STAR_SIZE.arrived - STAR_SIZE.cruise) * easeOut(grow);
	}

	/**
	 * Warp strength from 0 to 1. A departure creeps forward, steps up with each pulse, jumps to 1 between `JUMP.at` and `JUMP.peak` then settles
	 * to cruise; an arrival punches back to 1 by `ARRIVE_DROP_S` then falls to a standstill. Between runs the cruise speed, raised by a surge.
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
