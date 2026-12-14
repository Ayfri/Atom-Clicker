import { MathUtils, type PerspectiveCamera, Vector3 } from 'three/webgpu';
import { flightLabel } from '#data/starship.js';
import type { GeneratedBody } from '#data/systems.js';
import type { Body, BodyLook, BodyObject } from '../bodies.js';
import { behindCamera, projectAhead } from '../picking.js';
import { edgeOpacity, edgePoint, groupPoints, type Insets } from './labelClusters.js';
import type { Scanner } from './scanner.js';

const LABEL_GAP = 22;
/** Box of a signal label in CSS px, a little wider than its longest text: placing the labels reads no layout. */
const LABEL_BOX = { height: 32, spacing: 3, width: 112 };
const CLUSTER_PX = 30;
/** Past this share of the view's half size a signal is off screen and its label becomes an edge marker. */
const EDGE_NDC = 0.92;
/** An edge marker fainter than this takes no taps. */
const MIN_TAP = 0.2;
/** The `data-hint` the signal hints target, given to one shown label at a time. */
const HINT = 'system-signal';
/** A leader starts this far from the sprite's center to leave the blink clear, and hides when shorter than the minimum. */
const LEADER_START = 6;
const LEADER_MIN = 8;

/** A copy of `old` with room for `length` entries, so the points collected before a growth survive it. */
const grown = <T extends Float64Array | Int32Array | Uint8Array>(old: T, length: number): T => {
	const next = new (old.constructor as new (length: number) => T)(length);
	next.set(old);
	return next;
};

interface CanvasSize {
	height: number;
	width: number;
}

interface Box {
	bottom: number;
	left: number;
	right: number;
	top: number;
}

/** What `place` reads of the scene, kept in one reused object so a frame allocates nothing. */
interface Frame {
	bodies: readonly Body<BodyObject>[];
	camera: PerspectiveCamera;
	canvas: CanvasSize;
	generated: readonly GeneratedBody[];
	halfDiagonal: number;
	halfView: number;
	located: readonly number[];
	looks: readonly BodyLook[];
}

/**
 * The signal labels of the HUD, written after each render. Every label and cluster element starts with an arrow span, which shows only
 * while it is an edge marker.
 * @see labelClusters.ts
 */
export class SignalLabels {
	/** Bodies whose edge marker never fades (the selected one, the trip's destination). Written by the HUD. */
	always: readonly number[] = [];
	readonly clusterLines: (SVGLineElement | undefined)[] = [];
	readonly clusters: (HTMLElement | undefined)[] = [];
	/** Distance from each side of the view that edge markers keep clear: the HUD's header and dock take the top and the bottom. */
	readonly insets: Insets = { bottom: 112, left: 64, right: 64, top: 80 };
	readonly labels = new Map<number, HTMLElement>();
	readonly lines: (SVGLineElement | undefined)[] = [];
	/** The HUD's fixed panels in the label layer's px, which every label keeps clear of. Written by the HUD when one resizes. */
	readonly obstacles: Box[] = [];
	/** The located member a tap on each cluster flies to, -1 when all are detected. */
	readonly targets: number[] = [];
	/** Trip time in ms of each located signal by body index, null while detected. Written by the HUD. */
	readonly trips: (number | null)[] = [];

	readonly #boxes: { top: number; x: number }[] = [];
	#angles = new Float64Array(0);
	#centerX = 0;
	#centerY = 0;
	#edgeOut = { x: 0, y: 0 };
	#edges = new Uint8Array(0);
	#firsts = new Int32Array(0);
	readonly #frame = {} as Frame;
	#groupOf = new Int32Array(0);
	/** The label the signal hints point at this frame: the first fully shown tappable one, or while no signal is located yet the first shown one. */
	readonly #hint: { element: HTMLElement | null; locating: boolean } = { element: null, locating: true };
	#hinted: HTMLElement | null = null;
	#ids = new Int32Array(0);
	readonly #written: number[] = [];
	readonly #parentSpot = new Vector3();
	#placed = 0;
	#shownClusters = 0;
	readonly #spot = new Vector3();
	#xs = new Float64Array(0);
	#ys = new Float64Array(0);

