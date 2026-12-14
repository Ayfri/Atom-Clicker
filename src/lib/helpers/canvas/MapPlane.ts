import { equatorial } from '#data/stars.js';
import { type LabelRect, textBox } from '#helpers/canvas/mapLabels.js';
import { type MapFrame, project, type Projected } from '#helpers/canvas/mapProjection.js';
import { TAU } from '#helpers/canvas/nucleus.js';
import { clamp } from '#helpers/math.js';

/** The far sky, like the Cosmos sky: fixed directions spread evenly over the sphere. A screen sees about a fifteenth of it, hence the count. */
const BACKDROP = Array.from({ length: 2400 }, (_, i) => {
	const up = 2 * ((0.5 + i * 0.5698403) % 1) - 1;
	const around = TAU * ((0.5 + i * 0.7548777) % 1);
	const flat = Math.sqrt(1 - up * up);
	return { alpha: 0.15 + 0.5 * ((i * 0.381966) % 1) ** 2, size: 0.5 + ((i * 0.414214) % 1) * 0.9, x: flat * Math.cos(around), y: up, z: flat * Math.sin(around) };
});
const BACKDROP_TINT = '#dfe6ff';
const CIRCLE_STEPS = 72;
/** The galactic core seen from the Sun, laid on the ecliptic plane to orient the map. */
const CORE = (() => {
	const [x, , z] = equatorial(266.40499, -28.93617);
	const length = Math.hypot(x, z);
	return [x / length, z / length] as const;
})();
const CORE_LABEL = 'Galactic core';
const CORE_MARGIN = 4;
/** The core's tick runs from the disc's edge to this share of its radius. */
const CORE_TICK = 1.08;
/** Mirrors the `--color-cosmos-reticle` token: a 2D canvas does not read CSS variables on every draw. */
export const CYAN = '#8ff5ff';
const CYAN_DASH = 'rgba(143, 245, 255, 0.6)';
export const DASH = [4, 4];
/** The blue of the Cosmos orbit lines, so the plane reads as the same space the scene draws. */
const PLANE = 'rgba(111, 140, 255, 0.24)';
/** The plane's disc ends this far past its outermost ring shown. */
const DISC_MARGIN = 0.6;
const PLANE_LABEL = 'rgba(140, 162, 255, 0.75)';
/** The first three always show, a farther one once the view at the focus spans it: the map zooms out to the farthest stars. */
const RINGS = [
	{ label: '4 ly', radius: 4 },
	{ label: '8 ly', radius: 8 },
	{ label: '12 ly', radius: 12 },
	{ label: '25 ly', radius: 25 },
	{ label: '50 ly', radius: 50 },
	{ label: '100 ly', radius: 100 },
] as const;
const ALWAYS_RINGS = 3;
/** Scratch point and position of the plane grid, so a draw allocates nothing. */
const SCRATCH: Projected = { depth: 0, footX: 0, footY: 0, id: '', scale: 0, x: 0, y: 0 };
const SCRATCH_AT: [number, number, number] = [0, 0, 0];
export const SOLID: number[] = [];
const SPOKE = 'rgba(111, 140, 255, 0.1)';
const SPOKES = 12;

/** How many label boxes `MapPlane.draw` fills, at the start of the obstacles it is given: the rings, the galactic core, then the reach. */
export const PLANE_BOXES = RINGS.length + 2;

/** Projects into `SCRATCH` the point of the map's plane at `radius` light-years from the ship's star along the unit direction (`x`, `z`). */
function onPlane(x: number, z: number, radius: number, frame: MapFrame) {
	SCRATCH_AT[0] = frame.focus[0] + x * radius;
	SCRATCH_AT[1] = frame.focus[1];
	SCRATCH_AT[2] = frame.focus[2] + z * radius;
	project(SCRATCH_AT, frame, '', SCRATCH);
}

