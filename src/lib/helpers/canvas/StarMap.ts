import { CanvasLoop, easeOut } from '#helpers/canvas/CanvasLoop.js';
import { type Label, LABEL_GAP, LABEL_HEIGHT, type LabelBounds, type LabelRect, placeLabels, textBox } from '#helpers/canvas/mapLabels.js';
import { CYAN, DASH, MapPlane, PLANE_BOXES, SOLID } from '#helpers/canvas/MapPlane.js';
import { clamp, keepInView, mapFrame, type MapFrame, type MapView, OFF_SCREEN, ORIGIN, pickStar, project, type Projected } from '#helpers/canvas/mapProjection.js';
import { TAU } from '#helpers/canvas/nucleus.js';
import { paintStar } from '#helpers/canvas/starSprite.js';
import { perfTracker } from '#helpers/perf/perfTracker.js';
import { ZoomPull } from '#helpers/zoomPull.js';
import { prefersReducedMotion } from 'svelte/motion';

const CYAN_FAINT = 'rgba(143, 245, 255, 0.55)';
const DEPTH_SIZE = { max: 1.8, min: 0.55 } as const;
const FOOT = 'rgba(140, 162, 255, 0.35)';
const FOOT_RADIUS = 3.5;
const GREY_DOT = 'rgba(200, 214, 255, 0.35)';
const HARSH_LABEL = 'rgba(255, 255, 255, 0.5)';
const HARSH_RING = 'rgba(255, 255, 255, 0.4)';
const LABEL = 'rgba(255, 255, 255, 0.92)';
const LABEL_SHADOW = 'rgba(0, 0, 0, 0.9)';
/**
 * A map opened from the Cosmos starts on the Sun where the scene showed it, this many times closer, and eases out to the player's view:
 * the solar system reads as shrinking into the Sun of the map.
 */
const OPENING = { seconds: 1.1, zoom: 3 } as const;
const PAN_SECONDS = 0.3;
/**
 * The ring of a colony star: a faint track, an arc in the Colonists' color for the share of its bodies surveyed, and a workshop tick per
 * colony piece paid while the colony builds. Its radius grows with the star's depth size, `tick` is the length of a piece tick past it.
 */
const PROGRESS = { arc: '#ff9e7a', radius: 7, tick: 3, track: 'rgba(255, 255, 255, 0.15)', workshop: '#ffd27a' } as const;
/** Radius of the reticle ring and where its ticks end, in pixels. */
const RETICLE = { ring: 14, tick: 8 } as const;
/** Scratch point of the opening's Sun, so a draw projects it without allocating. */
const SCRATCH: Projected = { depth: 0, footX: 0, footY: 0, id: '', scale: 0, x: 0, y: 0 };
/** The selected star wears the reticle ring, wider than the label gap: its label starts this much further out, on every side. */
const SELECTED_GAP = RETICLE.ring - LABEL_GAP.side + 3;
/** A colony star's label clears its progress ring at the largest depth size, ticks included. */
const RING_GAP = Math.ceil(PROGRESS.radius * DEPTH_SIZE.max + PROGRESS.tick) - LABEL_GAP.side + 2;
const STAR_SPRITE_SIZE = { home: 38, lit: 46 } as const;
const STEM = '#8ca2ff';
/** Alpha of each third of a height line, from the star down to the plane. */
const STEM_FADE = [0.45, 0.22, 0.08] as const;
export const TAP_RADIUS = { mouse: 12, touch: 24 } as const;
const TAP_SLOP = { mouse: 4, touch: 8 } as const;
/**
 * The camera's angle above the plane it opens at, `tall` on a portrait phone, closer to top-down: the plane then fills its height instead
 * of a thin band across the middle. A drag goes from straight above to straight below, stopping at `pole` like the Cosmos camera's orbit,
 * so the view never flips upside down.
 */
const TILT = { default: 0.55, pole: Math.PI / 2 - 0.01, tall: 0.9 } as const;
const ZOOM = { max: 4, min: 0.6 } as const;
/**
 * Zoom in asked past `ZOOM.max`, as the natural log of the factor, that calls `onZoomIn` and goes back down into the system: about three
 * wheel notches. A pull stopped for `resetMs` starts over.
 */
const ZOOM_IN_PULL = { amount: 0.45, resetMs: 600 } as const;

