import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import { STARS_BY_ID } from '#data/stars.js';
import { type Label, labelRect, placeLabels } from '#helpers/canvas/mapLabels.js';
import { keepInView, mapFrame, type MapView, pickStar, project, type Projected } from '#helpers/canvas/mapProjection.js';
import { type MapStar, StarMap, TAP_RADIUS } from '#helpers/canvas/StarMap.js';

const NO_PAN = { x: 0, y: 0 };

const view = (tilt: number, yaw: number): MapView => ({ tilt, yaw, zoom: 1 });

const point = (id: string, x: number, y: number, depth = 0): Projected => ({ depth, footX: x, footY: y, id, scale: 1, x, y });

const label = (x: number, y: number, always = false, gap = 0): Label => ({ align: 'left', always, gap, height: 12, hidden: false, textX: 0, textY: 0, width: 40, x, y });

const SOL = [0, 0, 0] as const;

describe('star map projection', () => {
	test('a point on the plane through the focus is its own foot whatever the view angles', () => {
		const focus = STARS_BY_ID.tau_ceti.position;
		for (const yaw of [0, 1, 2.5, 4]) {
			for (const tilt of [-1.2, 0.3, 0.55, 1.2]) {
				const frame = mapFrame(view(tilt, yaw), 412, 800, { x: 17, y: -9 }, focus);
				for (const angle of [0, 0.7, 2, 3.5, 5.5]) {
					const projected = project([12 * Math.cos(angle), focus[1], 12 * Math.sin(angle)], frame);
					expect(projected.footX).toBeCloseTo(projected.x, 9);
					expect(projected.footY).toBeCloseTo(projected.y, 9);
				}
			}
		}
	});

	test('the focus projects to the centre with depth 0, at the zoom-1 scale that fits the map', () => {
		const focus = STARS_BY_ID.tau_ceti.position;
		const frame = mapFrame(view(0.55, 2.5), 412, 800, { x: 30, y: -20 }, focus);
		const projected = project(focus, frame);
		expect(projected.x).toBeCloseTo(frame.cx, 9);
		expect(projected.y).toBeCloseTo(frame.cy, 9);
		expect(projected.depth).toBeCloseTo(0, 9);
		expect(projected.scale).toBeCloseTo(412 / 27, 9);
	});

	test('a star nearer the camera than the focus draws with more pixels per light-year, and zooming in deepens the gap', () => {
		const ratio = (zoom: number) => {
			const frame = mapFrame({ tilt: 0.55, yaw: 0, zoom }, 412, 800, NO_PAN);
			return project([0, 0, 6], frame).scale / project([0, 0, -6], frame).scale;
		};
		expect(ratio(1)).toBeGreaterThan(1.2);
		expect(ratio(2.5)).toBeGreaterThan(ratio(1));
	});

	test('a point behind the camera has no scale and lands far off screen', () => {
		const frame = mapFrame({ tilt: 0, yaw: 0, zoom: 4 }, 412, 800, NO_PAN);
		const behind = project([0, 0, 30], frame);
		expect(behind.scale).toBe(0);
		expect(behind.x).toBeLessThan(-1000);
		expect(behind.y).toBeLessThan(-1000);
	});

	test('seen from above, height barely lifts a star off its foot', () => {
		const frame = mapFrame(view(1.4, 0.3), 412, 800, NO_PAN);
		const projected = project([3, 3, -2], frame);
		expect(Math.abs(projected.y - projected.footY)).toBeLessThan(projected.scale * 3 * 0.2);
	});
});

