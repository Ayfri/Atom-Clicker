import { equatorial } from '#data/stars.js';
import { CanvasLoop, easeOut } from '#helpers/canvas/CanvasLoop.js';
import { TAU } from '#helpers/canvas/nucleus.js';
import { paintStar } from '#helpers/canvas/starSprite.js';
import { perfTracker } from '#helpers/perf/perfTracker.js';
import { prefersReducedMotion } from 'svelte/motion';

/** A sparse random field behind the map, like the Cosmos sky: unit-square spots, a size and a brightness, fixed so every opening matches. */
const BACKDROP = Array.from({ length: 160 }, (_, i) => ({
	alpha: 0.15 + 0.5 * ((i * 0.381966) % 1) ** 2,
	size: 0.5 + ((i * 0.414214) % 1) * 0.9,
	u: (0.5 + i * 0.7548777) % 1,
	v: (0.5 + i * 0.5698403) % 1,
}));
const BACKDROP_TINT = '#dfe6ff';
/** The galactic core seen from the Sun, laid on the ecliptic plane: real star charts point it out, and it orients the map. */
const CORE = (() => {
	const [x, , z] = equatorial(266.40499, -28.93617);
	const length = Math.hypot(x, z);
	return [x / length, z / length] as const;
})();
const CORE_LABEL = 'Galactic core';
/** The label keeps this far from the canvas edges, in pixels. */
const CORE_MARGIN = 4;
/** Mirrors the `--color-cosmos-reticle` token: a 2D canvas does not read CSS variables on every draw. */
const CYAN = '#8ff5ff';
const CYAN_DASH = 'rgba(143, 245, 255, 0.6)';
const CYAN_FAINT = 'rgba(143, 245, 255, 0.55)';
const DASH = [4, 4];
const FOOT = 'rgba(111, 140, 255, 0.55)';
const GREY_DOT = 'rgba(200, 214, 255, 0.35)';
const HARSH_LABEL = 'rgba(255, 255, 255, 0.5)';
const HARSH_RING = 'rgba(255, 255, 255, 0.4)';
const LABEL = 'rgba(255, 255, 255, 0.92)';
/** Clear space around a label and a named star's dot that no other label may enter, in pixels. */
const LABEL_DOT_RADIUS = 5;
const LABEL_GAP = { above: 10, below: 10, side: 8 } as const;
const LABEL_HEIGHT = 13;
const LABEL_PAD = 2;
const LABEL_SHADOW = 'rgba(0, 0, 0, 0.9)';
const LABEL_SPOTS = 4;
/** Scratch rectangles of `clashes`, so a draw places labels without allocating. */
const OTHER_RECT: LabelRect = { bottom: 0, left: 0, right: 0, top: 0 };
const OWN_RECT: LabelRect = { bottom: 0, left: 0, right: 0, top: 0 };
/** The pan keeps the selected star at least this far from the sheet and from the edges of the canvas. */
const PAN_MARGIN = 48;
const PAN_SECONDS = 0.3;
/** The blue of the Cosmos orbit lines (`#6f8cff`), so the plane reads as the same space the scene draws. */
const PLANE = 'rgba(111, 140, 255, 0.24)';
const PLANE_DISC = 12.6;
const PLANE_LABEL = 'rgba(140, 162, 255, 0.75)';
/** Radius of the reticle ring and where its ticks end, in pixels. */
const RETICLE = { ring: 14, tick: 8 } as const;
const RINGS = [
	{ label: '4 ly', radius: 4 },
	{ label: '8 ly', radius: 8 },
	{ label: '12 ly', radius: 12 },
] as const;
/** Scratch point and position of the plane grid, so a draw projects it without allocating. */
const SCRATCH: Projected = { depth: 0, footY: 0, id: '', x: 0, y: 0 };
const SCRATCH_AT: [number, number, number] = [0, 0, 0];
/** The selected star wears the reticle ring, wider than the label gap: its label starts this much further out, on every side. */
const SELECTED_GAP = RETICLE.ring - LABEL_GAP.side + 3;
const SOLID: number[] = [];
const SPOKE = 'rgba(111, 140, 255, 0.1)';
const SPOKES = 12;
const STAR_SPRITE_SIZE = { home: 38, lit: 46 } as const;
const STEM = 'rgba(111, 140, 255, 0.3)';
export const TAP_RADIUS = { mouse: 12, touch: 24 } as const;
const TAP_SLOP = { mouse: 4, touch: 8 } as const;
/** `tall` opens a portrait phone closer to top-down: the plane then fills its height instead of a thin band across the middle. */
const TILT = { default: 0.55, max: 1.4, min: 0.26, tall: 0.9 } as const;
/** The 12 ly ring and its label fit at zoom 1: 12 ly plus a margin for the label on each side. */
const VIEW_RADIUS = 13.5;
const ZOOM = { max: 4, min: 0.6 } as const;

