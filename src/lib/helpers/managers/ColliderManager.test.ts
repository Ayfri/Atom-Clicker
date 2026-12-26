import { beforeEach, expect, mock, test } from 'bun:test';
import { colliderManager } from '#helpers/managers/ColliderManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';

type Broadcast = { payload: { today: number; total: number } };

/** Channels the fake client subscribed to, and how many times it was asked to close. */
let joined: { options: unknown; receive: (message: Broadcast) => void; topic: string }[] = [];
let closes = 0;
let closing = Promise.resolve();
let onJoin = () => {};

mock.module('@supabase/realtime-js', () => ({
	RealtimeClient: class {
		channel(topic: string, options: unknown) {
			let receive: (message: Broadcast) => void;
			const channel = {
				on: (_type: string, _filter: unknown, callback: typeof receive) => {
					receive = callback;
					return channel;
				},
				subscribe: () => {
					joined.push({ options, receive, topic });
					onJoin();
				},
			};
			return channel;
		}

		removeAllChannels() {
			closes++;
			return closing;
		}

		async setAuth() {}
	},
}));

/** `watch()` once its channel is joined. */
async function watch() {
	const { promise, resolve } = Promise.withResolvers<void>();
	onJoin = resolve;
	const stop = colliderManager.watch();
	await promise;
	return stop;
}

beforeEach(() => {
	joined = [];
	closes = 0;
	closing = Promise.resolve();
	colliderManager.today = 0;
	colliderManager.total = 0;
	gameManager.colliderBonus = 0;
});

test('a watch stopped while the client loads joins nothing', async () => {
	colliderManager.watch()();
	const stop = await watch();
	expect(joined).toHaveLength(1);
	expect(closes).toBe(0);
	stop();
});

test('a higher total from the private channel applies with its bonus, an older one is dropped', async () => {
	const stop = await watch();
	expect(joined[0]).toMatchObject({ options: { config: { private: true } }, topic: 'collider' });

	joined[0].receive({ payload: { today: 40, total: 2_500 } });
	expect([colliderManager.total, colliderManager.today, gameManager.colliderBonus]).toEqual([2_500, 40, 0.002]);

	joined[0].receive({ payload: { today: 39, total: 2_499 } });
	expect([colliderManager.total, colliderManager.today, gameManager.colliderBonus]).toEqual([2_500, 40, 0.002]);
	stop();
});

test('stopping closes the connection, the next watch joins once it is closed', async () => {
	const stop = await watch();
	const { promise, resolve } = Promise.withResolvers<void>();
	closing = promise;
	stop();
	expect(closes).toBe(1);

	const next = watch();
	await Bun.sleep(10);
	expect(joined).toHaveLength(1);
	resolve();
	(await next)();
	expect(joined).toHaveLength(2);
});
