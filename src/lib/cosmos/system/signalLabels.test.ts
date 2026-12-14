import { describe, expect, test } from 'bun:test';
import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { GeneratedBody } from '#data/systems.js';
import type { Body, BodyLook, BodyObject } from '../bodies.js';
import { SignalLabels } from './signalLabels.js';

const element = () => ({ firstElementChild: null, lastElementChild: { textContent: '' }, style: {} as Record<string, string> });
const line = () => ({ setAttribute: () => {}, style: {} as Record<string, string> });

describe('SignalLabels', () => {
	test('a group of two that becomes two lone signals leaves no cluster label or leader showing', () => {
		const camera = new PerspectiveCamera(50, 800 / 600, 0.05, 1e4);
		camera.position.set(0, 0, 10);
		camera.lookAt(0, 0, 0);
		camera.updateMatrixWorld();
		const spots = [new Vector3(), new Vector3(0.01, 0, 0)];
		const scanner = { anchorOf: (index: number) => spots[index], detected: [0, 1], located: [] };
		const labels = new SignalLabels();
		const cluster = element();
		const clusterLine = line();
		labels.clusters[0] = cluster as unknown as HTMLElement;
		labels.clusterLines[0] = clusterLine as unknown as SVGLineElement;
		for (const index of [0, 1]) labels.labels.set(index, element() as unknown as HTMLElement);
		const generated = [{ parent: null }, { parent: null }] as GeneratedBody[];
		const place = () => labels.place(camera, { height: 600, width: 800 }, [] as Body<BodyObject>[], [] as BodyLook[], generated, scanner);

		place();
		expect(cluster.style.visibility).toBe('visible');
		expect(cluster.lastElementChild.textContent).toContain('2 signals');

		spots[1].set(3, 0, 0);
		place();
		expect(cluster.style.visibility).toBe('hidden');
		expect(clusterLine.style.visibility).toBe('hidden');
		for (const index of [0, 1]) expect(labels.labels.get(index)!.style.visibility).toBe('visible');
	});
});