/** A label to place: `x`, `y` and the size are inputs, the rest is filled by `placeLabels`, in place, so a draw loop places without allocating. */
export interface Label {
	/** The anchor side of the text: `left` puts the label right of the star, `right` left of it, `center` below or above. */
	align: 'center' | 'left' | 'right';
	/** Set for a label that is drawn even where it overlaps: the selected star and the ship's. */
	always: boolean;
	/** Pixels added to the side and vertical gaps of every spot, 0 for a normal label. */
	gap: number;
	height: number;
	hidden: boolean;
	/** Where to draw the text, with the text baseline at `middle`. */
	textX: number;
	textY: number;
	width: number;
	/** The projected star. */
	x: number;
	y: number;
}

export interface LabelRect {
	bottom: number;
	left: number;
	right: number;
	top: number;
}

export interface LabelBounds {
	height: number;
	width: number;
}

export interface MapFrame {
	cosTilt: number;
	cosYaw: number;
	cx: number;
	cy: number;
	scale: number;
	sinTilt: number;
	sinYaw: number;
}

export interface MapStar {
	color: string;
	id: string;
	label: string | null;
	look: 'grey' | 'harsh' | 'home' | 'lit';
	/** Light-years, scene frame, y is ecliptic north. */
	position: readonly [number, number, number];
}

export interface MapState {
	reach: number;
	selected: string | null;
	ship: string;
	stars: readonly MapStar[];
}

export interface MapView {
	tilt: number;
	yaw: number;
	zoom: number;
}

export interface Projected {
	depth: number;
	footY: number;
	id: string;
	x: number;
	y: number;
}

interface Pointer {
	startX: number;
	startY: number;
	x: number;
	y: number;
}

interface Slot {
	point: Projected;
	/** The four-ray sprite of a lit star or the Sun, painted once when the stars change. */
	sprite: HTMLCanvasElement | null;
	star: MapStar;
}

interface StarLabel extends Label {
	/** Lower is placed first: the selected star, the ship's, the Sun, the lit stars, then the harsh ones. */
	rank: number;
	slot: Slot;
	text: string;
}

const byDepth = (a: Slot, b: Slot) => a.point.depth - b.point.depth;

const byRank = (a: StarLabel, b: StarLabel) => a.rank - b.rank;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Projects the plane point at `radius` light-years along the unit direction (`x`, `z`) into `SCRATCH`. */
function onPlane(x: number, z: number, radius: number, frame: MapFrame) {
	SCRATCH_AT[0] = x * radius;
	SCRATCH_AT[2] = z * radius;
	project(SCRATCH_AT, frame, '', SCRATCH);
}

/** Touch and pen get the big finger-sized radius and slop, the mouse the precise ones. */
const pointerKind = (event: PointerEvent) => (event.pointerType === 'touch' || event.pointerType === 'pen' ? 'touch' : 'mouse');

/** Spot 0 is right of the star, 1 left, 2 below, 3 above. */
function anchorLabel(label: Label, spot: number) {
	label.textY = label.y;
	if (spot === 0) {
		label.align = 'left';
		label.textX = label.x + LABEL_GAP.side + label.gap;
	} else if (spot === 1) {
		label.align = 'right';
		label.textX = label.x - LABEL_GAP.side - label.gap;
	} else {
		label.align = 'center';
		label.textX = label.x;
		label.textY = spot === 2 ? label.y + LABEL_GAP.below + label.gap + label.height / 2 : label.y - LABEL_GAP.above - label.gap - label.height / 2;
	}
}

/** Whether the label at `index`, anchored, covers another label's dot or a label placed before it (those at lower indexes). */
function clashes(labels: readonly Label[], index: number, bounds: LabelBounds | null, obstacles: readonly LabelRect[]) {
	const rect = labelRect(labels[index], OWN_RECT);
	if (outside(rect, bounds)) return true;
	for (const placed of obstacles) {
		if (rect.left < placed.right + LABEL_PAD && placed.left < rect.right + LABEL_PAD && rect.top < placed.bottom + LABEL_PAD && placed.top < rect.bottom + LABEL_PAD) return true;
	}
	for (let other = 0; other < labels.length; other++) {
		if (other === index) continue;
		const { hidden, x, y } = labels[other];
		const dx = x - clamp(x, rect.left, rect.right);
		const dy = y - clamp(y, rect.top, rect.bottom);
		if (dx * dx + dy * dy < LABEL_DOT_RADIUS * LABEL_DOT_RADIUS) return true;
		if (other > index || hidden) continue;
		const placed = labelRect(labels[other], OTHER_RECT);
		if (rect.left < placed.right + LABEL_PAD && placed.left < rect.right + LABEL_PAD && rect.top < placed.bottom + LABEL_PAD && placed.top < rect.bottom + LABEL_PAD) return true;
	}
	return false;
}

