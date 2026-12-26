import { afterAll, expect, mock, spyOn, test } from 'bun:test';

const setBrowser = (browser: boolean) => mock.module('$app/env', () => ({ browser, building: false, dev: false, version: 'headless' }));
setBrowser(true);
/** A text page, whose report carries neither game state nor session. */
mock.module('$app/state', () => ({ page: { route: { id: '/(site)/guide' } } }));

const { reportError } = await import('./errorReporting.js');

const realWindow = globalThis.window;
globalThis.window = {
	location: { href: 'https://game.test/callback?code=a#access_token=b', origin: 'https://game.test', pathname: '/callback' },
	screen: { height: 800, width: 400 },
} as unknown as typeof window;

const fetched = spyOn(globalThis, 'fetch').mockImplementation((async () => Response.json({})) as unknown as typeof fetch);

afterAll(() => {
	fetched.mockRestore();
	globalThis.window = realWindow;
	setBrowser(false);
});

test('a report carries the address without its query and fragment', async () => {
	await reportError('boom');
	expect(JSON.parse(String(fetched.mock.calls[0]![1]!.body)).url).toBe('https://game.test/callback');
});