describe('keepInView', () => {
	const sheet = 300;
	const free = (angles: MapView, target: readonly [number, number, number], pan = NO_PAN) => project(target, mapFrame(angles, 412, 800, pan));
	const keep = (target: readonly [number, number, number], angles: MapView) => keepInView(target, SOL, angles, 412, 800, sheet);

	test('a star already in the free area leaves the pan at 0', () => {
		for (const angles of [view(0.55, 0), view(0.8, 2), view(1.2, 4)]) {
			expect(keep([0, 0, 0], angles)).toEqual(NO_PAN);
		}
	});

	test('a star under the sheet ends exactly at the margin above it', () => {
		const target = [0, 0, 14] as const;
		const angles = view(0.55, 0);
		expect(free(angles, target).y).toBeGreaterThan(800 - sheet);
		const pan = keep(target, angles);
		expect(pan.x).toBe(0);
		expect(free(angles, target, pan).y).toBeCloseTo(800 - sheet - 48, 9);
	});

	test('a star past the right or the left edge ends at the side margin', () => {
		const angles = view(0.55, 0);
		expect(free(angles, [13, 0, 0]).x).toBeGreaterThan(412 - 48);
		expect(free(angles, [13, 0, 0], keep([13, 0, 0], angles)).x).toBeCloseTo(412 - 48, 9);
		expect(free(angles, [-13, 0, 0], keep([-13, 0, 0], angles)).x).toBeCloseTo(48, 9);
	});

	test('whatever the view, a star ends inside the margins and a star already inside is not moved', () => {
		for (const angles of [view(0.3, 0.5), view(0.8, 2), view(1.4, 3.5)]) {
			for (const id of ['epsilon_indi', 'tau_ceti', 'sirius']) {
				const target = STARS_BY_ID[id].position;
				const pan = keep(target, angles);
				const before = free(angles, target);
				const after = free(angles, target, pan);
				expect(after.x).toBeGreaterThanOrEqual(48 - 1e-9);
				expect(after.x).toBeLessThanOrEqual(412 - 48 + 1e-9);
				expect(after.y).toBeGreaterThanOrEqual(48 - 1e-9);
				expect(after.y).toBeLessThanOrEqual(800 - sheet - 48 + 1e-9);
				expect(pan.x === 0).toBe(before.x >= 48 && before.x <= 412 - 48);
				expect(pan.y === 0).toBe(before.y >= 48 && before.y <= 800 - sheet - 48);
			}
		}
	});
});

describe('placeLabels', () => {
	const overlap = (a: Label, b: Label) => {
		const first = labelRect(a, { bottom: 0, left: 0, right: 0, top: 0 });
		const second = labelRect(b, { bottom: 0, left: 0, right: 0, top: 0 });
		return first.left < second.right && second.left < first.right && first.top < second.bottom && second.top < first.bottom;
	};

	test('a lone star puts its label to the right with a gap of 8 px', () => {
		const lone = label(100, 100);
		placeLabels([lone]);
		expect(lone.hidden).toBe(false);
		expect(lone.align).toBe('left');
		expect(lone.textX).toBe(108);
		expect(lone.textY).toBe(100);
	});

	test('two stars 6 px apart get labels that do not overlap', () => {
		const first = label(100, 100);
		const second = label(106, 100);
		placeLabels([first, second]);
		expect(first.hidden).toBe(false);
		expect(second.hidden).toBe(false);
		expect(overlap(first, second)).toBe(false);
	});

	/** A selected star with a neighbour dot on each of its four spots, and a second star right next to it. */
	const crowd = () => {
		const selected = label(100, 100, true);
		const crowded = label(110, 100);
		return { crowded, labels: [selected, crowded, label(80, 100), label(100, 116), label(100, 84)], selected };
	};

	test('a label with no free spot is hidden while an always label stays on its first spot', () => {
		const { crowded, labels, selected } = crowd();
		placeLabels(labels);
		expect(selected.hidden).toBe(false);
		expect(selected.align).toBe('left');
		expect(selected.textX).toBe(108);
		expect(crowded.hidden).toBe(true);
	});

	test('a hidden label is shown again once there is room', () => {
		const { crowded, labels } = crowd();
		placeLabels(labels);
		expect(crowded.hidden).toBe(true);
		placeLabels([crowded]);
		expect(crowded.hidden).toBe(false);
	});

	test('a label that would leave the canvas on the right takes the left spot', () => {
		const edge = label(190, 100);
		placeLabels([edge], { height: 200, width: 220 });
		expect(edge.hidden).toBe(false);
		expect(edge.align).toBe('right');
		expect(edge.textX).toBe(182);
	});

	test('a label whose right spot crosses an obstacle takes another spot', () => {
		const blocked = label(100, 100);
		placeLabels([blocked], null, [{ bottom: 110, left: 105, right: 150, top: 90 }]);
		expect(blocked.hidden).toBe(false);
		expect(blocked.align).toBe('right');
		expect(blocked.textX).toBe(92);
	});

	test('a selected label with a gap stays in bounds and a label placed after it keeps off its shifted box', () => {
		const bounds = { height: 200, width: 240 };
		const selected = label(100, 100, true, 9);
		const neighbour = label(201, 100);
		placeLabels([selected, neighbour], bounds);
		expect(selected.textX).toBe(117);
		const rect = labelRect(selected, { bottom: 0, left: 0, right: 0, top: 0 });
		expect(rect.right).toBeLessThanOrEqual(bounds.width);
		expect(neighbour.hidden).toBe(false);
		expect(overlap(selected, neighbour)).toBe(false);
	});
});

