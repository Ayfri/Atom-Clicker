import { GoTrueClient } from '@supabase/auth-js';
import { PostgrestClient } from '@supabase/postgrest-js';
import type { Database } from '#lib/types/supabase.js';

interface AuthOptions {
	autoRefreshToken: boolean;
	detectSessionInUrl: boolean;
	persistSession: boolean;
}

/** Auth and PostgREST only (halves the client chunk), wired like `SupabaseClient` so stored supabase-js sessions keep working. */
export class SupabaseLite extends PostgrestClient<Database> {
	readonly auth: GoTrueClient;

	constructor(url: string, key: string, authOptions: AuthOptions) {
		const base = new URL(url);
		const auth = new GoTrueClient({
			...authOptions,
			headers: { apikey: key, Authorization: `Bearer ${key}` },
			storageKey: `sb-${base.hostname.split('.')[0]}-auth-token`,
			url: new URL('auth/v1', base).href,
		});

		super(new URL('rest/v1', base).href, {
			/** The cast only drops the `preconnect` member Bun's typings add to `typeof fetch`. */
			fetch: (async (input, init) => {
				const { data: { session } } = await auth.getSession();
				const headers = new Headers(init?.headers);
				/** Supabase sits behind Cloudflare, where a Worker gets uncompressed responses unless it asks. Browsers ignore this and send their own. */
				headers.set('Accept-Encoding', 'br, gzip');
				headers.set('apikey', key);
				if (!headers.has('Authorization')) headers.set('Authorization', `Bearer ${session?.access_token ?? key}`);
				return fetch(input, { ...init, headers });
			}) as typeof fetch,
			schema: 'public',
		});

		this.auth = auth;
	}
}