	/**
	 * Labels follow their sprites. A signal behind the camera or outside the view becomes an edge marker, pinned where the direction to it
	 * leaves the view. Signals within `CLUSTER_PX` of each other share one label. In index order (stable as the view turns) a label moves
	 * down below the ones already placed, and a moon's label stays out of its planet's disc.
	 */
	place(
		camera: PerspectiveCamera,
		canvas: CanvasSize,
		bodies: readonly Body<BodyObject>[],
		looks: readonly BodyLook[],
		generated: readonly GeneratedBody[],
		scanner: Pick<Scanner, 'anchorOf' | 'detected' | 'located'>,
	) {
		const halfView = Math.tan(MathUtils.degToRad(camera.fov) / 2);
		const halfDiagonal = Math.atan(Math.hypot(halfView, halfView * camera.aspect));
		const frame = this.#frame;
		frame.bodies = bodies;
		frame.camera = camera;
		frame.canvas = canvas;
		frame.generated = generated;
		frame.halfDiagonal = halfDiagonal;
		frame.halfView = halfView;
		frame.located = scanner.located;
		frame.looks = looks;
		this.#centerX = canvas.width / 2;
		this.#centerY = canvas.height / 2;
		this.#placed = 0;
		this.#hint.locating = true;
		for (const index of this.labels.keys()) if (scanner.located.includes(index)) this.#hint.locating = false;
		const count = this.#collect(camera, canvas, scanner);

		const groups = groupPoints(this.#xs, this.#ys, this.#edges, count, CLUSTER_PX, this.#groupOf, this.#firsts);
		for (let group = 0; group < groups; group++) {
			const edge = this.#edges[this.#firsts[group]] === 1;
			let members = 0;
			let sumX = 0;
			let sumY = 0;
			for (let slot = 0; slot < count; slot++) {
				if (this.#groupOf[slot] !== group) continue;
				members++;
				sumX += this.#xs[slot];
				sumY += this.#ys[slot];
			}
			if (members > 1) this.#cluster(group, edge, sumX / members, sumY / members, members, count, halfDiagonal);
			else {
				/** The cluster element of this slot may still show a group from an earlier frame. */
				this.#hide(this.clusters[group], this.clusterLines[group]);
				this.#single(this.#firsts[group], edge);
			}
		}
		for (let group = groups; group < this.#shownClusters; group++) this.#hide(this.clusters[group], this.clusterLines[group]);
		this.#shownClusters = groups;
		const { element } = this.#hint;
		this.#hint.element = null;
		if (element === this.#hinted) return;
		this.#hinted?.removeAttribute('data-hint');
		element?.setAttribute('data-hint', HINT);
		this.#hinted = element;
	}

	#arrow(element: HTMLElement, edge: boolean, x: number, y: number) {
		const arrow = element.firstElementChild as HTMLElement | null;
		if (!arrow) return;
		arrow.hidden = !edge;
		if (edge) arrow.style.transform = `rotate(${Math.atan2(y - this.#centerY, x - this.#centerX)}rad)`;
	}

	#cluster(group: number, edge: boolean, x: number, y: number, members: number, count: number, halfDiagonal: number) {
		let angle = Math.PI;
		let kept = false;
		let located = 0;
		let fastest = Infinity;
		let slowest = 0;
		let nearest = -1;
		let closest = Infinity;
		for (let slot = 0; slot < count; slot++) {
			if (this.#groupOf[slot] !== group) continue;
			const index = this.#ids[slot];
			this.#hide(this.labels.get(index), this.lines[index]);
			angle = Math.min(angle, this.#angles[slot]);
			kept ||= this.always.includes(index);
			const trip = this.trips[index] ?? null;
			if (trip === null) continue;
			located++;
			fastest = Math.min(fastest, trip);
			slowest = Math.max(slowest, trip);
			const gap = Math.hypot(this.#xs[slot] - x, this.#ys[slot] - y);
			if (gap >= closest) continue;
			nearest = index;
			closest = gap;
		}
		this.targets[group] = nearest;
		const element = this.clusters[group];
		if (!element) return;
		if (this.#written[3 * group] !== members || this.#written[3 * group + 1] !== fastest || this.#written[3 * group + 2] !== slowest) {
			this.#written[3 * group] = members;
			this.#written[3 * group + 1] = fastest;
			this.#written[3 * group + 2] = slowest;
			let range = 'Locating';
			if (located > 0) {
				/** Two trip times can differ in ms and still read the same. */
				const [low, high] = [flightLabel(fastest), flightLabel(slowest)];
				range = low === high ? low : `${low}–${high}`;
			}
			const text = element.lastElementChild;
			if (text) text.textContent = `${members} signals · ${range}`;
		}
		this.#show(element, edge && !kept ? edgeOpacity(angle, halfDiagonal) : 1, nearest >= 0, edge, x, y);
		if (edge) this.#pin(element, this.clusterLines[group], x, y);
		else this.#put(element, this.clusterLines[group], x, y, y + LABEL_GAP);
	}

	/** Projects each found signal into the per-slot arrays (screen point, or the edge point of an edge marker), hides the labels of the others, and returns the count. */
	#collect(camera: PerspectiveCamera, { height, width }: CanvasSize, scanner: Pick<Scanner, 'anchorOf' | 'detected' | 'located'>) {
		const { detected, located } = scanner;
		let count = 0;
		for (const [index, label] of this.labels) {
			if (!located.includes(index) && !detected.includes(index)) {
				this.#hide(label, this.lines[index]);
				continue;
			}
			const projected = this.#spot;
			const ahead = !behindCamera(scanner.anchorOf(index), camera, projected);
			this.#fit(count + 1);
			this.#angles[count] = Math.acos(MathUtils.clamp(-projected.z / projected.length(), -1, 1));
			if (ahead) projected.applyMatrix4(camera.projectionMatrix);
			const edge = !ahead || Math.abs(projected.x) > EDGE_NDC || Math.abs(projected.y) > EDGE_NDC;
			this.#ids[count] = index;
			this.#edges[count] = edge ? 1 : 0;
			if (!edge) {
				this.#xs[count] = ((projected.x + 1) / 2) * width;
				this.#ys[count++] = ((1 - projected.y) / 2) * height;
				continue;
			}
			/** Behind the camera `projected` still holds the view-space position, and the signal lies the other way round. */
			const dx = ahead ? (projected.x * width) / 2 : -projected.x;
			const dy = ahead ? (-projected.y * height) / 2 : projected.y;
			edgePoint(dx, dy, width, height, this.insets, this.#edgeOut);
			this.#xs[count] = this.#edgeOut.x;
			this.#ys[count++] = this.#edgeOut.y;
		}
		return count;
	}

	#fit(size: number) {
		if (this.#ids.length >= size) return;
		const length = Math.max(size, 2 * this.#ids.length);
		this.#angles = grown(this.#angles, length);
		this.#edges = grown(this.#edges, length);
		this.#firsts = grown(this.#firsts, length);
		this.#groupOf = grown(this.#groupOf, length);
		this.#ids = grown(this.#ids, length);
		this.#xs = grown(this.#xs, length);
		this.#ys = grown(this.#ys, length);
	}

	/** `visibility: hidden` also takes the label out of the tab order and the accessibility tree. */
	#hide(element: HTMLElement | undefined, line: SVGLineElement | undefined) {
		if (element) {
			element.style.visibility = 'hidden';
			element.style.pointerEvents = 'none';
		}
		if (line) line.style.visibility = 'hidden';
	}

	/** The top of a label box at `x` moved off the HUD's panels: below a panel when it still fits in the view, else above it. */
	#clear(x: number, top: number) {
		const { height, spacing, width } = LABEL_BOX;
		const floor = this.#frame.canvas.height;
		for (let moved = true, passes = 0; moved && passes < 4; passes++) {
			moved = false;
			for (const box of this.obstacles) {
				if (x + width / 2 <= box.left || x - width / 2 >= box.right || top + height <= box.top || top >= box.bottom) continue;
				top = box.bottom + spacing + height <= floor ? box.bottom + spacing : box.top - spacing - height;
				moved = true;
			}
		}
		return top;
	}

	#pin(element: HTMLElement, line: SVGLineElement | undefined, x: number, y: number) {
		element.style.transform = `translate(calc(${x}px - 50%), ${this.#clear(x, y - LABEL_BOX.height / 2)}px)`;
		if (line) line.style.visibility = 'hidden';
	}

	/** Puts a label at `x` as high as `start` allows without covering the ones before it or the HUD, with its leader to the sprite at (`x`, `y`). */
	#put(element: HTMLElement, line: SVGLineElement | undefined, x: number, y: number, start: number) {
		const { height, spacing, width } = LABEL_BOX;
		const placed = this.#boxes;
		let top = start;
		/** Labels only push down and panels may push up, so a few passes settle it. */
		for (let moved = true, passes = 0; moved && passes < 8; passes++) {
			moved = false;
			for (let i = 0; i < this.#placed; i++) {
				if (Math.abs(x - placed[i].x) >= width || Math.abs(top - placed[i].top) >= height) continue;
				top = placed[i].top + height + spacing;
				moved = true;
			}
			const cleared = this.#clear(x, top);
			moved ||= cleared !== top;
			top = cleared;
		}
		const box = (placed[this.#placed++] ??= { top, x });
		box.top = top;
		box.x = x;
		element.style.transform = `translate(calc(${x}px - 50%), ${top}px)`;
		if (!line) return;
		const below = top >= y;
		const from = y + (below ? LEADER_START : -LEADER_START);
		const to = below ? top : top + height;
		line.style.visibility = Math.abs(to - from) < LEADER_MIN ? 'hidden' : 'visible';
		line.setAttribute('x1', String(x));
		line.setAttribute('y1', String(from));
		line.setAttribute('x2', String(x));
		line.setAttribute('y2', String(to));
	}

	#show(element: HTMLElement, opacity: number, tappable: boolean, edge: boolean, x: number, y: number) {
		const seen = opacity >= MIN_TAP;
		element.style.visibility = seen ? 'visible' : 'hidden';
		element.style.pointerEvents = seen && tappable ? 'auto' : 'none';
		element.style.opacity = String(opacity);
		this.#arrow(element, edge, x, y);
		if (seen && opacity === 1 && this.#hint.element === null && (tappable || this.#hint.locating)) this.#hint.element = element;
	}

	/** The label of a lone signal: an edge marker, or hanging under its sprite, below its planet's disc for a moon. */
	#single(slot: number, edge: boolean) {
		const { bodies, camera, canvas, generated, halfDiagonal, halfView, located, looks } = this.#frame;
		const { height: canvasHeight, width: canvasWidth } = canvas;
		const index = this.#ids[slot];
		const label = this.labels.get(index)!;
		const [x, y] = [this.#xs[slot], this.#ys[slot]];
		this.#show(label, edge && !this.always.includes(index) ? edgeOpacity(this.#angles[slot], halfDiagonal) : 1, located.includes(index), edge, x, y);
		if (edge) {
			this.#pin(label, this.lines[index], x, y);
			return;
		}
		const { height, spacing, width } = LABEL_BOX;
		let top = y + LABEL_GAP;
		const parent = generated[index].parent;
		if (parent !== null && bodies[parent].group.visible) {
			const parentPosition = bodies[parent].group.position;
			const spot = this.#parentSpot;
			if (projectAhead(parentPosition, camera, spot)) {
				const parentX = ((spot.x + 1) / 2) * canvasWidth;
				const parentY = ((1 - spot.y) / 2) * canvasHeight;
				const radius = (looks[parent].radius / (parentPosition.distanceTo(camera.position) * halfView)) * (canvasHeight / 2);
				const above = y < parentY;
				if (above) top = y - LABEL_GAP - height;
				const nearestX = MathUtils.clamp(parentX, x - width / 2, x + width / 2);
				const nearestY = MathUtils.clamp(parentY, top, top + height);
				if (Math.hypot(parentX - nearestX, parentY - nearestY) < radius + spacing) top = above ? parentY - radius - spacing - height : parentY + radius + spacing;
			}
		}
		this.#put(label, this.lines[index], x, y, top);
	}
}
