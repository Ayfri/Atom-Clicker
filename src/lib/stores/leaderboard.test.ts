import { afterAll, beforeAll, beforeEach, expect, mock, setSystemTime, spyOn, test } from 'bun:test';
import type { User } from '@supabase/auth-js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { PROTONS_ATOMS_REQUIRED } from '#lib/constants.js';
import type { GameState } from '#lib/types/game.js';
import { leaderboard } from '#stores/leaderboard.svelte.js';
import { supabaseAuth } from '#stores/supabaseAuth.svelte.js';
import { useMemoryStorage } from '../../../tests/memoryStorage.js';
import { watch } from '../../../tests/watch.svelte.js';

useMemoryStorage();

/** The store only submits in a browser, which the shared shim says this is not. */
const setBrowser = (browser: boolean) => mock.module('$app/env', () => ({ browser, building: false, dev: false, version: 'headless' }));

/** States sent to the server, in order. */
const sent: Pick<GameState, 'achievements' | 'totalProtonisesAllTime'>[] = [];
const valid = () => Response.json({ issues: [], status: 'valid' });
let answer = valid;
let authHeaders: ReturnType<typeof spyOn<typeof supabaseAuth, 'authHeaders'>>;
let clock = Date.now();
let submissions: ReturnType<typeof watch<void>>;

/** Moves the clock, lets the game change its atoms so the effect runs, then waits for the request it may have sent. */
async function after(seconds: number) {
	setSystemTime(new Date((clock += seconds * 1000)));
	gameManager.addAtoms(1);
	void submissions.value;
	await Bun.sleep(0);
}

function protonise() {
	gameManager.addAtoms(PROTONS_ATOMS_REQUIRED * 10);
	expect(gameManager.protonise()).toBe(true);
}

beforeAll(() => {
	setBrowser(true);
	spyOn(globalThis, 'fetch').mockImplementation((async (_url: string, init: RequestInit) => {
		const { data } = JSON.parse(String(init.body)) as { data: string };
		sent.push((JSON.parse(atob(data)) as { state: GameState }).state);
		return answer();
	}) as unknown as typeof fetch);
	authHeaders = spyOn(supabaseAuth, 'authHeaders').mockResolvedValue({ Authorization: 'Bearer token' });
	supabaseAuth.isAuthenticated = true;
	supabaseAuth.user = { id: 'user-1' } as User;
	submissions = watch(() => leaderboard.init());
});

/** Each test starts from a game the server has already seen. */
beforeEach(async () => {
	answer = valid;
	gameManager.resetAll();
	await after(3600);
	await after(3600);
	sent.length = 0;
});

afterAll(() => {
	submissions.stop();
	gameManager.beforePrestige = () => {};
	supabaseAuth.isAuthenticated = false;
	supabaseAuth.user = null;
	setBrowser(false);
	setSystemTime();
	gameManager.resetAll();
});

test('a run ended with an achievement the server never saw is sent first, as it was before the prestige', async () => {
	gameManager.unlockAchievement('play_time_10min');
	protonise();
	await after(10);
	expect(sent).toHaveLength(0);

	await after(60);
	expect(sent).toHaveLength(1);
	expect(sent[0]).toMatchObject({ totalProtonisesAllTime: 0 });
	expect(sent[0].achievements).toContain('play_time_10min');

	await after(60);
	expect(sent[1]).toMatchObject({ totalProtonisesAllTime: 1 });
});

test('it leaves 21 seconds after the last submission instead of a minute', async () => {
	protonise();
	await after(3600);
	sent.length = 0;
	gameManager.unlockAchievement('play_time_10min');
	protonise();
	await after(20);
	expect(sent).toHaveLength(0);
	await after(1);
	expect(sent).toHaveLength(1);
	expect(sent[0].achievements).toContain('play_time_10min');
});

test('a prestige with nothing new to show keeps the usual pace', async () => {
	gameManager.unlockAchievement('play_time_10min');
	await after(3600);
	const { achievements } = gameManager;
	sent.length = 0;
	protonise();
	gameManager.achievements = achievements;
	await after(3600);
	expect(sent[0]).toMatchObject({ totalProtonisesAllTime: 1 });
});

test('a refusal for the pace keeps the ended run for the next try', async () => {
	answer = () => Response.json({ nextUpdateIn: 5 }, { status: 429 });
	gameManager.unlockAchievement('play_time_10min');
	protonise();
	await after(60);
	answer = valid;
	await after(5);
	expect(sent.map(({ totalProtonisesAllTime }) => totalProtonisesAllTime)).toEqual([0, 0]);
});

test('two prestiges in a row keep the first run, the one whose achievements are gone', async () => {
	gameManager.unlockAchievement('play_time_10min');
	protonise();
	gameManager.unlockAchievement('hidden_atom_clicked');
	protonise();
	await after(60);
	expect(sent[0]).toMatchObject({ totalProtonisesAllTime: 0 });
});

test('a run held longer than the audit can credit is dropped', async () => {
	gameManager.unlockAchievement('play_time_10min');
	protonise();
	await after(301);
	gameManager.addAtoms(1e6);
	await after(60);
	expect(sent.map(({ totalProtonisesAllTime }) => totalProtonisesAllTime)).not.toContain(0);
	expect(sent.length).toBeGreaterThan(0);
});

test('a held run never leaves for another account nor after a reset', async () => {
	gameManager.unlockAchievement('play_time_10min');
	protonise();
	supabaseAuth.user = { id: 'user-2' } as User;
	gameManager.addAtoms(1e6);
	await after(60);
	supabaseAuth.user = { id: 'user-1' } as User;
	expect(sent.map(({ totalProtonisesAllTime }) => totalProtonisesAllTime)).toEqual([1]);

	gameManager.unlockAchievement('hidden_atom_clicked');
	protonise();
	gameManager.resetAll();
	await after(60);
	gameManager.addAtoms(1e6);
	await after(60);
	expect(sent.slice(1).map(({ achievements }) => achievements)).not.toContainEqual(expect.arrayContaining(['hidden_atom_clicked']));
});

/** Without the wait, the effect would call back at once in microtasks and freeze the page. */
test('a held run with no token waits a minute between tries', async () => {
	gameManager.unlockAchievement('play_time_10min');
	protonise();
	authHeaders.mockClear();
	authHeaders.mockResolvedValue({});
	await after(60);
	await after(1);
	await after(1);
	expect(authHeaders).toHaveBeenCalledTimes(1);
	authHeaders.mockResolvedValue({ Authorization: 'Bearer token' });
	await after(60);
	expect(sent[0]).toMatchObject({ totalProtonisesAllTime: 0 });
});
