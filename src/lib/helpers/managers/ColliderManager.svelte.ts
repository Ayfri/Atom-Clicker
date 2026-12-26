import type { RealtimeClient } from '@supabase/realtime-js';
import { browser } from '$app/env';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from '$app/env/public';
import { colliderBonus } from '#data/collider.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { obfuscateClientData } from '#helpers/obfuscation.js';
import type { ColliderState } from '#lib/types/game.js';
import { supabaseAuth } from '#stores/supabaseAuth.svelte.js';
import { toastStore } from '#stores/toasts.svelte.js';

/** Owns the Collider's network, GameManager only receives the bonus so the simulation worker never pulls in `fetch`. */
class ColliderManager {
	injections = $state(0);
	pending = $state(false);
	/** Flipped by a timer when the cooldown ends, so nothing polls the clock. */
	ready = $state(false);
	/** Built from the server's remaining cooldown rather than its timestamp, so a skewed device clock changes nothing. */
	readyAt = $state(0);
	today = $state(0);
	total = $state(0);
	private readyTimer: ReturnType<typeof setTimeout> | undefined;
	/** The previous watch closing its socket, a connect asked before it ends is silently ignored. */
	#leaving: Promise<unknown> | undefined;
	/** Built once, every client leaves window listeners behind for good. */
	#realtime: RealtimeClient | undefined;

	private apply(state: ColliderState) {
		this.injections = state.injections;
		this.#receive(state);

		this.readyAt = Date.now() + state.readyInMs;
		this.ready = state.readyInMs <= 0;
		clearTimeout(this.readyTimer);
		if (!this.ready) this.readyTimer = setTimeout(() => this.ready = true, state.readyInMs);
	}

	private async headers(signedIn: boolean): Promise<Record<string, string>> {
		return { ...(signedIn && await supabaseAuth.authHeaders()), 'Content-Type': 'application/json' };
	}

	/** A failed refresh keeps the last known bonus, the next one retries. */
	async sync(signedIn = supabaseAuth.isAuthenticated) {
		if (!browser) return;
		try {
			const response = await fetch('/api/collider', { headers: await this.headers(signedIn) });
			if (response.ok) this.apply(await response.json());
		} catch (error) {
			console.warn('Collider sync failed:', error);
		}
	}

	/** The counter only grows, so an answer or a broadcast that arrives late is dropped. */
	#receive({ today, total }: Pick<ColliderState, 'today' | 'total'>) {
		if (total < this.total) return;
		this.today = today;
		this.total = total;
		gameManager.colliderBonus = colliderBonus(total);
	}

	/** Follows the total live on the private channel the database broadcasts to, returns how to stop. */
	watch(): () => void {
		let client: RealtimeClient | undefined;
		let stopped = false;
		const open = async () => {
			await this.#leaving;
			/** Imported here so the chunk never weighs on the game's start. */
			const { RealtimeClient } = await import('@supabase/realtime-js');
			if (stopped) return;
			const realtime = this.#realtime ??= new RealtimeClient(`${PUBLIC_SUPABASE_URL.replace(/^http/, 'ws')}/realtime/v1`, {
				/** Asked again on every heartbeat, `getSession()` renews the token before it expires and drops the channel. */
				accessToken: async () => (await supabaseAuth.supabase!.auth.getSession()).data.session?.access_token ?? null,
				params: { apikey: PUBLIC_SUPABASE_PUBLISHABLE_KEY },
			});
			/** A private channel refuses a join sent before the token is known. */
			await realtime.setAuth();
			if (stopped) return;
			client = realtime;
			client
				.channel('collider', { config: { private: true } })
				.on<Pick<ColliderState, 'today' | 'total'>>('broadcast', { event: 'total' }, ({ payload }) => this.#receive(payload))
				.subscribe();
		};
		open().catch(error => console.warn('Collider live total failed:', error));
		return () => {
			stopped = true;
			if (client) this.#leaving = client.removeAllChannels();
		};
	}

	/** Returns whether the particle went in. */
	async inject(): Promise<boolean> {
		if (this.pending || !this.ready || !supabaseAuth.isAuthenticated) return false;
		this.pending = true;
		try {
			const response = await fetch('/api/collider', {
				body: JSON.stringify(obfuscateClientData({})),
				headers: await this.headers(true),
				method: 'POST',
			});
			if (!response.ok) {
				const { error }: { error?: string } = await response.json();
				toastStore.error({ message: error ?? 'Request failed.', title: 'Collider' });
				return false;
			}
			this.apply(await response.json());
			return true;
		} catch {
			toastStore.error({ message: 'Network error while talking to the Collider.', title: 'Collider' });
			return false;
		} finally {
			this.pending = false;
		}
	}
}

export const colliderManager = new ColliderManager();
