/** Light-years from the camera to the focus at zoom 1: close enough that near stars look bigger and the view reads in depth. */
const CAMERA_DISTANCE = 40;
/** Points closer to the camera than this, in light-years, or behind it are not drawn. */
const NEAR_CLIP = 0.5;
/** Where a point behind the camera lands: far off every edge, so no label, tap or line ever reaches it. */
export const OFF_SCREEN = -1e5;
export const ORIGIN = [0, 0, 0] as const;
/** The pan keeps the selected star at least this far from the sheet and from the edges of the canvas. */
const PAN_MARGIN = 48;
/** The 12 ly ring and its label fit at zoom 1: 12 ly plus a margin for the label on each side. */
const VIEW_RADIUS = 13.5;

/** A perspective camera orbiting `focus` at `distance` light-years, `focal` pixels per unit of view tangent, `focus` drawn at (`cx`, `cy`). */
export interface MapFrame {
	cosTilt: number;
	cosYaw: number;
	cx: number;
	cy: number;
	distance: number;
	focal: number;
	focus: readonly [number, number, number];
	sinTilt: number;
	sinYaw: number;
}

export interface MapView {
	tilt: number;
	yaw: number;
	zoom: number;
}

/** `depth` grows toward the camera, `scale` is pixels per light-year at the point, 0 for a point behind the camera, which lands far off screen. */
export interface Projected {
	depth: number;
	/** The point straight under or over it on the map's plane, level through the focus. */
	footX: number;
	footY: number;
	id: string;
	scale: number;
	x: number;
	y: number;
}

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The shift that brings `value` back into `min`..`max`, 0 inside. */
const shiftInto = (value: number, min: number, max: number) => (value < min ? min - value : value > max ? max - value : 0);

/**
 * The camera of `view` around `focus`: `focal` gives zoom 1 the pixels per light-year that fit `VIEW_RADIUS` at the focus, and the zoom
 * moves the camera closer instead of scaling the picture, so the perspective deepens as the player zooms in. `out` is filled and returned
 * instead of a new object, so a draw loop builds its frame without allocating.
 */
export function mapFrame(
	view: MapView,
	width: number,
	height: number,
	pan: { x: number; y: number },
	focus: readonly [number, number, number] = ORIGIN,
	out: MapFrame = { cosTilt: 0, cosYaw: 0, cx: 0, cy: 0, distance: 0, focal: 0, focus: ORIGIN, sinTilt: 0, sinYaw: 0 },
): MapFrame {
	out.cosTilt = Math.cos(view.tilt);
	out.cosYaw = Math.cos(view.yaw);
	out.cx = width / 2 + pan.x;
	out.cy = height / 2 + pan.y;
	out.distance = CAMERA_DISTANCE / view.zoom;
	out.focal = (Math.min(width, height) / (2 * VIEW_RADIUS)) * CAMERA_DISTANCE;
	out.focus = focus;
	out.sinTilt = Math.sin(view.tilt);
	out.sinYaw = Math.sin(view.yaw);
	return out;
}

/**
 * A point [x, y, z] in light-years, y up (ecliptic north), seen from the camera of `frame`, relative to its focus:
 * xr = x*cos(yaw) - z*sin(yaw)                  across the screen
 * zr = x*sin(yaw) + z*cos(yaw)                  toward the viewer before the tilt
 * down = zr*sin(tilt) - y*cos(tilt)             down the screen
 * depth = zr*cos(tilt) + y*sin(tilt)            toward the camera, draw in ascending depth, far stars first
 * scale = focal / (distance - depth)            pixels per light-year there
 * screen = (cx + xr*scale, cy + down*scale), and the foot is the same for the point at the focus's height, on the map's plane.
 * `out` is filled and returned instead of a new object, so a draw loop projects without allocating.
 */
export function project(
	position: readonly [number, number, number],
	frame: MapFrame,
	id = '',
	out: Projected = { depth: 0, footX: 0, footY: 0, id, scale: 0, x: 0, y: 0 },
): Projected {
	const { cosTilt, cosYaw, cx, cy, distance, focal, focus, sinTilt, sinYaw } = frame;
	const x = position[0] - focus[0];
	const y = position[1] - focus[1];
	const z = position[2] - focus[2];
	const xr = x * cosYaw - z * sinYaw;
	const zr = x * sinYaw + z * cosYaw;
	out.depth = zr * cosTilt + y * sinTilt;
	const ahead = distance - out.depth;
	out.scale = ahead > NEAR_CLIP ? focal / ahead : 0;
	out.x = out.scale === 0 ? OFF_SCREEN : cx + xr * out.scale;
	out.y = out.scale === 0 ? OFF_SCREEN : cy + (zr * sinTilt - y * cosTilt) * out.scale;
	/** The plane is level through the focus, so the foot is the same point at the focus's height. */
	const footAhead = distance - zr * cosTilt;
	const footScale = footAhead > NEAR_CLIP ? focal / footAhead : 0;
	out.footX = footScale === 0 ? OFF_SCREEN : cx + xr * footScale;
	out.footY = footScale === 0 ? OFF_SCREEN : cy + zr * sinTilt * footScale;
	return out;
}

/**
 * The smallest pan that keeps the star `PAN_MARGIN` away from the canvas edges and above the sheet, `{ x: 0, y: 0 }` when it already is.
 * A star-centred pan would drag the ship's star off a phone screen, so the map only moves as far as the selection needs.
 */
export function keepInView(
	position: readonly [number, number, number],
	focus: readonly [number, number, number],
	view: MapView,
	width: number,
	height: number,
	inset: number,
): { x: number; y: number } {
	const at = project(position, mapFrame(view, width, height, { x: 0, y: 0 }, focus));
	if (at.scale === 0) return { x: 0, y: 0 };
	return { x: shiftInto(at.x, PAN_MARGIN, width - PAN_MARGIN), y: shiftInto(at.y, PAN_MARGIN, height - inset - PAN_MARGIN) };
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