/** Traces the circle of `radius` light-years around the ship's star, broken where it passes behind the camera. */
function traceCircle(ctx: CanvasRenderingContext2D, radius: number, frame: MapFrame) {
	let drawing = false;
	for (let i = 0; i <= CIRCLE_STEPS; i++) {
		const angle = (i / CIRCLE_STEPS) * TAU;
		onPlane(Math.cos(angle), Math.sin(angle), radius, frame);
		if (SCRATCH.scale === 0) drawing = false;
		else if (drawing) ctx.lineTo(SCRATCH.x, SCRATCH.y);
		else {
			ctx.moveTo(SCRATCH.x, SCRATCH.y);
			drawing = true;
		}
	}
}

/** What the map draws under its stars: the far sky, then the plane through the ship's star with its glow, spokes, rings, galactic core and reach. */
export class MapPlane {
	/** A unit circle the transform squashes into the plane's ellipse, built once in `prepare`. */
	private disc: CanvasGradient | null = null;
	private reachLabel = '';
	private ringFont = '';
	private readonly widths = { core: 0, reach: 0, rings: RINGS.map(() => 0) };

	/** The far sky lies at infinity: only the camera's turn moves it, neither the zoom nor the pan. */
	backdrop(ctx: CanvasRenderingContext2D, { cosTilt, cosYaw, focal, sinTilt, sinYaw }: MapFrame, width: number, height: number) {
		ctx.fillStyle = BACKDROP_TINT;
		for (const { alpha, size, x, y, z } of BACKDROP) {
			const zr = x * sinYaw + z * cosYaw;
			const away = -(zr * cosTilt + y * sinTilt);
			if (away <= 0.05) continue;
			ctx.globalAlpha = alpha;
			ctx.fillRect(width / 2 + ((x * cosYaw - z * sinYaw) * focal) / away, height / 2 + ((zr * sinTilt - y * cosTilt) * focal) / away, size, size);
		}
		ctx.globalAlpha = 1;
	}

