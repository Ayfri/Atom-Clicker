import { expect, mock, setSystemTime, test } from 'bun:test';
import { sharedCache } from '#lib/server/sharedCache.server.js';
import { useFakeSharedCache } from '../../../tests/fakeSharedCache.js';

const stored = useFakeSharedCache();
const start = Date.now();
/** Seconds after the start of the run. */
const at = (seconds: number) => setSystemTime(new Date(start + seconds * 1000));

test('a value, 0 included, is served from the shared cache until its time is up', async () => {
	const read = mock(async () => 0);
	const count = sharedCache('count', 3600, read);

	at(0);
	expect(await count()).toBe(0);
	/** Past the isolate memory, so the answer comes from the shared cache. */
	at(3599);
	expect(await count()).toBe(0);
	expect(read).toHaveBeenCalledTimes(1);

	at(3600 + 31);
	await count();
	expect(read).toHaveBeenCalledTimes(2);
});

test('a failed read is stored nowhere, the next call reads again', async () => {
	const read = mock(async () => 1);
	read.mockImplementationOnce(async () => {
		throw new Error('down');
	});
	const count = sharedCache('count', 3600, read);

	await expect(count()).rejects.toThrow('down');
	expect(stored.size).toBe(0);
	expect(await count()).toBe(1);
});

test('without caches, the source is read directly once the isolate copy expired', async () => {
	Object.defineProperty(globalThis, 'caches', { configurable: true, value: undefined });
	const read = mock(async () => 1);
	const count = sharedCache('count', 3600, read);

	at(0);
	await count();
	await count();
	expect(read).toHaveBeenCalledTimes(1);
	at(31);
	await count();
	expect(read).toHaveBeenCalledTimes(2);
});