describe('star map picking', () => {
	test('a point 10 px away is picked with both radii and one 40 px away with neither', () => {
		expect(pickStar([point('near', 10, 0)], 0, 0, TAP_RADIUS.mouse)).toBe('near');
		expect(pickStar([point('near', 10, 0)], 0, 0, TAP_RADIUS.touch)).toBe('near');
		expect(pickStar([point('far', 40, 0)], 0, 0, TAP_RADIUS.mouse)).toBeNull();
		expect(pickStar([point('far', 40, 0)], 0, 0, TAP_RADIUS.touch)).toBeNull();
	});

	test('the nearest point wins whatever the list order', () => {
		const a = point('a', 14, 0);
		const b = point('b', 0, 20);
		expect(pickStar([a, b], 0, 0, TAP_RADIUS.touch)).toBe('a');
		expect(pickStar([b, a], 0, 0, TAP_RADIUS.touch)).toBe('a');
	});

	test('two points at the same distance pick the one nearer the viewer', () => {
		const behind = point('behind', 10, 0, 1);
		const front = point('front', -10, 0, 5);
		expect(pickStar([behind, front], 0, 0, TAP_RADIUS.touch)).toBe('front');
		expect(pickStar([front, behind], 0, 0, TAP_RADIUS.touch)).toBe('front');
	});

	test('a point 18 px away is picked by a finger and not by a mouse', () => {
		expect(pickStar([point('edge', 18, 0)], 0, 0, TAP_RADIUS.touch)).toBe('edge');
		expect(pickStar([point('edge', 18, 0)], 0, 0, TAP_RADIUS.mouse)).toBeNull();
	});
});

const stubbed = new Map<string, PropertyDescriptor | undefined>();

/** Replaces a global for the length of a test, Bun shares globals across files so `afterEach` puts the originals back. */
function stub(name: string, value: unknown) {
	if (!stubbed.has(name)) stubbed.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
	Object.defineProperty(globalThis, name, { configurable: true, value, writable: true });
}

class FakeObserver {
	static instances: FakeObserver[] = [];

	constructor(readonly callback: (entries: unknown[]) => void) {
		FakeObserver.instances.push(this);
	}

	disconnect() {}
	observe() {}
}

class FakeResizeObserver extends FakeObserver {}
class FakeIntersectionObserver extends FakeObserver {}

class CountingMap extends StarMap {
	draws = 0;

	protected override draw(dt: number) {
		this.draws++;
		return super.draw(dt);
	}
}