	/** Draws the plane centered on the ship's star and writes the boxes of its labels into the first `PLANE_BOXES` of `obstacles`. */
	draw(ctx: CanvasRenderingContext2D, frame: MapFrame, reach: number, obstacles: LabelRect[], width: number, height: number) {
		const { cosYaw, cx, cy, sinYaw } = frame;
		const { widths } = this;
		/** Light-years the view spans from the focus to the nearest canvas edge, at the focus's depth. */
		const seen = ((Math.min(width, height) / 2) * frame.distance) / frame.focal;
		const shown = Math.max(ALWAYS_RINGS, RINGS.filter(({ radius }) => radius <= seen).length);
		const disc = RINGS[shown - 1].radius + DISC_MARGIN;
		/** The glow maps the unit-circle gradient onto the disc by an affine transform, close to the true perspective while the camera stays outside the disc. */
		onPlane(1, 0, disc, frame);
		const acrossX = SCRATCH.x - cx;
		const acrossY = SCRATCH.y - cy;
		const acrossShown = SCRATCH.scale > 0;
		onPlane(0, 1, disc, frame);
		if (this.disc && acrossShown && SCRATCH.scale > 0 && frame.distance > disc) {
			ctx.save();
			ctx.transform(acrossX, acrossY, SCRATCH.x - cx, SCRATCH.y - cy, cx, cy);
			ctx.fillStyle = this.disc;
			ctx.beginPath();
			ctx.arc(0, 0, 1, 0, TAU);
			ctx.fill();
			ctx.restore();
		}

		ctx.strokeStyle = SPOKE;
		ctx.lineWidth = 1;
		ctx.beginPath();
		for (let i = 0; i < SPOKES; i++) {
			const angle = (i / SPOKES) * TAU;
			onPlane(Math.cos(angle), Math.sin(angle), 1, frame);
			if (SCRATCH.scale === 0) continue;
			const fromX = SCRATCH.x;
			const fromY = SCRATCH.y;
			onPlane(Math.cos(angle), Math.sin(angle), disc, frame);
			if (SCRATCH.scale === 0) continue;
			ctx.moveTo(fromX, fromY);
			ctx.lineTo(SCRATCH.x, SCRATCH.y);
		}
		ctx.stroke();

		ctx.strokeStyle = PLANE;
		ctx.beginPath();
		for (const { radius } of RINGS.slice(0, shown)) traceCircle(ctx, radius, frame);
		ctx.stroke();
		ctx.fillStyle = PLANE_LABEL;
		ctx.font = this.ringFont;
		ctx.textAlign = 'center';
		for (let i = 0; i < RINGS.length; i++) {
			const { label, radius } = RINGS[i];
			/** The reach circle is drawn around the ship's star like the rings, so the ring it sits on already carries the reach label. */
			if (i >= shown || radius === reach) {
				textBox(obstacles[i], 0, 0, 0, 'left');
				continue;
			}
			/** On the ring's side nearest the viewer, whatever the turn. */
			onPlane(sinYaw, cosYaw, radius, frame);
			const y = SCRATCH.y + 12;
			ctx.fillText(label, SCRATCH.x, y);
			textBox(obstacles[i], SCRATCH.x, y, widths.rings[i], 'center');
		}

		onPlane(CORE[0], CORE[1], disc, frame);
		const coreX = SCRATCH.x;
		const coreY = SCRATCH.y;
		onPlane(CORE[0], CORE[1], disc * CORE_TICK, frame);
		ctx.strokeStyle = PLANE_LABEL;
		ctx.beginPath();
		ctx.moveTo(coreX, coreY);
		ctx.lineTo(SCRATCH.x, SCRATCH.y);
		ctx.stroke();
		const coreAlign = SCRATCH.x < cx - 4 ? 'right' : SCRATCH.x > cx + 4 ? 'left' : 'center';
		/** The tick can end past the canvas on a portrait phone, so the text slides back until its whole box shows. */
		const coreLead = coreAlign === 'left' ? 0 : coreAlign === 'right' ? widths.core : widths.core / 2;
		const coreTextX = clamp(SCRATCH.x + (SCRATCH.x - coreX) * 0.6, CORE_MARGIN + coreLead, width - CORE_MARGIN - widths.core + coreLead);
		const coreTextY = clamp(SCRATCH.y + (SCRATCH.y - coreY) * 0.6 + 3, CORE_MARGIN + 9, height - CORE_MARGIN - 2);
		ctx.textAlign = coreAlign;
		ctx.fillText(CORE_LABEL, coreTextX, coreTextY);
		textBox(obstacles[RINGS.length], coreTextX, coreTextY, widths.core, coreAlign);

		ctx.setLineDash(DASH);
		ctx.strokeStyle = CYAN_DASH;
		ctx.lineWidth = 1.25;
		ctx.beginPath();
		traceCircle(ctx, reach, frame);
		ctx.stroke();
		ctx.setLineDash(SOLID);
		ctx.fillStyle = CYAN;
		ctx.textAlign = 'left';
		/** Halfway between the viewer's side and the right-hand side of the reach, turned back from the view into the plane. */
		onPlane(Math.SQRT1_2 * (cosYaw + sinYaw), Math.SQRT1_2 * (cosYaw - sinYaw), reach, frame);
		const reachX = SCRATCH.x + 6;
		const reachY = SCRATCH.y + 12;
		ctx.fillText(this.reachLabel, reachX, reachY);
		textBox(obstacles[RINGS.length + 1], reachX, reachY, widths.reach, 'left');
	}

	/** Measures here, not per draw: widths only change with the reach or the font. Leaves the ring font on `ctx`. */
	measure(ctx: CanvasRenderingContext2D, ringFont: string, reachLabel: string) {
		this.reachLabel = reachLabel;
		this.ringFont = ringFont;
		ctx.font = ringFont;
		this.widths.core = ctx.measureText(CORE_LABEL).width;
		this.widths.reach = ctx.measureText(reachLabel).width;
		for (let i = 0; i < RINGS.length; i++) this.widths.rings[i] = ctx.measureText(RINGS[i].label).width;
	}

	prepare(ctx: CanvasRenderingContext2D) {
		if (this.disc) return;
		this.disc = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
		this.disc.addColorStop(0, 'rgba(111, 140, 255, 0.16)');
		this.disc.addColorStop(0.7, 'rgba(111, 140, 255, 0.05)');
		this.disc.addColorStop(1, 'rgba(111, 140, 255, 0)');
	}
}