/** Fills `out` with the box of a ring-font text drawn at (`x`, `y`) on the alphabetic baseline. A zero width leaves an empty box far off. */
function textBox(out: LabelRect, x: number, y: number, width: number, align: CanvasTextAlign) {
	out.left = width === 0 ? -1e9 : align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
	out.right = out.left + width;
	out.top = y - 9;
	out.bottom = y + 2;
}

const outside = (rect: LabelRect, bounds: LabelBounds | null) => bounds !== null && (rect.left < 0 || rect.top < 0 || rect.right > bounds.width || rect.bottom > bounds.height);

/** The shift that brings `value` back into `min`..`max`, 0 inside. */
const shiftInto = (value: number, min: number, max: number) => (value < min ? min - value : value > max ? max - value : 0);

/** `out` is filled and returned instead of a new object, so a draw loop builds its frame without allocating. */
export function mapFrame(
	view: MapView,
	width: number,
	height: number,
	pan: { x: number; y: number },
	out: MapFrame = { cosTilt: 0, cosYaw: 0, cx: 0, cy: 0, scale: 0, sinTilt: 0, sinYaw: 0 },
): MapFrame {
	out.cosTilt = Math.cos(view.tilt);
	out.cosYaw = Math.cos(view.yaw);
	out.cx = width / 2 + pan.x;
	out.cy = height / 2 + pan.y;
	out.scale = (view.zoom * Math.min(width, height)) / (2 * VIEW_RADIUS);
	out.sinTilt = Math.sin(view.tilt);
	out.sinYaw = Math.sin(view.yaw);
	return out;
}

/**
 * A point [x, y, z] in light-years, y up (ecliptic north), with s the pixels per light-year (`frame.scale`):
 * xr = x*cos(yaw) - z*sin(yaw)
 * zr = x*sin(yaw) + z*cos(yaw)         zr > 0 is towards the viewer
 * sx = cx + s*xr
 * footY = cy + s*zr*sin(tilt)          the star's foot on the plane
 * sy = footY - s*y*cos(tilt)           height lifts the star off its foot
 * depth = zr*cos(tilt) + y*sin(tilt)   draw in ascending depth, far stars first
 * A ring of radius r around Sol is the ellipse (cx, cy, s*r, s*r*sin(tilt)), the yaw never changes it.
 * `out` is filled and returned instead of a new object, so a draw loop projects without allocating.
 */
export function project(position: readonly [number, number, number], frame: MapFrame, id = '', out: Projected = { depth: 0, footY: 0, id, x: 0, y: 0 }): Projected {
	const [x, y, z] = position;
	const xr = x * frame.cosYaw - z * frame.sinYaw;
	const zr = x * frame.sinYaw + z * frame.cosYaw;
	out.depth = zr * frame.cosTilt + y * frame.sinTilt;
	out.footY = frame.cy + frame.scale * zr * frame.sinTilt;
	out.x = frame.cx + frame.scale * xr;
	out.y = out.footY - frame.scale * y * frame.cosTilt;
	return out;
}

/**
 * The smallest pan that keeps the star `PAN_MARGIN` away from the canvas edges and above the sheet, `{ x: 0, y: 0 }` when it already is.
 * A star-centred pan would drag the Sun off a phone screen, so the map only moves as far as the selection needs.
 */
export function keepInView(position: readonly [number, number, number], view: MapView, width: number, height: number, inset: number): { x: number; y: number } {
	const at = project(position, mapFrame(view, width, height, { x: 0, y: 0 }));
	return { x: shiftInto(at.x, PAN_MARGIN, width - PAN_MARGIN), y: shiftInto(at.y, PAN_MARGIN, height - inset - PAN_MARGIN) };
}

/** The rectangle the label covers, written into `out`. */
export function labelRect(label: Label, out: LabelRect): LabelRect {
	out.left = label.align === 'left' ? label.textX : label.align === 'right' ? label.textX - label.width : label.textX - label.width / 2;
	out.right = out.left + label.width;
	out.top = label.textY - label.height / 2;
	out.bottom = out.top + label.height;
	return out;
}