interface FakePointer {
	clientX: number;
	clientY: number;
	pointerId: number;
	pointerType: 'mouse' | 'touch';
}

const CANVAS_SIZE = 400;

const STARS: readonly MapStar[] = [
	{ color: '#ffe9a0', id: 'sol', label: 'Sun', look: 'home', position: [0, 0, 0], progress: null },
	{ color: '#ffd9a0', id: 'tau_ceti', label: 'Tau Ceti', look: 'lit', position: [8, 3, -6], progress: null },
	{ color: '#ffffff', id: 'hidden', label: null, look: 'grey', position: [-6, 0, 4], progress: null },
];

const STATE = { reach: 12, selected: null, ship: 'sol', stars: STARS };

let frames: Map<number, FrameRequestCallback>;
let handlers: Map<string, (event: unknown) => void>;
let listenerOptions: Map<string, AddEventListenerOptions>;
let selections: (string | null)[];
let zoomIns: number;
let now: number;

function observed(type: typeof FakeObserver) {
	const observer = FakeObserver.instances.find(instance => instance instanceof type);
	if (!observer) throw new Error('No observer created');
	return observer;
}

/** Gives the map its first size and puts its canvas on screen, as the observers do after layout. */
function show() {
	observed(FakeResizeObserver).callback([{ contentRect: { height: CANVAS_SIZE, width: CANVAS_SIZE } }]);
	observed(FakeIntersectionObserver).callback([{ isIntersecting: true }]);
}

/** Runs the pending frames until none is left, 16 ms apart, and returns how many ran. */
function drain() {
	let ran = 0;
	while (frames.size > 0 && ran < 100) {
		const [id, callback] = frames.entries().next().value as [number, FrameRequestCallback];
		frames.delete(id);
		callback((now += 16));
		ran++;
	}
	return ran;
}

function fire(type: string, pointer: Partial<FakePointer> & { pointerId: number }) {
	handlers.get(type)?.({ clientX: 0, clientY: 0, pointerType: 'mouse', ...pointer });
}

/** A 2D context where every call is a no-op, gradients included, for the map canvas and the sprites it paints. `calls` records each `arc`. */
function fakeContext(calls?: number[][]) {
	return new Proxy(
		{},
		{
			get: (_target, name) => {
				if (name === 'measureText') return () => ({ width: 0 });
				if (name === 'createLinearGradient' || name === 'createRadialGradient') return () => ({ addColorStop() {} });
				if (name === 'arc' && calls) return (...args: number[]) => calls.push(args);
				return () => {};
			},
			set: () => true,
		},
	);
}

function createMap(arcs?: number[][]) {
	const context = fakeContext(arcs);
	const canvas = {
		addEventListener: (type: string, handler: (event: unknown) => void, options: AddEventListenerOptions) => {
			handlers.set(type, handler);
			listenerOptions.set(type, options);
		},
		getBoundingClientRect: () => ({ left: 0, top: 0 }),
		getContext: () => context,
		setPointerCapture: () => {},
	};
	return new CountingMap(
		canvas as unknown as HTMLCanvasElement,
		id => selections.push(id),
		() => zoomIns++,
	);
}

beforeEach(() => {
	FakeObserver.instances = [];
	frames = new Map();
	handlers = new Map();
	listenerOptions = new Map();
	selections = [];
	zoomIns = 0;
	now = 1000;
	let nextId = 0;
	stub('document', {
		addEventListener: () => {},
		createElement: () => ({ getContext: fakeContext }),
		hidden: false,
		removeEventListener: () => {},
	});
	stub(
		'requestAnimationFrame',
		mock((callback: FrameRequestCallback) => {
			frames.set(++nextId, callback);
			return nextId;
		}),
	);
	stub(
		'cancelAnimationFrame',
		mock((id: number) => frames.delete(id)),
	);
	stub('getComputedStyle', () => ({ fontFamily: 'sans-serif' }));
	stub('window', { devicePixelRatio: 1 });
	stub('ResizeObserver', FakeResizeObserver);
	stub('IntersectionObserver', FakeIntersectionObserver);
});

