import { MathUtils, type PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { GeneratedBody } from '#data/systems.js';
import type { Body, BodyLook, BodyObject } from '../bodies.js';

/** Gap under a signal sprite where its label hangs, in CSS px. */
const LABEL_GAP = 28;
/** Box of a signal label in CSS px, a little wider than its longest text: placing the labels reads no layout. */
const LABEL_BOX = { height: 44, spacing: 4, width: 124 };

/** The signal labels of the HUD, which follow the signals of the bodies without ever covering each other. */
export class SignalLabels {
	/** Signal labels of the HUD by body index: `place` writes their transform after each render. */
	readonly labels = new Map<number, HTMLElement>();

	/** Boxes of the labels placed so far this frame, the pool only grows to the number of signals. */
	readonly #boxes: { top: number; x: number }[] = [];
	/** Scratch of `place`. */
	readonly #parentSpot = new Vector3();
	readonly #spot = new Vector3();

	/**
	 * Signal buttons follow their sprites, and take no input while their body is off screen. A label never covers another one: in index
	 * order, which keeps the stack stable as the view turns, it moves down below the labels already placed. A moon's label hangs on the side
	 * of the moon away from its planet and stays out of the planet's disc.
	 */
	place(
		camera: PerspectiveCamera,
		{ height: canvasHeight, width: canvasWidth }: { height: number; width: number },
		bodies: readonly Body<BodyObject>[],
		looks: readonly BodyLook[],
		generated: readonly GeneratedBody[],
		signals: readonly number[],
	) {
		const { height, spacing, width } = LABEL_BOX;
		const halfView = Math.tan(MathUtils.degToRad(camera.fov) / 2);
		const placed = this.#boxes;
		let count = 0;
		for (const [index, label] of this.labels) {
			const position = bodies[index].group.position;
			const projected = this.#spot.copy(position).project(camera);
			const shown = signals.includes(index) && projected.z <= 1 && Math.abs(projected.x) < 0.95 && Math.abs(projected.y) < 0.95;
			/** Hidden labels also leave the tab order and the accessibility tree. */
			label.style.visibility = shown ? 'visible' : 'hidden';
			label.style.pointerEvents = shown ? 'auto' : 'none';
			if (!shown) continue;
			const x = ((projected.x + 1) / 2) * canvasWidth;
			const y = ((1 - projected.y) / 2) * canvasHeight;
			let top = y + LABEL_GAP;
			const parent = generated[index].parent;
			if (parent !== null && bodies[parent].group.visible) {
				const parentPosition = bodies[parent].group.position;
				const spot = this.#parentSpot.copy(parentPosition).project(camera);
				const parentX = ((spot.x + 1) / 2) * canvasWidth;
				const parentY = ((1 - spot.y) / 2) * canvasHeight;
				const radius = (looks[parent].radius / (parentPosition.distanceTo(camera.position) * halfView)) * (canvasHeight / 2);
				const above = y < parentY;
				if (above) top = y - LABEL_GAP - height;
				const nearestX = MathUtils.clamp(parentX, x - width / 2, x + width / 2);
				const nearestY = MathUtils.clamp(parentY, top, top + height);
				if (Math.hypot(parentX - nearestX, parentY - nearestY) < radius + spacing) top = above ? parentY - radius - spacing - height : parentY + radius + spacing;
			}
			for (let moved = true; moved; ) {
				moved = false;
				for (let i = 0; i < count; i++) {
					if (Math.abs(x - placed[i].x) >= width || Math.abs(top - placed[i].top) >= height) continue;
					top = placed[i].top + height + spacing;
					moved = true;
				}
			}
			const box = (placed[count++] ??= { top, x });
			box.top = top;
			box.x = x;
			label.style.transform = `translate(calc(${x}px - 50%), ${top}px)`;
		}
	}
}
