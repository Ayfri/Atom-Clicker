import { MathUtils, type PerspectiveCamera, Vector3 } from 'three/webgpu';
import { flightLabel } from '#data/starship.js';
import type { GeneratedBody } from '#data/systems.js';
import type { Body, BodyLook, BodyObject } from '../bodies.js';
import { behindCamera, projectAhead } from '../picking.js';
import { edgeOpacity, edgePoint, groupPoints, type Insets } from './labelClusters.js';
import type { Scanner } from './scanner.js';

/** Gap under a signal sprite where its label hangs, in CSS px. */
const LABEL_GAP = 22;
/** Box of a signal label in CSS px, a little wider than its longest text: placing the labels reads no layout. */
const LABEL_BOX = { height: 32, spacing: 3, width: 112 };
/** Signals closer than this share one label, on the screen and along an edge. */
const CLUSTER_PX = 30;
/** Past this share of the view's half size a signal is off screen and its label becomes an edge marker. */
const EDGE_NDC = 0.92;
/** An edge marker fainter than this takes no taps and leaves the tab order. */
const MIN_TAP = 0.2;
/** A leader starts this far from the sprite's center so it leaves the blink clear, and hides when shorter than the minimum. */
const LEADER_START = 6;
const LEADER_MIN = 8;

/**
 * The signal labels of the HUD. Every label and cluster element starts with an arrow span, which shows only while it is an edge marker.
 * @see labelClusters.ts
 */
export class SignalLabels {
	/** Bodies whose edge marker never fades (the selected one, the trip's destination). Written by the HUD. */
	always: readonly number[] = [];
	/** The dashed leader of each cluster, by cluster number. */
	readonly clusterLines: (SVGLineElement | undefined)[] = [];
	/** The label of each cluster, by cluster number: `place` writes its text, transform and visibility. */
	readonly clusters: (HTMLElement | undefined)[] = [];
	/** Where edge markers may sit, as the distance of their center from each side: the HUD's header and dock take the top and the bottom. */
	readonly insets: Insets = { bottom: 112, left: 64, right: 64, top: 80 };
	/** Signal labels of the HUD by body index: `place` writes their transform after each render. */
	readonly labels = new Map<number, HTMLElement>();
	/** The dashed leader from each signal sprite to its label. */
	readonly lines: (SVGLineElement | undefined)[] = [];
	/** The located member a tap on each cluster flies to, -1 when all are detected. */
	readonly targets: number[] = [];
	/** Trip time in ms of each located signal by body index, null while detected. Written by the HUD. */
	readonly trips: (number | null)[] = [];

	/** Boxes of the labels placed so far this frame, the pool only grows to the number of signals. */
	readonly #boxes: { top: number; x: number }[] = [];
	/** Per signal: the angle in radians between the view direction and the signal. */
	#angles = new Float64Array(0);
	#centerX = 0;
	#centerY = 0;
	#edgeOut = { x: 0, y: 0 };
	#edges = new Uint8Array(0);
	#firsts = new Int32Array(0);
	#groupOf = new Int32Array(0);
	#ids = new Int32Array(0);
	/** Per cluster: members, fastest and slowest trip of the text last written. */
	readonly #written: number[] = [];
	/** Scratch of `place`. */
	readonly #parentSpot = new Vector3();
	#placed = 0;
	#shownClusters = 0;
	readonly #spot = new Vector3();
	#xs = new Float64Array(0);
	#ys = new Float64Array(0);

