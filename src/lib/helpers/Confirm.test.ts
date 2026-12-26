import { afterEach, beforeEach, expect, jest, mock, test } from 'bun:test';
import { Confirm } from '#helpers/Confirm.svelte.js';

let confirm: Confirm;
const action = mock();

beforeEach(() => {
	jest.useFakeTimers();
	action.mockClear();
	confirm = new Confirm();
});

afterEach(() => {
	jest.useRealTimers();
});

test('runs at once when there is nothing to confirm', () => {
	confirm.press(false, action);
	expect(action).toHaveBeenCalledTimes(1);
	expect(confirm.armed).toBe(false);
});

test('arms on the first press and runs on the second', () => {
	confirm.press(true, action);
	expect(confirm.armed).toBe(true);
	expect(action).not.toHaveBeenCalled();
	jest.advanceTimersByTime(400);
	confirm.press(true, action);
	expect(action).toHaveBeenCalledTimes(1);
	expect(confirm.armed).toBe(false);
});

test('ignores a double click and stays armed', () => {
	confirm.press(true, action);
	jest.advanceTimersByTime(399);
	confirm.press(true, action);
	expect(action).not.toHaveBeenCalled();
	expect(confirm.armed).toBe(true);
});

test('goes back to normal after 4 s, the next press asks again', () => {
	confirm.press(true, action);
	jest.advanceTimersByTime(4000);
	expect(confirm.armed).toBe(false);
	confirm.press(true, action);
	expect(action).not.toHaveBeenCalled();
});

test('disarm forgets the first press, and its timer does not cut the next one short', () => {
	confirm.press(true, action);
	jest.advanceTimersByTime(3000);
	confirm.disarm();
	expect(confirm.armed).toBe(false);
	confirm.press(true, action);
	expect(action).not.toHaveBeenCalled();
	jest.advanceTimersByTime(3000);
	expect(confirm.armed).toBe(true);
});