/**
 * Places each label right of its star, else left, below, then above, taking the first spot that stays inside `bounds` and crosses no
 * obstacle, no label placed before it and no other label's dot. The array is in priority order. A label with no free spot is hidden, unless
 * it is `always`: that one takes its first spot inside `bounds`, or the right-hand spot.
 */
export function placeLabels(labels: readonly Label[], bounds: LabelBounds | null = null, obstacles: readonly LabelRect[] = []) {
	for (let index = 0; index < labels.length; index++) {
		const label = labels[index];
		label.hidden = false;
		let spot = 0;
		for (; spot < LABEL_SPOTS; spot++) {
			anchorLabel(label, spot);
			if (!clashes(labels, index, bounds, obstacles)) break;
		}
		if (spot < LABEL_SPOTS) continue;
		if (!label.always) {
			label.hidden = true;
			continue;
		}
		for (spot = 0; spot < LABEL_SPOTS; spot++) {
			anchorLabel(label, spot);
			if (!outside(labelRect(label, OWN_RECT), bounds)) break;
		}
		if (spot === LABEL_SPOTS) anchorLabel(label, 0);
	}
}

/** The nearest point within `radius`, a tie going to the one nearer the viewer. */
export function pickStar(points: readonly Projected[], x: number, y: number, radius: number): string | null {
	let best: Projected | null = null;
	let bestDistance = radius;
	for (const point of points) {
		const distance = Math.hypot(point.x - x, point.y - y);
		if (distance < bestDistance || (distance === bestDistance && (best === null || point.depth > best.depth))) {
			best = point;
			bestDistance = distance;
		}
	}
	return best?.id ?? null;
}

/**
 * The star map of the shipyard: the stars around the Sun as stems standing on the ecliptic plane, drawn from the view angles.
 * Draws on demand only: a gesture, a changed state, a new inset or a resize ask for one frame, and the loop only runs during the pan tween.
 */
export class StarMap extends CanvasLoop {
	private readonly abort = new AbortController();
	/** The canvas size, the box the star labels stay inside. */
	private readonly bounds: LabelBounds = { height: 0, width: 0 };
	/** The plane's glow, a unit circle squashed into the plane's ellipse by the transform: built once, never in a draw. */
	private disc: CanvasGradient | null = null;
	private dragging = false;
	/** Seconds into the pan tween, `PAN_SECONDS` when settled. */
	private elapsed = PAN_SECONDS;
	/** The first size picks the opening tilt, later ones keep the angle the player dragged to. */
	private framed = false;
	private height = 0;
	private inset = 0;
	private labelFont = '';
	/** One per named star, re-sorted by priority on each draw. */
	private labels: StarLabel[] = [];
	private readonly mapped: MapFrame = { cosTilt: 0, cosYaw: 0, cx: 0, cy: 0, scale: 0, sinTilt: 0, sinYaw: 0 };
	/** The boxes of the ring, galactic core, reach and route labels, filled by each draw: the star labels keep off them. */
	private readonly obstacles: LabelRect[] = Array.from({ length: RINGS.length + 3 }, () => ({ bottom: 0, left: 0, right: 0, top: 0 }));
	private readonly pan = { x: 0, y: 0 };
	private readonly panFrom = { x: 0, y: 0 };
	private readonly panTo = { x: 0, y: 0 };
	/** A second finger touched during this gesture: it never ends as a tap and the finger left does not rotate. */
	private pinched = false;
	private readonly pointers = new Map<number, Pointer>();
	private reachLabel = '';
	private ringFont = '';
	/** The distance from the ship to the selected star, empty without a route. */
	private routeLabel = '';
	private slots: Slot[] = [];
	private state: MapState = { reach: 0, selected: null, ship: '', stars: [] };
	private readonly view: MapView = { tilt: TILT.default, yaw: 0, zoom: 1 };
	private width = 0;
	/** The widths of the fixed labels in the ring font, measured with the font. */
	private readonly widths = { core: 0, reach: 0, rings: RINGS.map(() => 0), route: 0 };

	constructor(
		canvas: HTMLCanvasElement,
		private readonly onSelect: (id: string | null) => void,
	) {
		super(canvas, 'canvas:map');
		const { signal } = this.abort;
		canvas.addEventListener('pointerdown', this.onDown, { signal });
		canvas.addEventListener('pointermove', this.onMove, { signal });
		canvas.addEventListener('pointerup', this.onUp, { signal });
		canvas.addEventListener('pointercancel', this.onCancel, { signal });
		canvas.addEventListener('wheel', this.onWheel, { passive: false, signal });
		this.observe();
	}

