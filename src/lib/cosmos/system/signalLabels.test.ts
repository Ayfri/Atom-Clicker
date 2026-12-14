import { describe, expect, test } from 'bun:test';
import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { GeneratedBody } from '#data/systems.js';
import type { Body, BodyLook, BodyObject } from '../bodies.js';
import { SignalLabels } from './signalLabels.js';

const element = () => {
	const attributes = new Map<string, string>();
	return {
		attributes,
		firstElementChild: null,
		lastElementChild: { textContent: '' },
		removeAttribute: (name: string) => attributes.delete(name),
		setAttribute: (name: string, value: string) => attributes.set(name, value),
		style: {} as Record<string, string>,
	};
};
const line = () => ({ setAttribute: () => {}, style: {} as Record<string, string> });
type Mock = ReturnType<typeof element>;

const camera = new PerspectiveCamera(50, 800 / 600, 0.05, 1e4);
camera.position.set(0, 0, 10);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();

/** Labels for signals at `spots`, with one cluster element, placed on an 800 × 600 view. */
const setup = (spots: Vector3[], detected: number[], located: number[]) => {
	const scanner = { anchorOf: (index: number) => spots[index], detected, located };
	const labels = new SignalLabels();
	const cluster = element();
	labels.clusters[0] = cluster as unknown as HTMLElement;
	labels.clusterLines[0] = line() as unknown as SVGLineElement;
	const mocks = spots.map(() => element());
	mocks.forEach((mock, index) => labels.labels.set(index, mock as unknown as HTMLElement));
	const generated = spots.map(() => ({ parent: null })) as GeneratedBody[];
	const place = () => labels.place(camera, { height: 600, width: 800 }, [] as Body<BodyObject>[], [] as BodyLook[], generated, scanner);
	return { cluster, labels, mocks, place };
};

const topOf = (mock: Mock) => Number(/, ([-\d.]+)px\)$/.exec(mock.style.transform)![1]);

describe('SignalLabels', () => {
	test('a group of two that becomes two lone signals leaves no cluster label or leader showing', () => {
		const spots = [new Vector3(), new Vector3(0.01, 0, 0)];
		const { cluster, labels, place } = setup(spots, [0, 1], []);
		place();
		expect(cluster.style.visibility).toBe('visible');
		expect(cluster.lastElementChild.textContent).toContain('2 signals');

		spots[1].set(3, 0, 0);
		place();
		expect(cluster.style.visibility).toBe('hidden');
		for (const index of [0, 1]) expect(labels.labels.get(index)!.style.visibility).toBe('visible');
	});

	test('a cluster whose trip times read the same shows one time, not a range', () => {
		const { cluster, labels, place } = setup([new Vector3(), new Vector3(0.01, 0, 0)], [], [0, 1]);
		labels.trips[0] = 180_000;
		labels.trips[1] = 181_000;
		place();
		expect(cluster.lastElementChild.textContent).not.toContain('–');
	});

	test('a label keeps clear of the HUD panels, below one when it fits and above one at the bottom of the view', () => {
		const { labels, mocks, place } = setup([new Vector3(), new Vector3(3, -3, 0)], [], [0, 1]);
		labels.obstacles.push({ bottom: 360, left: 300, right: 500, top: 300 }, { bottom: 600, left: 0, right: 800, top: 520 });
		place();
		expect(topOf(mocks[0])).toBeGreaterThanOrEqual(360);
		expect(topOf(mocks[1]) + 32).toBeLessThanOrEqual(520);
	});

	test('the signal hint points at a shown located label only, or at a shown locating one while nothing is located', () => {
		const spots = [new Vector3(-3, 0, 0), new Vector3(3, 0, 0), new Vector3(0, 0, -100)];
		const { mocks, place } = setup(spots, [0, 2], [1]);
		place();
		expect(mocks.map(mock => mock.attributes.get('data-hint'))).toEqual([undefined, 'system-signal', undefined]);

		const locating = setup(spots, [0, 1], []);
		locating.place();
		expect(locating.mocks[0].attributes.get('data-hint')).toBe('system-signal');
		expect(locating.mocks[1].attributes.has('data-hint')).toBe(false);
	});
});
