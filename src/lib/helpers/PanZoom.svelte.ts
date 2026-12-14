import { clamp } from '#helpers/math.js';

interface Point {
	x: number;
	y: number;
}

interface PanZoomOptions {
	/** Content area that must stay reachable, its edges can't be dragged past the middle of the view. */
	bounds: { maxX: number; maxY: number; minX: number; minY: number };
	/** Content point centered, and zoom used, when attaching and on `recenter()`. */
	home: Point & { zoom: number };
	maxZoom: number;
	minZoom: number;
}

/** Pixels a pointer travels before a press becomes a drag: a tap's jitter stays below it, so it neither swallows the click nor flags `moving`. */
const DRAG_THRESHOLD = 6;

const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Drag, wheel and pinch navigation over a content layer, attached with `{@attach panZoom.attach}`.
 * @example <div style:transform="translate({panZoom.x}px, {panZoom.y}px) scale({panZoom.zoom})">
 */
export class PanZoom {
	/** The observer delivered the view size and `x`/`y` are centered, before that they are 0. */
	measured = $state(false);
	/**
	 * A gesture is moving the view. The content layer takes `will-change: transform` only meanwhile: without it every move
	 * repaints all its children, and kept on it stays rasterized at the zoom it started with, blurry once zoomed in.
	 */
	moving = $state(false);
	x = $state(0);
	y = $state(0);
	zoom = $state(1);

	/** Frame of the running `panTo` slide, 0 when none runs. */
	#slide = 0;
	/** Distance moved by the current gesture, a click ending a real drag is swallowed so it doesn't press what it lands on. */
	#dragDistance = 0;
	#element: HTMLElement | undefined;
	/** The view size from the `ResizeObserver`, a `clientWidth` read forces layout. The view has no padding, so its content box is its client box. */
	#height = 0;
	readonly #options: PanZoomOptions;
	readonly #pointers = new Map<number, Point>();
	/** Wheel zooms have no end event, the gesture ends once the wheel stays still for a moment. */
	#wheelEnd: ReturnType<typeof setTimeout> | undefined;
	#width = 0;

	constructor(options: PanZoomOptions) {
		this.#options = options;
		this.zoom = options.home.zoom;
	}