export interface MapStar {
	color: string;
	id: string;
	label: string | null;
	look: 'grey' | 'harsh' | 'home' | 'lit';
	/** Light-years, scene frame, y is ecliptic north. */
	position: readonly [number, number, number];
	/** How far the colony at this star has come, null without one. */
	progress: MapProgress | null;
}

export interface MapProgress {
	bodies: number;
	pieces: number;
	settled: boolean;
	surveyed: number;
}

export interface MapState {
	reach: number;
	selected: string | null;
	ship: string;
	stars: readonly MapStar[];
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

/** Touch and pen get the big finger-sized radius and slop, the mouse the precise ones. */
const pointerKind = (event: PointerEvent) => (event.pointerType === 'touch' || event.pointerType === 'pen' ? 'touch' : 'mouse');

/**
 * The star map: the nearby stars in perspective around the ship's star, on a level plane through it that their measured heights stand on.
 * Draws on demand only: a gesture, a changed state, a new inset or a resize ask for one frame, and the loop only runs during the pan tween and the opening zoom.
 */
export class StarMap extends CanvasLoop {
	private readonly abort = new AbortController();
	/** The canvas size, the box the star labels stay inside. */
	private readonly bounds: LabelBounds = { height: 0, width: 0 };
	private dragging = false;
	/** Seconds into the pan tween, `PAN_SECONDS` when settled. */
	private elapsed = PAN_SECONDS;
	/** The ship's star, which the map centers on and turns around. */
	private focus: readonly [number, number, number] = [0, 0, 0];
	/** The first size picks the opening tilt, later ones keep the angle the player dragged to. */
	private framed = false;
	private height = 0;
	private inset = 0;
	private labelFont = '';
	/** One per named star, re-sorted by priority on each draw. */
	private labels: StarLabel[] = [];
	private readonly mapped: MapFrame = { cosTilt: 0, cosYaw: 0, cx: 0, cy: 0, distance: 0, focal: 0, focus: ORIGIN, sinTilt: 0, sinYaw: 0 };
	/** The boxes of the ring, galactic core, reach and route labels, filled by each draw: the star labels keep off them. */
	private readonly obstacles: LabelRect[] = Array.from({ length: PLANE_BOXES + 1 }, () => ({ bottom: 0, left: 0, right: 0, top: 0 }));
	/** Seconds into the opening, `OPENING.seconds` when settled, and where the Sun starts from the canvas center. It adds to the view, so a gesture during it never fights it. */
	private readonly opening = { elapsed: OPENING.seconds as number, x: 0, y: 0 };
	private readonly pan = { x: 0, y: 0 };
	private readonly panFrom = { x: 0, y: 0 };
	private readonly panTo = { x: 0, y: 0 };
	/** A second finger touched during this gesture: it never ends as a tap and the finger left does not rotate. */
	private pinched = false;
	private readonly plane = new MapPlane();
	private readonly pointers = new Map<number, Pointer>();
	/** Zoom in asked past the closest view, see `ZOOM_IN_PULL`. */
	private readonly pull = new ZoomPull(ZOOM_IN_PULL.amount, ZOOM_IN_PULL.resetMs);
	private reachLabel = '';
	private ringFont = '';
	/** The distance from the ship to the selected star, empty without a route. */
	private routeLabel = '';
	/** The width of the route label in the ring font, measured with the font. */
	private routeTextWidth = 0;
	private slots: Slot[] = [];
	private state: MapState = { reach: 0, selected: null, ship: '', stars: [] };
	private readonly view: MapView = { tilt: TILT.default, yaw: 0, zoom: 1 };
	private width = 0;

