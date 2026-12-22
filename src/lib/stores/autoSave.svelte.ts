import { browser } from '$app/env';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { getItem, keys, setItem } from '#helpers/safeLocalStorage.js';
import { supabaseAuth, type CloudSaveInfo } from '#stores/supabaseAuth.svelte.js';
import { toastStore } from '#stores/toasts.svelte.js';
import { ui } from '#stores/ui.svelte.js';

const KEY = 'cloudAutoSave';

/**
 * On until the player turns it off. Before it was the default, `cloudAutoSaveEnabled` held `false` for everyone who never touched the switch,
 * so that `false` only counts as a refusal on a device where the old prompt asked.
 */
export function readAutoSave(): boolean {
	const stored = getItem(KEY);
	if (stored !== null) return stored === 'on';
	return getItem('cloudAutoSaveEnabled') !== 'false' || !keys().some(key => key.startsWith('cloudSavePromptSeen:'));
}

class AutoSaveStore {
	enabled = $state(browser && readAutoSave());
	isSaving = $state(false);
	/** What the last auto-save uploaded, so the Cloud Save tab shows it without downloading it back. */
	lastSaved = $state.raw<CloudSaveInfo | null>(null);
	lastSaveTime = $state(0);

	shouldAutoSave = $derived(this.enabled && supabaseAuth.isAuthenticated);

	init() {
		$effect(() => {
			setItem(KEY, this.enabled ? 'on' : 'off');
		});

		$effect(() => {
			if (!this.shouldAutoSave) return;
			const timer = setInterval(() => this.performAutoSave(), 30_000);
			return () => clearInterval(timer);
		});
	}

	performAutoSave() {
		return this.#upload(() => supabaseAuth.saveGameToCloud(gameManager.getCurrentState(), true));
	}

	/** Called as the tab hides, which on phones is often the last moment the page runs before it is closed or discarded. */
	flush() {
		if (this.shouldAutoSave) this.#upload(() => supabaseAuth.flushSaveToCloud(gameManager.getCurrentState()));
	}

	/** Never overwrites a cloud save another device wrote in the meantime, the player picks which progress to keep. */
	async #upload(send: () => Promise<CloudSaveInfo | null>) {
		if (this.isSaving || supabaseAuth.cloudConflict) return;
		this.isSaving = true;

		try {
			const saved = await send();
			if (!saved) {
				toastStore.warning({
					action: () => ui.openSettings('cloud'),
					actionLabel: 'Open Cloud Save',
					duration: 12_000,
					message: 'Your cloud save changed on another device. Auto-save is paused until you load it or save this device over it.',
					title: 'Cloud Save Changed',
				});
				return;
			}
			this.lastSaved = saved;
			this.lastSaveTime = Date.now();
		} catch (error) {
			console.warn('Auto-save failed:', error);
		} finally {
			this.isSaving = false;
		}
	}
}

export const autoSave = new AutoSaveStore();
