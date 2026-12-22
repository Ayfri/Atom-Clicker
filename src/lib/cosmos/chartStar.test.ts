import { expect, test } from 'bun:test';
import { nearestChartStar } from './chartStar.js';

const spots = [
	{ id: 'far', x: 100, y: 100 },
	{ id: 'near', x: 120, y: 100 },
];

test('the closest star within the radius wins, whatever the order of the list', () => {
	expect(nearestChartStar(spots, 118, 100, 28)?.id).toBe('near');
	expect(nearestChartStar([...spots].reverse(), 108, 100, 28)?.id).toBe('far');
});

test('a star exactly on the radius counts and one past it does not', () => {
	expect(nearestChartStar(spots, 148, 100, 28)?.id).toBe('near');
	expect(nearestChartStar(spots, 148.5, 100, 28)).toBeNull();
});
