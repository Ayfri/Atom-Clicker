import { afterAll, afterEach, beforeAll, mock, spyOn } from 'bun:test';

/** Registers the hooks of the calling test file: `localStorage` is backed by the returned map, emptied after each test, and the console stays quiet. */
export function useMemoryStorage(): Map<string, string> {
	const storage = new Map<string, string>();

	beforeAll(() => {
		// The save loader logs every state it accepts.
		spyOn(console, 'log').mockImplementation(() => {});
		spyOn(console, 'error').mockImplementation(() => {});
		globalThis.localStorage = {
			clear: () => storage.clear(),
			getItem: key => storage.get(key) ?? null,
			key: index => [...storage.keys()][index] ?? null,
			get length() {
				return storage.size;
			},
			removeItem: key => void storage.delete(key),
			setItem: (key, value) => void storage.set(key, value),
		};
	});

	/** Bun shares globals between test files, so the spies and the storage shim must not outlive this one. */
	afterAll(() => {
		mock.restore();
		Reflect.deleteProperty(globalThis, 'localStorage');
	});

	afterEach(() => storage.clear());

	return storage;
}