	override destroy() {
		this.abort.abort();
		super.destroy();
	}

	/** Pixels of the canvas bottom the sheet covers, 0 on wide screens: the map pans just enough to keep the selected star above it. */
	setInset(bottom: number) {
		if (bottom === this.inset) return;
		this.inset = bottom;
		this.panToGoal();
	}

	setState(state: MapState) {
		const previous = this.state;
		if (state.reach === previous.reach && state.selected === previous.selected && state.ship === previous.ship && state.stars === previous.stars) return;
		this.state = state;
		if (state.stars !== previous.stars) {
			this.slots = state.stars.map(star => ({
				point: { depth: 0, footY: 0, id: star.id, x: 0, y: 0 },
				sprite: star.look === 'home' || star.look === 'lit' ? this.sprite(star.color, paintStar(star.color), 128) : null,
				star,
			}));
			this.labels = [];
			for (const slot of this.slots) {
				if (slot.star.label === null || slot.star.look === 'grey') continue;
				this.labels.push({ align: 'left', always: false, gap: 0, height: LABEL_HEIGHT, hidden: false, rank: 0, slot, text: slot.star.label, textX: 0, textY: 0, width: 0, x: 0, y: 0 });
			}
			this.measureLabels();
		}
		if (state.reach !== previous.reach) {
			this.reachLabel = `reach ${state.reach} ly`;
			this.measureLabels();
		}
		if (state.selected !== previous.selected || state.ship !== previous.ship || state.stars !== previous.stars) {
			const from = state.stars.find(({ id }) => id === state.ship);
			const to = state.stars.find(({ id }) => id === state.selected);
			const route = from && to && from !== to ? `${Math.hypot(to.position[0] - from.position[0], to.position[1] - from.position[1], to.position[2] - from.position[2]).toFixed(1)} ly` : '';
			if (route !== this.routeLabel) {
				this.routeLabel = route;
				this.measureLabels();
			}
		}
		if (state.selected !== previous.selected) this.panToGoal();
		this.redraw();
	}

