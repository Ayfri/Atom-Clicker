import { describe, expect, test } from 'bun:test';
import { FIRST_FLIGHT_MS, flightLabel, flightLeft, flightProgress } from '#data/starship.js';

describe('flightProgress', () => {
	const flight = { arrivesAt: 2000, departedAt: 1000, from: 'sol', to: 'tau_ceti' };

	test('runs from 0 at the departure to 1 at the arrival, clamped on both sides', () => {
		expect(flightProgress(flight, 1000)).toBe(0);
		expect(flightProgress(flight, 1500)).toBe(0.5);
		expect(flightProgress(flight, 2000)).toBe(1);
		expect(flightProgress(flight, 9000)).toBe(1);
		expect(flightProgress(flight, 500)).toBe(0);
	});

	test('a flight with no duration is complete', () => {
		expect(flightProgress({ ...flight, arrivesAt: 1000 }, 1000)).toBe(1);
	});
});

describe('flightLeft', () => {
	const flight = { arrivesAt: 2000, departedAt: 1000, from: 'sol', to: 'tau_ceti' };

	test('counts down to the arrival, never below 0 and never above the whole flight', () => {
		expect(flightLeft(flight, 1250)).toBe(750);
		expect(flightLeft(flight, 9000)).toBe(0);
		expect(flightLeft(flight, 0)).toBe(1000);
	});
});

describe('flightLabel', () => {
	test('shows hours with two-digit minutes, then minutes, then seconds, rounding down', () => {
		expect(flightLabel(FIRST_FLIGHT_MS)).toBe('6h 00m');
		expect(flightLabel(3_600_000 + 5 * 60_000 + 59_000)).toBe('1h 05m');
		expect(flightLabel(3_599_999)).toBe('59m');
		expect(flightLabel(45_000)).toBe('45s');
	});
});