afterEach(() => {
	for (const [name, descriptor] of stubbed) {
		if (descriptor) Object.defineProperty(globalThis, name, descriptor);
		else Reflect.deleteProperty(globalThis, name);
	}
	stubbed.clear();
});

describe('StarMap frames', () => {
	test('draws nothing without a gesture or a change', () => {
		const map = createMap();
		show();
		drain();
		expect(map.draws).toBe(1);

		map.setState(STATE);
		drain();
		expect(map.draws).toBe(2);

		map.setState({ ...STATE });
		expect(frames.size).toBe(0);
		map.setInset(0);
		expect(frames.size).toBe(0);

		map.setState({ ...STATE, selected: 'tau_ceti' });
		drain();
		expect(map.draws).toBe(3);

		map.setInset(300);
		expect(frames.size).toBe(1);
		expect(drain()).toBeGreaterThan(1);
		expect(frames.size).toBe(0);
	});
});

describe('StarMap colony progress', () => {
	const settled = { bodies: 12, pieces: 4, settled: true, surveyed: 3 };

	test('a colony star gets a full track and an arc from 12 o\'clock for the share of its bodies surveyed', () => {
		const arcs: number[][] = [];
		const map = createMap(arcs);
		show();
		map.setState({ ...STATE, stars: STARS.map(star => (star.id === 'tau_ceti' ? { ...star, progress: settled } : star)) });
		drain();
		const ring = arcs.filter(([, , radius]) => radius > 0 && arcs.some(other => other[2] === radius && other[3] === -Math.PI / 2));
		expect(ring).toHaveLength(2);
		const [track, arc] = ring;
		expect(track[4] - track[3]).toBeCloseTo(2 * Math.PI, 9);
		expect(arc[4] - arc[3]).toBeCloseTo((2 * Math.PI * 3) / 12, 9);
	});

	test('no surveyed body draws the track alone, and a star without a colony no ring', () => {
		const arcs: number[][] = [];
		const map = createMap(arcs);
		show();
		map.setState(STATE);
		drain();
		const before = arcs.length;
		arcs.length = 0;
		map.setState({ ...STATE, stars: STARS.map(star => (star.id === 'tau_ceti' ? { ...star, progress: { ...settled, surveyed: 0 } } : star)) });
		drain();
		expect(arcs.length).toBe(before + 1);
	});
});