	protected draw(dt: number): boolean {
		const { ctx, slots, state } = this;
		if (this.elapsed < PAN_SECONDS) {
			this.elapsed = Math.min(PAN_SECONDS, this.elapsed + dt);
			const progress = easeOut(this.elapsed / PAN_SECONDS);
			this.pan.x = this.panFrom.x + (this.panTo.x - this.panFrom.x) * progress;
			this.pan.y = this.panFrom.y + (this.panTo.y - this.panFrom.y) * progress;
		}
		const frame = this.currentFrame();
		const { cx, cy, scale, sinTilt } = frame;
		this.projectAll(frame);
		slots.sort(byDepth);

		ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
		ctx.clearRect(0, 0, this.width, this.height);
		this.drawBackdrop();

		/** The plane's glow: the unit-circle gradient squashed by the transform into the plane's ellipse. */
		if (this.disc) {
			ctx.save();
			ctx.translate(cx, cy);
			ctx.scale(scale * PLANE_DISC, scale * PLANE_DISC * sinTilt);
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
			ctx.moveTo(SCRATCH.x, SCRATCH.y);
			onPlane(Math.cos(angle), Math.sin(angle), PLANE_DISC, frame);
			ctx.lineTo(SCRATCH.x, SCRATCH.y);
		}
		ctx.stroke();

		ctx.strokeStyle = PLANE;
		ctx.beginPath();
		for (const { radius } of RINGS) {
			ctx.moveTo(cx + scale * radius, cy);
			ctx.ellipse(cx, cy, scale * radius, scale * radius * sinTilt, 0, 0, TAU);
		}
		ctx.stroke();
		const { obstacles, widths } = this;
		ctx.fillStyle = PLANE_LABEL;
		ctx.font = this.ringFont;
		ctx.textAlign = 'center';
		for (let i = 0; i < RINGS.length; i++) {
			const { label, radius } = RINGS[i];
			/** The ring the reach sits on already carries the reach label. */
			if (radius === state.reach) {
				textBox(obstacles[i], 0, 0, 0, 'left');
				continue;
			}
			const y = cy + scale * radius * sinTilt + 12;
			ctx.fillText(label, cx, y);
			textBox(obstacles[i], cx, y, widths.rings[i], 'center');
		}

		onPlane(CORE[0], CORE[1], PLANE_DISC, frame);
		const coreX = SCRATCH.x;
		const coreY = SCRATCH.y;
		onPlane(CORE[0], CORE[1], PLANE_DISC + 1, frame);
		ctx.strokeStyle = PLANE_LABEL;
		ctx.beginPath();
		ctx.moveTo(coreX, coreY);
		ctx.lineTo(SCRATCH.x, SCRATCH.y);
		ctx.stroke();
		const coreAlign = SCRATCH.x < cx - 4 ? 'right' : SCRATCH.x > cx + 4 ? 'left' : 'center';
		/** The tick can end past the canvas on a portrait phone, so the text slides back until its whole box shows. */
		const coreLead = coreAlign === 'left' ? 0 : coreAlign === 'right' ? widths.core : widths.core / 2;
		const coreTextX = clamp(SCRATCH.x + (SCRATCH.x - coreX) * 0.6, CORE_MARGIN + coreLead, this.width - CORE_MARGIN - widths.core + coreLead);
		const coreTextY = clamp(SCRATCH.y + (SCRATCH.y - coreY) * 0.6 + 3, CORE_MARGIN + 9, this.height - CORE_MARGIN - 2);
		ctx.textAlign = coreAlign;
		ctx.fillText(CORE_LABEL, coreTextX, coreTextY);
		textBox(obstacles[RINGS.length], coreTextX, coreTextY, widths.core, coreAlign);

		const reach = scale * state.reach;
		ctx.setLineDash(DASH);
		ctx.strokeStyle = CYAN_DASH;
		ctx.lineWidth = 1.25;
		ctx.beginPath();
		ctx.ellipse(cx, cy, reach, reach * sinTilt, 0, 0, TAU);
		ctx.stroke();
		ctx.setLineDash(SOLID);
		ctx.fillStyle = CYAN;
		ctx.textAlign = 'left';
		const reachX = cx + reach * Math.SQRT1_2 + 6;
		const reachY = cy + reach * sinTilt * Math.SQRT1_2 + 12;
		ctx.fillText(this.reachLabel, reachX, reachY);
		textBox(obstacles[RINGS.length + 1], reachX, reachY, widths.reach, 'left');

		ctx.strokeStyle = STEM;
		ctx.lineWidth = 1;
		ctx.beginPath();
		for (const { point } of slots) {
			ctx.moveTo(point.x, point.footY);
			ctx.lineTo(point.x, point.y);
		}
		ctx.stroke();
		ctx.fillStyle = FOOT;
		ctx.beginPath();
		for (const { point } of slots) {
			ctx.moveTo(point.x + 2.5, point.footY);
			ctx.ellipse(point.x, point.footY, 2.5, 2.5 * sinTilt, 0, 0, TAU);
		}
		ctx.fill();

		let selected: Slot | null = null;
		let ship: Projected | null = null;
		for (const slot of slots) {
			if (slot.star.id === state.selected) selected = slot;
			if (slot.star.id === state.ship) ship = slot.point;
		}

		if (selected && ship && selected.point !== ship) {
			const lit = selected.star.look === 'lit';
			ctx.setLineDash(DASH);
			ctx.strokeStyle = lit ? CYAN : HARSH_RING;
			ctx.lineWidth = 1.25;
			ctx.beginPath();
			ctx.moveTo(ship.x, ship.y);
			ctx.lineTo(selected.point.x, selected.point.y);
			ctx.stroke();
			ctx.setLineDash(SOLID);
		}

		for (const { point, sprite, star } of slots) {
			if (star.look === 'grey') {
				ctx.fillStyle = GREY_DOT;
				ctx.beginPath();
				ctx.arc(point.x, point.y, 1.4, 0, TAU);
				ctx.fill();
			} else if (star.look === 'harsh') {
				ctx.globalAlpha = 0.6;
				ctx.fillStyle = star.color;
				ctx.beginPath();
				ctx.arc(point.x, point.y, 2, 0, TAU);
				ctx.fill();
				ctx.globalAlpha = 1;
				ctx.strokeStyle = HARSH_RING;
				ctx.beginPath();
				ctx.arc(point.x, point.y, 4.5, 0, TAU);
				ctx.stroke();
			} else if (sprite) {
				const size = STAR_SPRITE_SIZE[star.look];
				ctx.drawImage(sprite, point.x - size / 2, point.y - size / 2, size, size);
			}
		}

		/** The Cosmos reticle: a ring with four ticks pointing in. */
		if (selected) {
			const { x, y } = selected.point;
			const { ring, tick } = RETICLE;
			ctx.strokeStyle = CYAN_FAINT;
			ctx.lineWidth = 1;
			ctx.beginPath();
			ctx.arc(x, y, ring, 0, TAU);
			ctx.stroke();
			ctx.strokeStyle = CYAN;
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.moveTo(x, y - ring);
			ctx.lineTo(x, y - tick);
			ctx.moveTo(x, y + ring);
			ctx.lineTo(x, y + tick);
			ctx.moveTo(x - ring, y);
			ctx.lineTo(x - tick, y);
			ctx.moveTo(x + ring, y);
			ctx.lineTo(x + tick, y);
			ctx.stroke();
		}
		if (ship) {
			ctx.fillStyle = CYAN;
			ctx.beginPath();
			ctx.moveTo(ship.x, ship.y - 12);
			ctx.lineTo(ship.x - 4, ship.y - 19);
			ctx.lineTo(ship.x + 4, ship.y - 19);
			ctx.fill();
		}

		let routeX = 0;
		let routeY = 0;
		let routeWidth = 0;
		/** A route too short to hold its text between the two stars keeps it in the sheet only: on the line it would cover the reticle. */
		if (selected && ship && this.routeLabel && Math.hypot(selected.point.x - ship.x, selected.point.y - ship.y) > widths.route + 2 * RETICLE.ring + 16) {
			routeX = (ship.x + selected.point.x) / 2;
			routeY = (ship.y + selected.point.y) / 2 - 9;
			routeWidth = widths.route;
		}
		/** The text is drawn on the middle baseline and `textBox` measures from the alphabetic one, 3 px lower. */
		textBox(obstacles[RINGS.length + 2], routeX, routeY + 3, routeWidth, 'center');
		this.placeStarLabels();
		ctx.font = this.labelFont;
		ctx.textBaseline = 'middle';
		ctx.shadowColor = LABEL_SHADOW;
		ctx.shadowBlur = 4;
		for (const { align, hidden, slot, text, textX, textY } of this.labels) {
			if (hidden) continue;
			ctx.fillStyle = slot.star.look === 'harsh' ? HARSH_LABEL : LABEL;
			ctx.textAlign = align;
			ctx.fillText(text, textX, textY);
		}
		if (selected && routeWidth > 0) {
			ctx.font = this.ringFont;
			ctx.fillStyle = selected.star.look === 'lit' ? CYAN : HARSH_LABEL;
			ctx.textAlign = 'center';
			ctx.fillText(this.routeLabel, routeX, routeY);
		}
		ctx.shadowBlur = 0;
		ctx.textBaseline = 'alphabetic';
		return this.elapsed < PAN_SECONDS;
	}

