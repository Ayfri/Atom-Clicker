import { afterAll, beforeAll, expect, mock, setSystemTime, spyOn, test } from 'bun:test';
import type { User } from '@supabase/auth-js';
import type { SupabaseLite } from '#helpers/supabaseClient.js';
import type { GameState } from '#lib/types/game.js';
import { supabaseAuth } from '#stores/supabaseAuth.svelte.js';
import { useMemoryStorage } from '../../../tests/memoryStorage.js';

useMemoryStorage();

/** The store only uploads in a browser, which the shared shim says this is not. */
const setBrowser = (browser: boolean) => mock.module('$app/env', () => ({ browser, building: false, dev: false, version: 'headless' }));
const auth = supabaseAuth as unknown as { handleAuthStateChange(user: User | null): Promise<void> };
const profiles = { eq: () => profiles, select: () => profiles, single: async () => ({ data: { id: 'user-1' }, error: null }), update: () => profiles };

/** Bodies of the writes sent to `profiles`, and whether each one asked to outlive the page. */
const sent: Record<string, unknown>[] = [];
const keptAlive: (boolean | undefined)[] = [];
let answer = () => Response.json([{ id: 'user-1' }]);
let heartbeat: () => Promise<void>;
const start = Date.now();
/** Seconds after the start of the run. */
const at = (seconds: number) => setSystemTime(new Date(start + seconds * 1000));

async function heartbeatWrites(): Promise<boolean> {
	const before = sent.length;
	await heartbeat();
	return sent.length > before;
}

beforeAll(async () => {
	setBrowser(true);
	spyOn(globalThis, 'fetch').mockImplementation((async (_url: string, init: RequestInit) => {
		sent.push(JSON.parse(String(init.body)));
		keptAlive.push(init.keepalive);
		return answer();
	}) as unknown as typeof fetch);
	spyOn(globalThis, 'setInterval').mockImplementation(((handler: () => Promise<void>) => {
		heartbeat = handler;
		return 0;
	}) as unknown as typeof setInterval);
	supabaseAuth.supabase = { auth: { getSession: async () => ({ data: { session: { access_token: 'token' } } }) }, from: () => profiles } as unknown as SupabaseLite;
	await auth.handleAuthStateChange({ id: 'user-1' } as User);
});

afterAll(async () => {
	await auth.handleAuthStateChange(null);
	supabaseAuth.supabase = null;
	setBrowser(false);
	setSystemTime();
});

test('a successful cloud save marks the player online, the heartbeat waits a full interval after it', async () => {
	at(0);
	expect(await heartbeatWrites()).toBe(true);
	await supabaseAuth.saveGameToCloud({} as GameState);
	expect(sent.at(-1)).toMatchObject({ is_online: true });

	at(149);
	expect(await heartbeatWrites()).toBe(false);
	at(150);
	expect(await heartbeatWrites()).toBe(true);
});

test('a save too large for keepalive is sent without it, its size counted in bytes', async () => {
	await supabaseAuth.saveGameToCloud({} as GameState);
	expect(keptAlive.at(-1)).toBe(true);
	/** 25,000 characters for 75,000 bytes, past the 64 KiB a browser accepts. */
	await supabaseAuth.saveGameToCloud({ filler: '⚛'.repeat(25_000) } as unknown as GameState);
	expect(keptAlive.at(-1)).toBe(false);
});

test('a failed, refused or flushed save leaves the presence to the heartbeat', async () => {
	at(3600);
	answer = () => new Response('down', { status: 500 });
	await expect(supabaseAuth.saveGameToCloud({} as GameState)).rejects.toThrow('500');
	answer = () => Response.json([{ id: 'user-1' }]);
	expect(await heartbeatWrites()).toBe(true);

	answer = () => Response.json([]);
	expect(await supabaseAuth.saveGameToCloud({} as GameState, true)).toBeNull();
	answer = () => Response.json([{ id: 'user-1' }]);
	expect(await heartbeatWrites()).toBe(true);

	await supabaseAuth.flushSaveToCloud({} as GameState);
	expect(sent.at(-1)).toHaveProperty('save');
	expect(sent.at(-1)).not.toHaveProperty('is_online');
	expect(await heartbeatWrites()).toBe(true);
});
