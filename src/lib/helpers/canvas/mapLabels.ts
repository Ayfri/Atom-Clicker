import { clamp } from '#helpers/canvas/mapProjection.js';

/** Clear space around a label and a named star's dot that no other label may enter, in pixels. */
const LABEL_DOT_RADIUS = 5;
export const LABEL_GAP = { above: 10, below: 10, side: 8 } as const;
export const LABEL_HEIGHT = 13;
const LABEL_PAD = 2;
const LABEL_SPOTS = 4;
/** Scratch rectangles of `clashes`, so a draw places labels without allocating. */
const OTHER_RECT: LabelRect = { bottom: 0, left: 0, right: 0, top: 0 };
const OWN_RECT: LabelRect = { bottom: 0, left: 0, right: 0, top: 0 };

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

export interface LabelBounds {
	height: number;
	width: number;
}

export interface LabelRect {
	bottom: number;
	left: number;
	right: number;
	top: number;
}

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
export function textBox(out: LabelRect, x: number, y: number, width: number, align: CanvasTextAlign) {
	out.left = width === 0 ? -1e9 : align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
	out.right = out.left + width;
	out.top = y - 9;
	out.bottom = y + 2;
}

const outside = (rect: LabelRect, bounds: LabelBounds | null) => bounds !== null && (rect.left < 0 || rect.top < 0 || rect.right > bounds.width || rect.bottom > bounds.height);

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