	/** `fit` clears the canvas, and a selected star stays in view in the new size. */
	protected resize(width: number, height: number) {
		this.fit(width, height, 2);
		this.width = this.bounds.width = width;
		this.height = this.bounds.height = height;
		const family = getComputedStyle(this.canvas).fontFamily;
		this.labelFont = `600 12px ${family}`;
		this.ringFont = `500 10px ${family}`;
		if (!this.framed && width > 0 && height > 0) {
			this.framed = true;
			if (height > width * 1.3) this.view.tilt = TILT.tall;
		}
		if (!this.disc) {
			this.disc = this.ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
			this.disc.addColorStop(0, 'rgba(111, 140, 255, 0.16)');
			this.disc.addColorStop(0.7, 'rgba(111, 140, 255, 0.05)');
			this.disc.addColorStop(1, 'rgba(111, 140, 255, 0)');
		}
		this.measureLabels();
		this.snapPan(this.goal());
		this.redraw();
	}

	/** The far field turns with the map: a full turn of the yaw scrolls it one width, the tilt nudges it up and down. */
	private drawBackdrop() {
		const { ctx, height, view, width } = this;
		const shiftU = view.yaw / TAU;
		const shiftV = (view.tilt - TILT.default) * 0.2;
		ctx.fillStyle = BACKDROP_TINT;
		for (const { alpha, size, u, v } of BACKDROP) {
			ctx.globalAlpha = alpha;
			ctx.fillRect((((u - shiftU) % 1) + 1) % 1 * width, (((v + shiftV) % 1) + 1) % 1 * height, size, size);
		}
		ctx.globalAlpha = 1;
	}

	private currentFrame() {
		return mapFrame(this.view, this.width, this.height, this.pan, this.mapped);
	}

	/** Where the pan rests: the Sun at the middle, shifted only as far as the selected star needs to clear the sheet. */
	private goal() {
		const star = this.state.stars.find(({ id }) => id === this.state.selected);
		return star ? keepInView(star.position, this.view, this.width, this.height, this.inset) : { x: 0, y: 0 };
	}