describe('StarMap gestures', () => {
	const centre = CANVAS_SIZE / 2;

	test('a tap near a star selects it and a tap on an empty spot selects nothing', () => {
		const map = createMap();
		show();
		map.setState(STATE);
		fire('pointerdown', { clientX: centre + 3, clientY: centre + 3, pointerId: 1 });
		fire('pointerup', { clientX: centre + 3, clientY: centre + 3, pointerId: 1 });
		fire('pointerdown', { clientX: 10, clientY: 10, pointerId: 1 });
		fire('pointerup', { clientX: 10, clientY: 10, pointerId: 1 });
		expect(selections).toEqual(['sol', null]);
	});

	test('a star waiting to be measured is tapped, and named once selected', () => {
		const map = createMap();
		show();
		const stars: MapStar[] = [...STARS, { color: '#ffd9a0', id: 'measurable', label: 'Ross 128', look: 'grey', position: [-6, 0, -5], progress: null }];
		map.setState({ ...STATE, stars });
		const at = project([-6, 0, -5], mapFrame({ tilt: 0.55, yaw: 0, zoom: 1 }, CANVAS_SIZE, CANVAS_SIZE, NO_PAN));
		fire('pointerdown', { clientX: at.x, clientY: at.y, pointerId: 1 });
		fire('pointerup', { clientX: at.x, clientY: at.y, pointerId: 1 });
		expect(selections).toEqual(['measurable']);
	});

	test('a star too far to measure cannot be tapped', () => {
		const map = createMap();
		show();
		map.setState(STATE);
		const frame = mapFrame({ tilt: 0.55, yaw: 0, zoom: 1 }, CANVAS_SIZE, CANVAS_SIZE, NO_PAN);
		const grey = project(STARS[2].position, frame);
		fire('pointerdown', { clientX: grey.x, clientY: grey.y, pointerId: 1 });
		fire('pointerup', { clientX: grey.x, clientY: grey.y, pointerId: 1 });
		expect(selections).toEqual([null]);
	});

	test('a drag rotates the map and is not a tap', () => {
		const map = createMap();
		show();
		map.setState(STATE);
		drain();
		const draws = map.draws;
		fire('pointerdown', { clientX: centre, clientY: centre, pointerId: 1 });
		fire('pointermove', { clientX: centre + 30, clientY: centre, pointerId: 1 });
		fire('pointerup', { clientX: centre + 30, clientY: centre, pointerId: 1 });
		drain();
		expect(selections).toEqual([]);
		expect(map.draws).toBeGreaterThan(draws);
	});

	test('a touch that wobbles under the slop stays a tap and does not rotate the map', () => {
		const map = createMap();
		show();
		map.setState(STATE);
		drain();
		const draws = map.draws;
		fire('pointerdown', { clientX: centre, clientY: centre, pointerId: 1, pointerType: 'touch' });
		fire('pointermove', { clientX: centre + 5, clientY: centre, pointerId: 1, pointerType: 'touch' });
		fire('pointerup', { clientX: centre + 5, clientY: centre, pointerId: 1, pointerType: 'touch' });
		drain();
		expect(selections).toEqual(['sol']);
		expect(map.draws).toBe(draws);
	});

	test('lifting one finger of a pinch is not a tap, and the next tap works again', () => {
		const map = createMap();
		show();
		map.setState(STATE);
		fire('pointerdown', { clientX: centre, clientY: centre, pointerId: 1, pointerType: 'touch' });
		fire('pointerdown', { clientX: centre + 60, clientY: centre, pointerId: 2, pointerType: 'touch' });
		fire('pointermove', { clientX: centre + 90, clientY: centre, pointerId: 2, pointerType: 'touch' });
		fire('pointerup', { clientX: centre + 90, clientY: centre, pointerId: 2, pointerType: 'touch' });
		fire('pointerup', { clientX: centre, clientY: centre, pointerId: 1, pointerType: 'touch' });
		expect(selections).toEqual([]);

		fire('pointerdown', { clientX: centre, clientY: centre, pointerId: 3, pointerType: 'touch' });
		fire('pointerup', { clientX: centre, clientY: centre, pointerId: 3, pointerType: 'touch' });
		expect(selections).toEqual(['sol']);
	});

	test('zooming in past the closest view leaves the map once the pull is long enough, and a pause starts it over', () => {
		createMap();
		show();
		const wheel = (deltaY: number, timeStamp: number) => handlers.get('wheel')?.({ deltaY, preventDefault: () => {}, timeStamp });
		for (let t = 0; t < 10; t++) wheel(-100, t * 50);
		expect(zoomIns).toBe(0);
		wheel(-100, 600);
		wheel(-120, 2000);
		wheel(-120, 2050);
		expect(zoomIns).toBe(0);
		wheel(-120, 2100);
		expect(zoomIns).toBe(1);
	});

	test('destroy removes every listener', () => {
		const map = createMap();
		const signals = [...listenerOptions.values()].map(options => options.signal);
		expect(signals).toHaveLength(5);
		expect(signals.every(signal => signal?.aborted === false)).toBe(true);
		map.destroy();
		expect(signals.every(signal => signal?.aborted === true)).toBe(true);
	});
});