	/** `onZoomIn` runs when the player keeps zooming in past the closest view, see `ZOOM_IN_PULL`. */
	constructor(
		canvas: HTMLCanvasElement,
		private readonly onSelect: (id: string | null) => void,
		private readonly onZoomIn: () => void,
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

	/** Plays the opening from the Sun at client point `x`, `y`, see `OPENING`. Reduced motion opens on the settled view. */
	openFrom(x: number, y: number) {
		if (prefersReducedMotion.current) return;
		const rect = this.canvas.getBoundingClientRect();
		this.opening.elapsed = 0;
		this.opening.x = x - rect.left - rect.width / 2;
		this.opening.y = y - rect.top - rect.height / 2;
		this.update();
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
				point: { depth: 0, footX: 0, footY: 0, id: star.id, scale: 0, x: 0, y: 0 },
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
			this.focus = from?.position ?? [0, 0, 0];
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
		if (this.opening.elapsed < OPENING.seconds) this.opening.elapsed = Math.min(OPENING.seconds, this.opening.elapsed + dt);
		const frame = this.currentFrame();
		const { sinTilt } = frame;
		this.projectAll(frame);
		slots.sort(byDepth);

		ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
		ctx.clearRect(0, 0, this.width, this.height);
		this.plane.backdrop(ctx, frame, this.width, this.height);
		const { obstacles, routeTextWidth } = this;
		this.plane.draw(ctx, frame, state.reach, state.ship, obstacles, this.width, this.height);

		/**
		 * Only measured stars show their height, a line under every grey dot buried the map. The line fades from the star down to a small
		 * ring on the plane, in `STEM_FADE` steps since a stroke takes a single alpha.
		 */
		ctx.strokeStyle = STEM;
		ctx.lineWidth = 1;
		for (let step = 0; step < STEM_FADE.length; step++) {
			ctx.globalAlpha = STEM_FADE[step];
			ctx.beginPath();
			for (const { point, star } of slots) {
				if (star.look === 'grey' || point.scale === 0 || point.footX === OFF_SCREEN) continue;
				const dropX = point.footX - point.x;
				const dropY = point.footY - point.y;
				ctx.moveTo(point.x + (dropX * step) / STEM_FADE.length, point.y + (dropY * step) / STEM_FADE.length);
				ctx.lineTo(point.x + (dropX * (step + 1)) / STEM_FADE.length, point.y + (dropY * (step + 1)) / STEM_FADE.length);
			}
			ctx.stroke();
		}
		ctx.globalAlpha = 1;
		ctx.strokeStyle = FOOT;
		ctx.beginPath();
		for (const { point, star } of slots) {
			if (star.look === 'grey' || point.footX === OFF_SCREEN) continue;
			ctx.moveTo(point.footX + FOOT_RADIUS, point.footY);
			ctx.ellipse(point.footX, point.footY, FOOT_RADIUS, FOOT_RADIUS * Math.abs(sinTilt), 0, 0, TAU);
		}
		ctx.stroke();

		let selected: Slot | null = null;
		let ship: Projected | null = null;
		/** A star behind the camera has nothing to mark. */
		for (const slot of slots) {
			if (slot.point.scale === 0) continue;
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

		/** Stars nearer the camera than the focus draw bigger and farther ones smaller, within `DEPTH_SIZE`: the main cue that the map is in 3D. */
		const focusScale = frame.focal / frame.distance;
		for (const { point, sprite, star } of slots) {
			if (point.scale === 0) continue;
			const near = clamp(point.scale / focusScale, DEPTH_SIZE.min, DEPTH_SIZE.max);
			if (star.look === 'grey') {
				ctx.fillStyle = GREY_DOT;
				ctx.beginPath();
				ctx.arc(point.x, point.y, 1.4 * near, 0, TAU);
				ctx.fill();
			} else if (star.look === 'harsh') {
				ctx.globalAlpha = 0.6;
				ctx.fillStyle = star.color;
				ctx.beginPath();
				ctx.arc(point.x, point.y, 2 * near, 0, TAU);
				ctx.fill();
				ctx.globalAlpha = 1;
				ctx.strokeStyle = HARSH_RING;
				ctx.beginPath();
				ctx.arc(point.x, point.y, 4.5 * near, 0, TAU);
				ctx.stroke();
			} else if (sprite) {
				const size = STAR_SPRITE_SIZE[star.look] * near;
				ctx.drawImage(sprite, point.x - size / 2, point.y - size / 2, size, size);
			}
			if (star.progress) this.drawProgress(point, star.progress, near);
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
		if (selected && ship && this.routeLabel && Math.hypot(selected.point.x - ship.x, selected.point.y - ship.y) > routeTextWidth + 2 * RETICLE.ring + 16) {
			routeX = (ship.x + selected.point.x) / 2;
			routeY = (ship.y + selected.point.y) / 2 - 9;
			routeWidth = routeTextWidth;
		}
		/** The text is drawn on the middle baseline and `textBox` measures from the alphabetic one, 3 px lower. */
		textBox(obstacles[PLANE_BOXES], routeX, routeY + 3, routeWidth, 'center');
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
		return this.elapsed < PAN_SECONDS || this.opening.elapsed < OPENING.seconds;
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
		this.plane.prepare(this.ctx);
		this.measureLabels();
		this.snapPan(this.goal());
		this.redraw();
	}

	/** The frame around the ship's star, then, during the opening, closer and with the Sun eased in from where the scene showed it. */
	private currentFrame() {
		const frame = mapFrame(this.view, this.width, this.height, this.pan, this.focus, this.mapped);
		const { elapsed, x, y } = this.opening;
		if (elapsed >= OPENING.seconds) return frame;
		const left = 1 - easeOut(elapsed / OPENING.seconds);
		frame.distance /= 1 + (OPENING.zoom - 1) * left;
		project(ORIGIN, frame, '', SCRATCH);
		if (SCRATCH.scale === 0) return frame;
		frame.cx += (this.width / 2 + x - SCRATCH.x) * left;
		frame.cy += (this.height / 2 + y - SCRATCH.y) * left;
		return frame;
	}

	/** The colony's ring around its star, see `PROGRESS`. The arc starts at 12 o'clock and runs clockwise, the piece ticks sit at 12, 3, 6 and 9. */
	private drawProgress({ x, y }: Projected, { bodies, pieces, settled, surveyed }: MapProgress, near: number) {
		const { ctx } = this;
		const radius = PROGRESS.radius * near;
		ctx.lineWidth = 1;
		ctx.strokeStyle = PROGRESS.track;
		ctx.beginPath();
		ctx.arc(x, y, radius, 0, TAU);
		ctx.stroke();
		if (surveyed > 0) {
			ctx.lineWidth = 1.5;
			ctx.strokeStyle = PROGRESS.arc;
			ctx.beginPath();
			ctx.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + (TAU * Math.min(surveyed, bodies)) / bodies);
			ctx.stroke();
		}
		if (settled || pieces === 0) return;
		ctx.lineWidth = 1.5;
		ctx.strokeStyle = PROGRESS.workshop;
		ctx.beginPath();
		for (let piece = 0; piece < Math.min(pieces, 4); piece++) {
			const angle = -Math.PI / 2 + (piece * Math.PI) / 2;
			ctx.moveTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
			ctx.lineTo(x + Math.cos(angle) * (radius + PROGRESS.tick), y + Math.sin(angle) * (radius + PROGRESS.tick));
		}
		ctx.stroke();
	}

	/** Where the pan rests: the ship's star at the middle, shifted only as far as the selected star needs to clear the sheet. */
	private goal() {
		const star = this.state.stars.find(({ id }) => id === this.state.selected);
		return star ? keepInView(star.position, this.focus, this.view, this.width, this.height, this.inset) : { x: 0, y: 0 };
	}

	/** Label widths only change with the stars or the font, so a draw never measures text. Before the first size there is no font to measure with. */
	private measureLabels() {
		if (!this.labelFont) return;
		const { ctx } = this;
		ctx.font = this.labelFont;
		for (const label of this.labels) label.width = ctx.measureText(label.text).width;
		this.plane.measure(ctx, this.ringFont, this.reachLabel);
		this.routeTextWidth = ctx.measureText(this.routeLabel).width;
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
			this.zoomTo((this.view.zoom * Math.hypot(pointer.x - other.x, pointer.y - other.y)) / before, event.timeStamp);
			return;
		}
		pointer.x = event.clientX;
		pointer.y = event.clientY;
		if (this.pinched) return;
		this.dragging ||= Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY) >= TAP_SLOP[pointerKind(event)];
		if (!this.dragging) return;
		this.view.yaw = (this.view.yaw - dx * 0.008) % TAU;
		this.view.tilt = clamp(this.view.tilt + dy * 0.006, -TILT.pole, TILT.pole);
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
		this.zoomTo(this.view.zoom * Math.exp(-event.deltaY * 0.0015), event.timeStamp);
	};

	/** Zooms within `ZOOM`, and adds a zoom in asked past the closest view to the pull toward `onZoomIn`. Anything else starts the pull over. */
	private zoomTo(wanted: number, time: number) {
		this.view.zoom = clamp(wanted, ZOOM.min, ZOOM.max);
		this.redraw();
		const past = Math.log(wanted / this.view.zoom);
		if (this.pull.add(past, time)) this.onZoomIn();
	}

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
			label.gap = label.rank === 0 ? SELECTED_GAP : star.progress ? RING_GAP : 0;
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
