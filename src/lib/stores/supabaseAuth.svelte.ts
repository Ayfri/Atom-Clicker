import type { Provider, Session, User } from '@supabase/auth-js';
import { browser } from '$app/env';
import { PUBLIC_GOOGLE_CLIENT_ID, PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_PUBLISHABLE_KEY } from '$app/env/public';
import type { SupabaseLite } from '#helpers/supabaseClient.js';
import type { GameState } from '#lib/types/game.js';
import type { Profile } from '#lib/types/supabase.js';
import { getItem, isLocalStorageAvailable, removeItem, setItem } from '#helpers/safeLocalStorage.js';
import { toastStore } from '#stores/toasts.svelte.js';
import { SAVE_VERSION, migrateSavedState, validateAndRepairGameState } from '#helpers/save/saves.js';

/** postMessage type the /callback page sends to the window that opened it as a login popup. */
export const AUTH_CALLBACK_MESSAGE = 'atom-clicker:auth-callback';

/** The profile columns the client reads, the save blob stays out of it and is only fetched by the cloud save calls. */
type AccountProfile = Pick<Profile, 'id' | 'picture' | 'username'>;
const PROFILE_COLUMNS = 'id, picture, username';

export type CloudSaveInfo = GameState & { lastSaveDate: number | null };

/** An account this young was created by the sign in that just happened. */
const NEW_ACCOUNT_MS = 60_000;
/** Half the time the server keeps a leaderboard, so every rebuilt board finds a recent presence. */
const HEARTBEAT_INTERVAL = 150_000;
/** Browsers refuse `keepalive` bodies past 64 KiB, counted over every such request in flight, so this leaves room for the others. */
const MAX_KEEPALIVE_BYTES = 60_000;

export const isNewAccount = (user: User | null | undefined) => !!user && Date.now() - Date.parse(user.created_at) < NEW_ACCOUNT_MS;

class SupabaseAuth {
	isAuthenticated = $state(false);
	user = $state.raw<User | null>(null);
	profile = $state.raw<AccountProfile | null>(null);
	/** The profile row wins over the OAuth provider metadata, which only seeds it. */
	avatarUrl = $derived<string | null>(this.profile?.picture || this.user?.user_metadata?.avatar_url || this.user?.user_metadata?.picture || null);
	displayName = $derived<string | null>(
		this.profile?.username || this.user?.user_metadata?.username || this.user?.user_metadata?.full_name || this.user?.email?.split('@')[0] || null,
	);
	loading = $state(true);
	supabase = $state<SupabaseLite | null>(null);
	error = $state<Error | null>(null);
	/** Another device wrote the cloud save since this one last synced, auto-save holds off until an upload or a load picks a side. */
	cloudConflict = $state(false);
	/** Set by a sign in that happens in this page (One Tap, login popup), the layout plays the welcome and clears it. */
	welcome = $state.raw<{ isNew: boolean } | null>(null);

	private currentSession: Session | null = null;
	private heartbeatInterval: ReturnType<typeof setInterval> | null = null;
	private initialized = false;
	/** When a cloud save last marked the player online. */
	#onlineSaveAt = 0;