	/**
	 * Signal buttons follow their sprites. A signal behind the camera or outside the view becomes an edge marker, pinned where the direction
	 * to it leaves the view. Signals within `CLUSTER_PX` of each other, on screen or along an edge, share one label. A label never covers
	 * another one: in index order, which keeps the stack stable as the view turns, it moves down below the labels already placed. A moon's
	 * label hangs on the side of the moon away from its planet and stays out of the planet's disc.
	 */
	place(
		camera: PerspectiveCamera,
		{ height: canvasHeight, width: canvasWidth }: { height: number; width: number },
		bodies: readonly Body<BodyObject>[],
		looks: readonly BodyLook[],
		generated: readonly GeneratedBody[],
		scanner: Pick<Scanner, 'anchorOf' | 'detected' | 'located'>,
	) {
		const { height, spacing, width } = LABEL_BOX;
		const { detected, located } = scanner;
		const halfView = Math.tan(MathUtils.degToRad(camera.fov) / 2);
		const halfDiagonal = Math.atan(Math.hypot(halfView, halfView * camera.aspect));
		this.#centerX = canvasWidth / 2;
		this.#centerY = canvasHeight / 2;
		this.#placed = 0;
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
				this.#xs[count] = ((projected.x + 1) / 2) * canvasWidth;
				this.#ys[count++] = ((1 - projected.y) / 2) * canvasHeight;
				continue;
			}
			/** Behind the camera `projected` still holds the view-space position, and the signal lies the other way round. */
			const dx = ahead ? (projected.x * canvasWidth) / 2 : -projected.x;
			const dy = ahead ? (-projected.y * canvasHeight) / 2 : projected.y;
			edgePoint(dx, dy, canvasWidth, canvasHeight, this.insets, this.#edgeOut);
			this.#xs[count] = this.#edgeOut.x;
			this.#ys[count++] = this.#edgeOut.y;
		}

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
			if (members > 1) {
				this.#cluster(group, edge, sumX / members, sumY / members, members, count, halfDiagonal);
				continue;
			}
			const slot = this.#firsts[group];
			const index = this.#ids[slot];
			const label = this.labels.get(index)!;
			const [x, y] = [this.#xs[slot], this.#ys[slot]];
			const opacity = edge && !this.always.includes(index) ? edgeOpacity(this.#angles[slot], halfDiagonal) : 1;
			const seen = opacity >= MIN_TAP;
			label.style.visibility = seen ? 'visible' : 'hidden';
			label.style.pointerEvents = seen && located.includes(index) ? 'auto' : 'none';
			label.style.opacity = String(opacity);
			this.#arrow(label, edge, x, y);
			if (edge) {
				this.#pin(label, this.lines[index], x, y);
				continue;
			}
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
		for (let group = groups; group < this.#shownClusters; group++) this.#hide(this.clusters[group], this.clusterLines[group]);
		this.#shownClusters = groups;
	}

	/** Points the arrow of an edge marker at its signal, and hides it on a label that hangs under its sprite. */
	#arrow(element: HTMLElement, edge: boolean, x: number, y: number) {
		const arrow = element.firstElementChild as HTMLElement | null;
		if (!arrow) return;
		arrow.hidden = !edge;
		if (edge) arrow.style.transform = `rotate(${Math.atan2(y - this.#centerY, x - this.#centerX)}rad)`;
	}

	/** One label for the `members` signals of a group, at their center, in place of their own labels and leaders. */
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
			const range = located === 0 ? 'Locating' : fastest === slowest ? flightLabel(fastest) : `${flightLabel(fastest)}–${flightLabel(slowest)}`;
			const text = element.lastElementChild;
			if (text) text.textContent = `${members} signals · ${range}`;
		}
		const opacity = edge && !kept ? edgeOpacity(angle, halfDiagonal) : 1;
		const seen = opacity >= MIN_TAP;
		element.style.visibility = seen ? 'visible' : 'hidden';
		element.style.pointerEvents = seen && nearest >= 0 ? 'auto' : 'none';
		element.style.opacity = String(opacity);
		this.#arrow(element, edge, x, y);
		if (edge) this.#pin(element, this.clusterLines[group], x, y);
		else this.#put(element, this.clusterLines[group], x, y, y + LABEL_GAP);
	}

	#fit(size: number) {
		if (this.#ids.length >= size) return;
		const length = Math.max(size, 2 * this.#ids.length);
		this.#angles = new Float64Array(length);
		this.#edges = new Uint8Array(length);
		this.#firsts = new Int32Array(length);
		this.#groupOf = new Int32Array(length);
		this.#ids = new Int32Array(length);
		this.#xs = new Float64Array(length);
		this.#ys = new Float64Array(length);
	}

	/** Hidden labels also leave the tab order and the accessibility tree. */
	#hide(element: HTMLElement | undefined, line: SVGLineElement | undefined) {
		if (element) {
			element.style.visibility = 'hidden';
			element.style.pointerEvents = 'none';
		}
		if (line) line.style.visibility = 'hidden';
	}

	/** Centers an edge marker on (`x`, `y`), with no leader. */
	#pin(element: HTMLElement, line: SVGLineElement | undefined, x: number, y: number) {
		element.style.transform = `translate(calc(${x}px - 50%), ${y - LABEL_BOX.height / 2}px)`;
		if (line) line.style.visibility = 'hidden';
	}

	/** Puts a label at `x` as high as `start` allows without covering the ones before it, with its leader from the sprite at (`x`, `y`). */
	#put(element: HTMLElement, line: SVGLineElement | undefined, x: number, y: number, start: number) {
		const { height, spacing, width } = LABEL_BOX;
		const placed = this.#boxes;
		let top = start;
		for (let moved = true; moved; ) {
			moved = false;
			for (let i = 0; i < this.#placed; i++) {
				if (Math.abs(x - placed[i].x) >= width || Math.abs(top - placed[i].top) >= height) continue;
				top = placed[i].top + height + spacing;
				moved = true;
			}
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
}