	/** Centers on `home` at the first size the observer delivers, before the first paint. */
	attach = (element: HTMLElement) => {
		this.#element = element;
		const observer = new ResizeObserver(([entry]) => {
			this.#width = entry.contentRect.width;
			this.#height = entry.contentRect.height;
			if (this.measured) return;

			this.recenter();
			this.measured = true;
		});
		observer.observe(element);
		element.addEventListener('click', this.#onClickCapture, true);
		element.addEventListener('pointerdown', this.#onPointerDown);
		element.addEventListener('wheel', this.#onWheel, { passive: false });
		window.addEventListener('pointermove', this.#onPointerMove);
		window.addEventListener('pointerup', this.#onPointerUp);
		window.addEventListener('pointercancel', this.#onPointerUp);
		return () => {
			observer.disconnect();
			element.removeEventListener('click', this.#onClickCapture, true);
			element.removeEventListener('pointerdown', this.#onPointerDown);
			element.removeEventListener('wheel', this.#onWheel);
			window.removeEventListener('pointermove', this.#onPointerMove);
			window.removeEventListener('pointerup', this.#onPointerUp);
			window.removeEventListener('pointercancel', this.#onPointerUp);
			clearTimeout(this.#wheelEnd);
			this.#stopSlide();
			this.#element = undefined;
			this.measured = false;
		};
	};

	panBy(dx: number, dy: number) {
		this.x += dx;
		this.y += dy;
		this.#clamp();
	}

	/** Slides the view to center the content point (`x`, `y`) with an ease-out, the zoom stays. A gesture cancels the slide, and none starts under a running drag. */
	panTo(x: number, y: number, durationMs: number) {
		this.#stopSlide();
		if (!this.#element || this.#pointers.size) return;
		const from = { x: this.x, y: this.y };
		const to = { x: this.#width / 2 - x * this.zoom, y: this.#height / 2 - y * this.zoom };
		const start = performance.now();
		this.moving = true;
		const step = (now: number) => {
			const t = Math.min(1, (now - start) / durationMs);
			const eased = 1 - (1 - t) ** 3;
			this.x = from.x + (to.x - from.x) * eased;
			this.y = from.y + (to.y - from.y) * eased;
			this.#clamp();
			if (t < 1) this.#slide = requestAnimationFrame(step);
			else this.#stopSlide();
		};
		this.#slide = requestAnimationFrame(step);
	}

	recenter() {
		if (!this.#element) return;
		const { home } = this.#options;
		this.zoom = home.zoom;
		this.x = this.#width / 2 - home.x * home.zoom;
		this.y = this.#height / 2 - home.y * home.zoom;
	}

	/** Zooms by `factor` keeping the view point (`vx`, `vy`) still, pass no point to zoom on the view center. */
	zoomBy(factor: number, vx = this.#width / 2, vy = this.#height / 2) {
		const zoom = clamp(this.zoom * factor, this.#options.minZoom, this.#options.maxZoom);
		const scale = zoom / this.zoom;
		this.x = vx - (vx - this.x) * scale;
		this.y = vy - (vy - this.y) * scale;
		this.zoom = zoom;
		this.#clamp();
	}

	#stopSlide() {
		if (!this.#slide) return;
		cancelAnimationFrame(this.#slide);
		this.#slide = 0;
		this.moving = false;
	}

	#clamp() {
		if (!this.#element) return;
		const { bounds } = this.#options;
		const halfWidth = this.#width / 2;
		const halfHeight = this.#height / 2;
		this.x = clamp(this.x, halfWidth - bounds.maxX * this.zoom, halfWidth - bounds.minX * this.zoom);
		this.y = clamp(this.y, halfHeight - bounds.maxY * this.zoom, halfHeight - bounds.minY * this.zoom);
	}

	#onClickCapture = (event: MouseEvent) => {
		if (this.#dragDistance > DRAG_THRESHOLD) event.stopPropagation();
		this.#dragDistance = 0;
	};

	#onPointerDown = (event: PointerEvent) => {
		if (event.pointerType === 'mouse' && event.button !== 0) return;
		this.#stopSlide();
		if (this.#pointers.size === 0) this.#dragDistance = 0;
		this.#pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
	};

	#onPointerMove = (event: PointerEvent) => {
		const last = this.#pointers.get(event.pointerId);
		if (!last || !this.#element) return;
		const next = { x: event.clientX, y: event.clientY };
		const other = [...this.#pointers].find(([id]) => id !== event.pointerId)?.[1];
		this.#pointers.set(event.pointerId, next);

		if (!other) {
			this.#dragDistance += Math.abs(next.x - last.x) + Math.abs(next.y - last.y);
			if (this.#dragDistance > DRAG_THRESHOLD) this.moving = true;
			this.panBy(next.x - last.x, next.y - last.y);
			return;
		}

		this.moving = true;
		const rect = this.#element.getBoundingClientRect();
		const before = midpoint(last, other);
		const after = midpoint(next, other);
		this.#dragDistance = Infinity;
		this.zoomBy(Math.hypot(next.x - other.x, next.y - other.y) / Math.hypot(last.x - other.x, last.y - other.y), after.x - rect.left, after.y - rect.top);
		this.panBy(after.x - before.x, after.y - before.y);
	};

	#onPointerUp = (event: PointerEvent) => {
		this.#pointers.delete(event.pointerId);
		if (this.#pointers.size === 0) this.moving = false;
	};

	#onWheel = (event: WheelEvent) => {
		if (!this.#element) return;
		event.preventDefault();
		this.#stopSlide();
		this.moving = true;
		clearTimeout(this.#wheelEnd);
		this.#wheelEnd = setTimeout(() => (this.moving = false), 200);
		const rect = this.#element.getBoundingClientRect();
		const delta = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 16 : event.deltaY;
		/** Trackpad pinches arrive as ctrl+wheel with much smaller deltas than a mouse wheel. */
		this.zoomBy(Math.exp(-delta * (event.ctrlKey ? 0.01 : 0.0015)), event.clientX - rect.left, event.clientY - rect.top);
	};
}