	/** Label widths only change with the stars or the font, so a draw never measures text. Before the first size there is no font to measure with. */
	private measureLabels() {
		if (!this.labelFont) return;
		const { ctx, widths } = this;
		ctx.font = this.labelFont;
		for (const label of this.labels) label.width = ctx.measureText(label.text).width;
		ctx.font = this.ringFont;
		widths.core = ctx.measureText(CORE_LABEL).width;
		widths.reach = ctx.measureText(this.reachLabel).width;
		widths.route = ctx.measureText(this.routeLabel).width;
		for (let i = 0; i < RINGS.length; i++) widths.rings[i] = ctx.measureText(RINGS[i].label).width;
	}

	private readonly onCancel = (event: PointerEvent) => this.release(event.pointerId);

	private readonly onDown = (event: PointerEvent) => {
		if (this.pointers.size === 2) return;
		this.canvas.setPointerCapture(event.pointerId);
		this.pointers.set(event.pointerId, { startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY });
		if (this.pointers.size === 2) this.pinched = true;
	};

	private readonly onMove = (event: PointerEvent) => {
		const pointer = this.pointers.get(event.pointerId);
		if (!pointer) return;
		const dx = event.clientX - pointer.x;
		const dy = event.clientY - pointer.y;
		if (this.pointers.size === 2) {
			let other = pointer;
			for (const [id, candidate] of this.pointers) if (id !== event.pointerId) other = candidate;
			const before = Math.hypot(pointer.x - other.x, pointer.y - other.y);
			pointer.x = event.clientX;
			pointer.y = event.clientY;
			if (before === 0) return;
			this.view.zoom = clamp((this.view.zoom * Math.hypot(pointer.x - other.x, pointer.y - other.y)) / before, ZOOM.min, ZOOM.max);
			this.redraw();
			return;
		}
		pointer.x = event.clientX;
		pointer.y = event.clientY;
		if (this.pinched) return;
		this.dragging ||= Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY) >= TAP_SLOP[pointerKind(event)];
		if (!this.dragging) return;
		this.view.yaw = (this.view.yaw - dx * 0.008) % TAU;
		this.view.tilt = clamp(this.view.tilt + dy * 0.006, TILT.min, TILT.max);
		this.redraw();
	};

	private readonly onUp = (event: PointerEvent) => {
		const tap = this.pointers.has(event.pointerId) && !this.pinched && !this.dragging;
		this.release(event.pointerId);
		if (!tap) return;
		const start = performance.now();
		const rect = this.canvas.getBoundingClientRect();
		this.projectAll(this.currentFrame());
		const pickable: Projected[] = [];
		for (const { point, star } of this.slots) if (star.look !== 'grey') pickable.push(point);
		this.onSelect(pickStar(pickable, event.clientX - rect.left, event.clientY - rect.top, TAP_RADIUS[pointerKind(event)]));
		perfTracker.track('input:map-tap', start);
	};

	private readonly onWheel = (event: WheelEvent) => {
		event.preventDefault();
		this.view.zoom = clamp(this.view.zoom * Math.exp(-event.deltaY * 0.0015), ZOOM.min, ZOOM.max);
		this.redraw();
	};

	/** The tween runs from the current pan: a drag never moves the target, only a selection or an inset change does. */
	private panToGoal() {
		const goal = this.goal();
		if (goal.x === this.panTo.x && goal.y === this.panTo.y) return;
		if (prefersReducedMotion.current) {
			this.snapPan(goal);
			this.redraw();
			return;
		}
		this.panFrom.x = this.pan.x;
		this.panFrom.y = this.pan.y;
		this.panTo.x = goal.x;
		this.panTo.y = goal.y;
		this.elapsed = 0;
		this.update();
	}

	private placeStarLabels() {
		const { selected, ship } = this.state;
		for (const label of this.labels) {
			const { point, star } = label.slot;
			label.x = point.x;
			label.y = point.y;
			label.rank = star.id === selected ? 0 : star.id === ship ? 1 : star.look === 'home' ? 2 : star.look === 'lit' ? 3 : 4;
			label.always = label.rank < 2;
			label.gap = label.rank === 0 ? SELECTED_GAP : 0;
		}
		this.labels.sort(byRank);
		placeLabels(this.labels, this.bounds, this.obstacles);
	}

	private projectAll(frame: MapFrame) {
		for (const { point, star } of this.slots) project(star.position, frame, star.id, point);
	}

	private release(id: number) {
		this.pointers.delete(id);
		if (this.pointers.size > 0) return;
		this.dragging = false;
		this.pinched = false;
	}

	private snapPan(goal: { x: number; y: number }) {
		this.pan.x = this.panTo.x = goal.x;
		this.pan.y = this.panTo.y = goal.y;
		this.elapsed = PAN_SECONDS;
	}
}
