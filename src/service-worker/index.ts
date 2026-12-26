import { assets, immutable } from '$app/manifest';
import { self } from '$app/service-worker';

/**
 * Chunks are cached as pages request them rather than precached, so players never download the code of views they don't open.
 * Hashed chunks never change, so they stay cached across deploys and only the ones gone from the build get pruned.
 */
const IMMUTABLE_CACHE = 'immutable';
/** The game shell and static files always come from the network first, this cache only serves them offline. */
const STATIC_CACHE = 'static';

/** The big update notification brings back the open game, whose toast offers the reload, or opens it if its tab was closed since. A tab on the guide is not the game. */
self.addEventListener('notificationclick', event => {
	event.notification.close();
	event.waitUntil(
		self.clients.matchAll({ includeUncontrolled: true, type: 'window' }).then(windows => {
			const game = windows.find(({ url }) => new URL(url).pathname === '/');
			return game ? game.focus() : self.clients.openWindow('/');
		}),
	);
});

/** Manifest paths are relative to the base path, and the game is served from the root. */
const buildPaths = new Set(immutable.map(({ path }) => `/${path}`));
const staticPaths = new Set(['/', ...assets.map(({ path }) => `/${path}`)]);

async function prune(cacheName: string, keep: Set<string>): Promise<void> {
	const cache = await caches.open(cacheName);
	const stale = (await cache.keys()).filter(request => !keep.has(new URL(request.url).pathname));
	await Promise.all(stale.map(request => cache.delete(request)));
}

async function fromNetwork(event: FetchEvent, cacheName: string, key: string): Promise<Response> {
	const response = await fetch(event.request);
	const storable = response.status === 200 && !response.headers.get('cache-control')?.includes('no-store');
	if (!storable) return response;
	/** Cloned before the page gets the response: once it reads the body, a clone taken after `caches.open` resolves throws. */
	const copy = response.clone();
	event.waitUntil(caches.open(cacheName).then(cache => cache.put(key, copy)));
	return response;
}

self.addEventListener('install', event => {
	event.waitUntil(caches.open(STATIC_CACHE).then(cache => cache.add('/')).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
	event.waitUntil(Promise.all([prune(IMMUTABLE_CACHE, buildPaths), prune(STATIC_CACHE, staticPaths)]).then(() => self.clients.claim()));
});

/** Receives the resources a page loaded before this worker controlled it, the chunks among them get cached for offline play. */
self.addEventListener('message', event => {
	const urls: unknown = event.data;
	if (!Array.isArray(urls)) return;
	const paths = new Set(urls.map(url => new URL(String(url)).pathname).filter(path => buildPaths.has(path)));
	/** `addAll` stores nothing when one request fails, so each chunk is added on its own, skipping those a previous build already cached. */
	event.waitUntil(caches.open(IMMUTABLE_CACHE).then(cache => Promise.allSettled([...paths].map(async path => (await cache.match(path)) ?? cache.add(path)))));
});

self.addEventListener('fetch', event => {
	const { request } = event;
	const url = new URL(request.url);
	if (request.method !== 'GET' || url.origin !== self.location.origin) return;

	if (buildPaths.has(url.pathname)) {
		event.respondWith(caches.match(url.pathname).then(cached => cached ?? fromNetwork(event, IMMUTABLE_CACHE, url.pathname)));
		return;
	}

	/** Other routes hydrate with their own nodes, so only the game itself falls back to the cached shell. */
	const cacheable = request.mode === 'navigate' ? url.pathname === '/' : staticPaths.has(url.pathname);
	if (!cacheable) return;

	event.respondWith(
		fromNetwork(event, STATIC_CACHE, url.pathname).catch(async (error: unknown) => {
			const cached = await caches.match(url.pathname);
			if (cached) return cached;
			throw error;
		}),
	);
});
