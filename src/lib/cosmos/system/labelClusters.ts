export interface Insets {
	bottom: number;
	left: number;
	right: number;
	top: number;
}

/**
 * Greedy grouping: a point joins the first group whose first point is within `radius` and of the same kind.
 * Fills the caller's `groupOf` and `firsts`, returns the group count.
 */
export function groupPoints(xs: ArrayLike<number>, ys: ArrayLike<number>, kinds: ArrayLike<number>, count: number, radius: number, groupOf: Int32Array, firsts: Int32Array) {
	let groups = 0;
	for (let point = 0; point < count; point++) {
		let group = 0;
		while (group < groups) {
			const first = firsts[group];
			if (kinds[point] === kinds[first] && Math.hypot(xs[point] - xs[first], ys[point] - ys[first]) <= radius) break;
			group++;
		}
		if (group === groups) firsts[groups++] = point;
		groupOf[point] = group;
	}
	return groups;
}

const DEGREES = Math.PI / 180;
/** An edge marker stays fully visible this far (radians) past the corner of the field of view, and is gone at `GONE`. */
const FULL_MARGIN = 15 * DEGREES;
const GONE = 75 * DEGREES;

/** Edge marker opacity from the angle (radians) past the view corner at `halfDiagonal`, gone behind the camera. */
export function edgeOpacity(angle: number, halfDiagonal: number) {
	const full = halfDiagonal + FULL_MARGIN;
	const gone = Math.max(GONE, full + DEGREES);
	return Math.min(1, Math.max(0, (gone - angle) / (gone - full)));
}

/** Where the ray from the view's center along (`dx`, `dy`) leaves the view shrunk by `insets`, written to `out`. No direction points down. */
export function edgePoint(dx: number, dy: number, width: number, height: number, insets: Insets, out: { x: number; y: number }) {
	const [cx, cy] = [width / 2, height / 2];
	const down = dx === 0 && dy === 0 ? 1 : dy;
	let reach = Infinity;
	if (dx > 0) reach = (width - insets.right - cx) / dx;
	else if (dx < 0) reach = (insets.left - cx) / dx;
	if (down > 0) reach = Math.min(reach, (height - insets.bottom - cy) / down);
	else if (down < 0) reach = Math.min(reach, (insets.top - cy) / down);
	out.x = cx + dx * reach;
	out.y = cy + down * reach;
	return out;
}
