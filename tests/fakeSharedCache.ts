import { afterAll, beforeEach, setSystemTime } from 'bun:test';

/**
 * Registers the hooks of the calling test file: `caches.default`, which Bun does not have, keeps each response for its `max-age`
 * in the returned map, emptied before each test.
 */
export function useFakeSharedCache(): Map<string, { expiresAt: number; response: Response }> {
	const stored = new Map<string, { expiresAt: number; response: Response }>();
	const real = Object.getOwnPropertyDescriptor(globalThis, 'caches');
	const fake = {
		match: async (url: string) => {
			const hit = stored.get(url);
			return hit && Date.now() < hit.expiresAt ? hit.response.clone() : undefined;
		},
		put: async (url: string, response: Response) => {
			const maxAge = Number(response.headers.get('Cache-Control')?.split('max-age=')[1]);
			stored.set(url, { expiresAt: Date.now() + maxAge * 1000, response });
		},
	};

	beforeEach(() => {
		Object.defineProperty(globalThis, 'caches', { configurable: true, value: { default: fake } });
		stored.clear();
	});

	/** Bun shares globals between test files, so the fake and the clock must not outlive this one. */
	afterAll(() => {
		setSystemTime();
		if (real) Object.defineProperty(globalThis, 'caches', real);
		else Reflect.deleteProperty(globalThis, 'caches');
	});

	return stored;
}
