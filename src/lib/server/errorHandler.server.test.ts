import { PostgrestClient } from '@supabase/postgrest-js';
import { expect, mock, spyOn, test } from 'bun:test';

/** Rows sent to the table. */
const inserted: Record<string, unknown>[] = [];

/** PostgREST over a table that drops the insert: no row comes back, which `.single()` would turn into an error. */
const supabaseAdmin = new PostgrestClient('http://localhost/rest/v1', {
	fetch: (async (_url: string, init: RequestInit) => {
		if (init.method !== 'POST') return Response.json([]);
		inserted.push(JSON.parse(String(init.body)));
		if (new Headers(init.headers).get('Accept')?.includes('pgrst.object')) {
			return Response.json({ code: 'PGRST116', message: 'no rows' }, { status: 406 });
		}
		return Response.json([], { status: 201 });
	}) as unknown as typeof fetch,
});

/** Every export of the real module is declared, see `errors.test.ts`. */
mock.module('#lib/server/supabase.server.js', () => ({
	colliderService: {},
	leaderboardService: {},
	quarksService: {},
	resolveUserFromRequest: async () => null,
	supabaseAdmin,
}));

const { logError } = await import('./errorHandler.server.js');

test('a report the database drops is neither an error nor a log', async () => {
	const error = spyOn(console, 'error');
	expect(await logError({ errorMessage: 'boom' })).toBeNull();
	expect(error).not.toHaveBeenCalled();
	error.mockRestore();
});

test('addresses are stored without their query and fragment, the rest of the text stays', async () => {
	await logError({
		errorMessage: "Unexpected token '?' at https://game.test/callback#access_token=a",
		stackTrace: 'Error\n    at https://game.test/_app/a.js:1:2\n    at https://game.test/callback?code=b#refresh_token=c:3:4',
		url: 'https://game.test/callback?code=b#access_token=a',
	});
	expect(inserted.at(-1)).toMatchObject({
		error_message: "Unexpected token '?' at https://game.test/callback",
		stack_trace: 'Error\n    at https://game.test/_app/a.js:1:2\n    at https://game.test/callback',
		url: 'https://game.test/callback',
	});
});