	async init() {
		if (!browser || this.initialized) {
			this.loading = false;
			return;
		}

		/** localStorage isn't available in Web Workers, and is blocked outright when site data is disabled or storage is partitioned. */
		if (!isLocalStorageAvailable()) {
			console.warn('SupabaseAuth: localStorage not available, skipping init');
			this.loading = false;
			return;
		}

		try {
			/** Kept out of the initial bundle: the client weighs ~28 kB gzipped and nothing renders through it. */
			const { SupabaseLite } = await import('#helpers/supabaseClient.js');
			this.supabase = new SupabaseLite(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
				autoRefreshToken: true,
				detectSessionInUrl: true,
				persistSession: true,
			});

			this.warnWhenOtherTabIsOpen();

			this.initialized = true;

			const {
				data: { session },
			} = await this.supabase.auth.getSession();
			this.currentSession = session;
			await this.handleAuthStateChange(session?.user || null);

			this.supabase.auth.onAuthStateChange(async (event, session) => {
				if (event === 'SIGNED_OUT') this.signedOut = true;
				/** auth-js re-emits SIGNED_IN for the existing session when the tab regains focus, only a sign in from signed out is a welcome. */
				if (event === 'SIGNED_IN' && !this.isAuthenticated) this.showWelcome(isNewAccount(session?.user));
				this.currentSession = session;
				await this.handleAuthStateChange(session?.user || null);
			});

			window.addEventListener('beforeunload', () => {
				if (this.currentSession?.access_token) void this.sendPresence(false, this.currentSession.access_token).catch(() => {});
			});
		} catch (err) {
			console.error('Supabase auth initialization error:', err);
			this.error = err as Error;
			this.loading = false;
		}
	}

	showWelcome(isNew: boolean) {
		this.welcome = { isNew };
	}

	private warnWhenOtherTabIsOpen() {
		const channel = new BroadcastChannel('atom_clicker_tabs');
		let warned = false;
		channel.onmessage = ({ data }) => {
			if (data === 'ping') channel.postMessage('pong');
			else if (data === 'pong' && !warned) {
				warned = true;
				toastStore.warning({
					duration: 0,
					message: 'Game is already open in another tab. Auth and Cloud Save might not work correctly.',
					title: 'Auth warning',
				});
			}
		};
		channel.postMessage('ping');
	}

	private async handleAuthStateChange(user: User | null) {
		try {
			if (user) {
				this.isAuthenticated = true;
				this.user = user;
				if (this.profile?.id === user.id) {
					this.loading = false;
					this.error = null;
					return;
				}
				this.loading = true;

				/** Marks the player online and reads their profile back in the same request. */
				const markOnline = () =>
					this.supabase!.from('profiles').update({ is_online: true, updated_at: new Date().toISOString() }).eq('id', user.id).select(PROFILE_COLUMNS).single();
				let { data: profile, error } = await markOnline();

				/** A trigger creates the profile row, so it can lag a sign up: retry once after 1 s. */
				if (error && error.code === 'PGRST116') {
					await new Promise((resolve) => setTimeout(resolve, 1000));
					({ data: profile, error } = await markOnline());
				}

				if (profile) {
					this.profile = profile;
					this.startHeartbeat();
				} else {
					console.error('Failed to find or create profile:', error?.message);
				}

				this.loading = false;
				this.error = null;
			} else {
				this.stopHeartbeat();
				this.isAuthenticated = false;
				this.user = null;
				this.profile = null;
				this.loading = false;
				this.error = null;
			}
		} catch (err) {
			console.error('Error handling auth state change:', err);
			this.error = err as Error;
			this.loading = false;
		}
	}

	private startHeartbeat() {
		this.stopHeartbeat();
		this.heartbeatInterval = setInterval(async () => {
			/** A cloud save that recent already did the heartbeat's job. */
			if (Date.now() - this.#onlineSaveAt < HEARTBEAT_INTERVAL) return;
			/** auth-js pauses its token refresh in hidden tabs, so the cached session can be expired here, getSession() refreshes it. */
			const accessToken = await this.getAccessToken();
			if (accessToken) this.sendPresence(true, accessToken).catch(err => console.error('Heartbeat failed:', err));
		}, HEARTBEAT_INTERVAL);
	}

	/**
	 * Writes the presence columns straight to PostgREST, which the column grant allows, so the heartbeat of every signed-in tab never
	 * costs a Worker request. A raw call because the PostgREST client can't set `keepalive`, which lets the offline write outlive a closing tab.
	 */
	private async sendPresence(isOnline: boolean, accessToken: string) {
		if (!this.user) return;
		const response = await fetch(`${PUBLIC_SUPABASE_URL}/rest/v1/profiles?id=eq.${this.user.id}`, {
			body: JSON.stringify({ is_online: isOnline, updated_at: new Date().toISOString() }),
			headers: {
				'apikey': PUBLIC_SUPABASE_PUBLISHABLE_KEY,
				'Authorization': `Bearer ${accessToken}`,
				'Content-Type': 'application/json',
			},
			keepalive: true,
			method: 'PATCH',
		});
		if (!response.ok) throw new Error(`Presence update failed: ${response.status}`);
	}

	private stopHeartbeat() {
		if (this.heartbeatInterval) {
			clearInterval(this.heartbeatInterval);
			this.heartbeatInterval = null;
		}
	}

	/** Read through auth-js, which refreshes an expired token, instead of from the cached session. */
	private async getAccessToken(): Promise<string | null> {
		if (!this.supabase) return null;
		const { data: { session } } = await this.supabase.auth.getSession();
		this.currentSession = session;
		return session?.access_token ?? null;
	}

	/** The bearer header for our own API routes, empty when signed out. */
	async authHeaders(): Promise<Record<string, string>> {
		const accessToken = await this.getAccessToken();
		return accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
	}

	async signInWithProvider(provider: Provider) {
		if (!browser || !this.supabase) {
			await this.init();
			if (!this.supabase) return;
		}

		/** Google refuses to render inside a frame, so embeds (itch.io, galaxy.click) log in through a popup that posts the callback URL back. */
		const embedded = window.self !== window.top;
		/** Opened synchronously in the click handler, popup blockers reject a window.open that comes after an await. */
		const popup = embedded ? window.open('', 'atom-clicker-login', 'popup,width=520,height=700') : null;

		try {
			const { data, error } = await this.supabase.auth.signInWithOAuth({
				options: {
					redirectTo: `${window.location.origin}/callback`,
					skipBrowserRedirect: embedded,
				},
				provider,
			});

			if (error) {
				popup?.close();
				this.error = error;
				throw error;
			}
			if (!embedded || !data.url) return;
			if (!popup) throw new Error('Your browser blocked the login window, allow popups for this page and try again.');
			popup.location.href = data.url;
			this.listenForPopupCallback(popup);
		} catch (err) {
			console.error('Sign in error:', err);
			throw err;
		}
	}

	/** True from `promptGoogleOneTap` until `cancelGoogleOneTap`, so a screen that closes and reopens can ask again. */
	private oneTapPrompted = false;
	/** Bumped by every prompt and cancel, a prompt that waited for the script only shows if no other call happened meanwhile. */
	private oneTapRun = 0;
	private oneTapSetup: Promise<void> | null = null;
	/** Google advises against offering a sign in right after a sign out, so One Tap stays off for the rest of the page load. */
	private signedOut = false;

	/** The script and `initialize` run once per page load, the nonce they bind is checked by Supabase on every sign in. */
	private async setupGoogleOneTap(clientId: string) {
		await new Promise((resolve, reject) => {
			const script = document.createElement('script');
			script.src = 'https://accounts.google.com/gsi/client';
			script.onload = resolve;
			script.onerror = reject;
			document.head.append(script);
		});

		/** Google signs the SHA-256 of the nonce into the ID token, Supabase hashes the raw one to compare them. */
		const nonce = crypto.randomUUID();
		const hashedNonce = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce))).toHex();

		window.google!.accounts.id.initialize({
			callback: async ({ credential }) => {
				const { error } = await this.supabase!.auth.signInWithIdToken({ nonce, provider: 'google', token: credential });
				if (error) {
					console.error('Google One Tap sign in error:', error);
					this.error = error;
				}
			},
			client_id: clientId,
			context: 'signin',
			itp_support: true,
			nonce: hashedNonce,
			use_fedcm_for_prompt: true,
		});
	}

	/**
	 * Signs in from Google's One Tap prompt without leaving the page, Google itself backs off for days once a player dismisses it.
	 * Shown by the screens where signing in matters (Leaderboard, Profile), which call `cancelGoogleOneTap` when they close.
	 */
	async promptGoogleOneTap() {
		/** FedCM only runs in a frame whose host grants `identity-credentials-get`, which itch.io and galaxy.click don't. */
		if (!PUBLIC_GOOGLE_CLIENT_ID || !this.supabase || this.isAuthenticated || this.signedOut || this.oneTapPrompted || window.self !== window.top) return;
		this.oneTapPrompted = true;
		const run = ++this.oneTapRun;

		try {
			await (this.oneTapSetup ??= this.setupGoogleOneTap(PUBLIC_GOOGLE_CLIENT_ID));
			if (run === this.oneTapRun) window.google!.accounts.id.prompt();
		} catch (err) {
			/** Content blockers commonly block the Google script, the regular sign in dialog still works without it. */
			console.warn('Google One Tap unavailable:', err);
		}
	}

	/** Closes the prompt with the screen that asked for it, the next `promptGoogleOneTap` can show it again. */
	cancelGoogleOneTap() {
		if (!this.oneTapPrompted) return;
		this.oneTapPrompted = false;
		this.oneTapRun++;
		window.google?.accounts.id.cancel();
	}

	private popupListener: ((event: MessageEvent) => void) | null = null;

	private listenForPopupCallback(popup: Window) {
		if (this.popupListener) window.removeEventListener('message', this.popupListener);
		this.popupListener = async (event: MessageEvent) => {
			if (event.origin !== window.location.origin || event.data?.type !== AUTH_CALLBACK_MESSAGE) return;
			window.removeEventListener('message', this.popupListener!);
			this.popupListener = null;
			popup.close();
			const url = new URL(String(event.data.url));
			const code = url.searchParams.get('code');
			const hash = new URLSearchParams(url.hash.slice(1));
			const accessToken = hash.get('access_token');
			const refreshToken = hash.get('refresh_token');
			try {
				if (code) await this.supabase!.auth.exchangeCodeForSession(code);
				else if (accessToken && refreshToken) await this.supabase!.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
			} catch(err) {
				console.error('Popup sign in error:', err);
				this.error = err as Error;
			}
		};
		window.addEventListener('message', this.popupListener);
	}

	async signOut() {
		if (!browser || !this.supabase) return;

		try {
			/** Sent before the token goes away, `keepalive` lets it finish without holding up the sign out. */
			if (this.currentSession?.access_token) void this.sendPresence(false, this.currentSession.access_token).catch(() => {});

			/** The default `global` scope would also sign the player out on every other device. */
			const { error } = await this.supabase.auth.signOut({ scope: 'local' });
			if (error) {
				this.error = error;
				throw error;
			}
		} catch (err) {
			console.error('Sign out error:', err);
			throw err;
		}
	}

	async updateProfile(updates: Partial<Pick<Profile, 'picture' | 'username'>>) {
		if (!browser || !this.supabase) return;

		try {
			if (!this.user) throw new Error('No authenticated user');

			const { error } = await this.supabase
				.from('profiles')
				.update({
					...updates,
					updated_at: new Date().toISOString(),
				})
				.eq('id', this.user.id);

			if (error) throw error;

			if (this.profile) {
				this.profile = { ...this.profile, ...updates };
			}
		} catch (err) {
			console.error('Error updating profile:', err);
			throw err;
		}
	}

	/** `lastSaveDate` of the cloud copy this device last uploaded or loaded, per account. */
	private get syncedSaveDate(): number | null {
		const stored = Number(getItem(`cloudSaveSyncedAt:${this.user?.id}`));
		return stored > 0 ? stored : null;
	}

	private markSynced(lastSaveDate: number | null) {
		setItem(`cloudSaveSyncedAt:${this.user?.id}`, String(lastSaveDate ?? 0));
		removeItem(`cloudSavePendingAt:${this.user?.id}`);
		this.cloudConflict = false;
	}

	/**
	 * A device that never synced adopts the cloud copy as its own unless the cloud has more play time, so the first auto-save goes through.
	 * A cloud copy matching the last upload sent also counts as synced, a tab closing mid-upload never gets the answer that confirms it.
	 * Any other cloud copy with more play time pauses the auto-save, which would replace it with less progress.
	 */
	adoptCloudSave(lastSaveDate: number | null, cloudAhead: boolean) {
		const pending = Number(getItem(`cloudSavePendingAt:${this.user?.id}`));
		if ((this.syncedSaveDate === null && !cloudAhead) || (pending > 0 && lastSaveDate === pending)) this.markSynced(lastSaveDate);
		else if (cloudAhead) this.cloudConflict = true;
	}

	/**
	 * Returns what now sits in the cloud, a snapshot so it stops following the live game state. With `onlyIfSynced` the write only lands
	 * while the cloud still holds the copy this device last synced, otherwise it flags `cloudConflict` and returns null.
	 */
	async saveGameToCloud(currentState: GameState, onlyIfSynced = false): Promise<CloudSaveInfo | null> {
		if (!browser || !this.supabase) return null;
		return this.uploadSave(currentState, onlyIfSynced, await this.getAccessToken(), true);
	}

	/**
	 * `saveGameToCloud` sent synchronously with the cached token, for the tab hiding or closing, where an await may never resume. It leaves
	 * `is_online` alone, a closing tab sends it as false at the same moment.
	 */
	flushSaveToCloud(currentState: GameState): Promise<CloudSaveInfo | null> {
		return this.uploadSave(currentState, true, this.currentSession?.access_token ?? null, false);
	}

	/** A raw PostgREST call, the client can't set `keepalive` (which lets the request outlive the tab) and awaits a session lock first. */
	private async uploadSave(currentState: GameState, onlyIfSynced: boolean, accessToken: string | null, marksOnline: boolean): Promise<CloudSaveInfo | null> {
		const userId = this.user?.id;
		if (!userId || !accessToken) throw new Error('No authenticated user');

		const saveData: CloudSaveInfo = $state.snapshot({ ...currentState, lastSaveDate: Date.now(), version: SAVE_VERSION });
		const query = new URLSearchParams({ id: `eq.${userId}`, select: 'id' });
		if (onlyIfSynced) {
			const synced = this.syncedSaveDate;
			query.set('save->>lastSaveDate', synced === null ? 'is.null' : `eq.${synced}`);
		}
		setItem(`cloudSavePendingAt:${userId}`, String(saveData.lastSaveDate));
		/** Marks the player online again after another tab or device closing marked them offline, `undefined` leaves the column out. */
		const body = JSON.stringify({ is_online: marksOnline || undefined, save: saveData, updated_at: new Date().toISOString() });

		const response = await fetch(`${PUBLIC_SUPABASE_URL}/rest/v1/profiles?${query}`, {
			body,
			headers: {
				'apikey': PUBLIC_SUPABASE_PUBLISHABLE_KEY,
				'Authorization': `Bearer ${accessToken}`,
				'Content-Type': 'application/json',
				'Prefer': 'return=representation',
			},
			/** A larger save goes as a plain request, which only lands while the page stays alive. */
			keepalive: new Blob([body]).size < MAX_KEEPALIVE_BYTES,
			method: 'PATCH',
		});
		if (!response.ok) throw new Error(`Cloud save failed: ${response.status} ${await response.text()}`);
		if ((await response.json() as unknown[]).length === 0) {
			this.cloudConflict = true;
			return null;
		}
		this.markSynced(saveData.lastSaveDate);
		if (marksOnline) this.#onlineSaveAt = Date.now();
		return saveData;
	}

	/** The repaired state, since `loadSaveData` skips missing keys and would keep this device's values for them. */
	private async fetchCloudSave(): Promise<CloudSaveInfo | null> {
		if (!browser || !this.supabase || !this.user) return null;

		const { data: profile, error } = await this.supabase.from('profiles').select('save').eq('id', this.user.id).single();
		if (error) throw error;
		if (!profile?.save) return null;

		const state = validateAndRepairGameState(migrateSavedState(profile.save)).state;
		return state && { ...state, lastSaveDate: (profile.save as { lastSaveDate?: number }).lastSaveDate ?? null };
	}

	async loadGameFromCloud(): Promise<CloudSaveInfo | null> {
		const save = await this.fetchCloudSave();
		if (save) this.markSynced(save.lastSaveDate);
		return save;
	}

	getCloudSaveInfo(): Promise<CloudSaveInfo | null> {
		return this.fetchCloudSave().catch(err => {
			console.error('Error getting cloud save info:', err);
			return null;
		});
	}

	/** Only the play time and date of the cloud save, so the "cloud save available" check never downloads the whole blob. */
	async getCloudSaveStamp(): Promise<{ inGameTime: number | null; lastSaveDate: number | null } | null> {
		if (!browser || !this.supabase || !this.user) return null;

		const { data, error } = await this.supabase
			.from('profiles')
			.select('inGameTime:save->inGameTime, lastSaveDate:save->lastSaveDate')
			.eq('id', this.user.id)
			.single()
			.overrideTypes<{ inGameTime: number | null; lastSaveDate: number | null }, { merge: false }>();
		if (error) throw error;
		return data;
	}
}

export const supabaseAuth = new SupabaseAuth();
