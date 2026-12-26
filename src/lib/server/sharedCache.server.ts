import { SITE_URL } from '#lib/constants.js';

/** Short, so a copy held by an isolate never outlives the shared one by much. */
const MEMORY_TTL_MS = 30_000;

/**
 * Keeps the last value in the isolate's memory, never the pending promise: a Worker read whose request is cut short may never settle, and
 * would hang every request waiting on it.
 */
export function memoize<T>(read: () => Promise<T>): () => Promise<T> {
	let memory: { at: number; value: T } | undefined;

	return async () => {
		if (!memory || Date.now() - memory.at > MEMORY_TTL_MS) memory = { at: Date.now(), value: await read() };
		return memory.value;
	};
}

/**
 * Calls `read` about once per `ttlSeconds` in each Cloudflare location, isolates being too many to each read Supabase on their own.
 * `caches.default` only exists on Cloudflare, anywhere else the source is read directly. Values go through JSON.
 */
export function sharedCache<T>(key: string, ttlSeconds: number, read: () => Promise<T>): () => Promise<T> {
	/** A cache key, never requested: a path of our own domain that no route serves. */
	const url = `${SITE_URL}/shared-cache/${key}`;

	return memoize(async () => {
		const cache = (globalThis.caches as (CacheStorage & { default?: Cache }) | undefined)?.default;
		if (!cache) return read();

		const hit = await cache.match(url);
		if (hit) return (await hit.json()) as T;

		const value = await read();
		await cache.put(url, Response.json(value, { headers: { 'Cache-Control': `max-age=${ttlSeconds}` } }));
		return value;
	});
}
