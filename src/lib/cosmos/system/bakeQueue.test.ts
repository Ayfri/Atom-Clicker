import { beforeEach, describe, expect, test } from 'bun:test';
import type { WebGPURenderer } from 'three/webgpu';
import { STARS_BY_ID } from '#data/stars.js';
import { generateSystem } from '#data/systems.js';
import { BakeQueue } from './bakeQueue.js';
import { SHARP_WIDTH, WORLD_WIDTH } from './worlds.js';

const { bodies } = generateSystem(STARS_BY_ID.sirius);
const renderer = { readRenderTargetPixelsAsync: async () => {}, render: () => {}, setRenderTarget: () => {} } as unknown as WebGPURenderer;

let queue: BakeQueue;

/** `next` answers null for a body nobody waits for, so the queue is emptied with one call per body at most. */
const drain = (quality: 'high' | 'low' = 'high') => {
	for (const _ of bodies) queue.next(quality);
};

const widthOf = (index: number) => (queue.albedoNode(index).value as { image: { width: number } }).image.width;

beforeEach(async () => {
	queue = new BakeQueue(renderer, bodies);
	queue.compile();
	await new Promise(resolve => setTimeout(resolve));
	for (const { index } of bodies.slice(0, 3)) queue.queue(index);
	drain();
});

describe('sharpen', () => {
	test('rebakes the sharp body at the sharp width, ahead of what is queued', () => {
		queue.queue(3);
		queue.sharpen(1);
		queue.next('high');
		expect(widthOf(1)).toBe(SHARP_WIDTH.high);
		expect(queue.isBaked(3)).toBe(false);
	});

	test('keeps the previous sharp body sharp while a flight to the next one runs, and a null target does nothing', () => {
		queue.sharpen(0);
		drain();
		queue.sharpen(1);
		queue.sharpen(null);
		drain();
		expect(widthOf(0)).toBe(SHARP_WIDTH.high);
		expect(widthOf(1)).toBe(SHARP_WIDTH.high);
	});

	test('settling sends the other sharp bodies back to the normal width before the settled one bakes', () => {
		queue.sharpen(0);
		drain();
		queue.sharpen(1);
		drain();
		queue.settle(2);
		queue.next('high');
		queue.next('high');
		expect(widthOf(0)).toBe(WORLD_WIDTH.high);
		expect(widthOf(1)).toBe(WORLD_WIDTH.high);
		queue.next('high');
		expect(widthOf(2)).toBe(SHARP_WIDTH.high);
	});

	test('settling on null ends the sharp width', () => {
		queue.sharpen(2);
		drain();
		queue.settle(null);
		drain();
		expect(widthOf(2)).toBe(WORLD_WIDTH.high);
	});

	test('a body that was never asked for is not baked, and bakes sharp once queued', () => {
		queue.sharpen(4);
		expect(queue.next('high')).toBeNull();
		expect(queue.isBaked(4)).toBe(false);
		queue.queue(4);
		drain();
		expect(widthOf(4)).toBe(SHARP_WIDTH.high);
	});

	test('a surveyed body sharpened once it is open bakes again at the sharp width without opening a second time', () => {
		queue.want(4, true);
		queue.rush(4);
		expect(queue.next('high')).toEqual({ index: 4, reveal: true });
		expect(widthOf(4)).toBe(WORLD_WIDTH.high);
		queue.sharpen(4);
		expect(queue.next('high')).toBeNull();
		expect(widthOf(4)).toBe(SHARP_WIDTH.high);
	});

	test('keeps the sharp width through a change of quality', () => {
		queue.sharpen(1);
		drain();
		queue.requeueAll();
		drain('low');
		expect(widthOf(1)).toBe(SHARP_WIDTH.low);
		expect(widthOf(0)).toBe(WORLD_WIDTH.low);
	});
});
