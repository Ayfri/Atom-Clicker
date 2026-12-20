import { type PerspectiveCamera, Vector3 } from 'three/webgpu';
import { type ChartSpot, type ChartStar, nearestChartStar } from './chartStar.js';
import { projectAhead, type Rect } from './picking.js';
import { STAR_DISTANCE } from './space.js';

/** Screen radius, in CSS px, around a chart star that counts as pointing at it: a fingertip needs more room than a mouse pointer. */
export const CHART_PICK_RADIUS = { mouse: 14, touch: 28 } as const;
/** Seconds the name of a tapped chart star stays up, a finger leaves no hover to end it. */
export const CHART_LABEL_SECONDS = 3;

/**
 * The name of the chart star under the pointer or a tapped finger. A star is a direction, so it never moves with the camera: the sky group
 * follows the camera and a star is `STAR_DISTANCE` from it along its direction.
 */
export class ChartLabels {
	/** The chart star whose name is up, with its screen position in client px: hovered by a mouse or tapped on a touch screen. */
	label = $state.raw<ChartSpot | null>(null);

	readonly #byId: ReadonlyMap<string, ChartStar>;
	readonly #camera: PerspectiveCamera;
	/**
	 * Where the pointer or finger is that raised `label`, how far the star may drift from it, the seconds left and the canvas's place when it
	 * was raised (a mounting transition moves the canvas, so it is read at the event and not cached from the resize). Only read while the label is up.
	 */
	readonly #hold = { radius: 0, rect: { height: 0, left: 0, top: 0, width: 0 }, seconds: 0, x: 0, y: 0 };
	readonly #point = new Vector3();

	constructor(
		readonly stars: readonly ChartStar[],
		camera: PerspectiveCamera,
	) {
		this.#byId = new Map(stars.map(chart => [chart.star.id, chart]));
		this.#camera = camera;
	}

	/** Moves the name with its star while the view turns, and takes it down once the star leaves the pointer or finger, the view or the settled overview. */
	follow(dt: number, active: boolean) {
		if (!this.label) return;
		const hold = this.#hold;
		hold.seconds -= dt;
		const spot = active && hold.seconds > 0 ? this.#spotOf(this.#byId.get(this.label.id)!, hold.rect) : null;
		this.set(spot && Math.hypot(spot.x - hold.x, spot.y - hold.y) <= hold.radius ? spot : null);
	}

	/** Writes only a change, the label follows its star every frame and a pointer move repeats the same spot. */
	set(spot: ChartSpot | null) {
		const shown = this.label;
		if (spot ? shown?.id === spot.id && shown.x === spot.x && shown.y === spot.y : !shown) return;
		this.label = spot;
	}

	/** Puts up the name of the chart star within `radius` px of a point for `seconds`, or takes it down when there is none. Costs nothing between events. */
	show(clientX: number, clientY: number, radius: number, seconds: number, rect: Rect) {
		const spots = this.stars.flatMap(star => this.#spotOf(star, rect) ?? []);
		const spot = nearestChartStar(spots, clientX, clientY, radius);
		if (spot) {
			const { height, left, top, width } = rect;
			Object.assign(this.#hold.rect, { height, left, top, width });
			Object.assign(this.#hold, { radius, seconds, x: clientX, y: clientY });
		}
		this.set(spot);
	}

	/** Where a chart star is on the screen, null behind the camera or past the edge of the view. */
	#spotOf({ direction, star }: ChartStar, rect: Rect): ChartSpot | null {
		const projected = this.#point;
		if (!projectAhead(projected.copy(direction).multiplyScalar(STAR_DISTANCE).add(this.#camera.position), this.#camera, projected)) return null;
		if (Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1) return null;
		return { id: star.id, x: rect.left + ((1 + projected.x) * rect.width) / 2, y: rect.top + ((1 - projected.y) * rect.height) / 2 };
	}
}
