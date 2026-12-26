import { getJSON, setItem } from '#helpers/safeLocalStorage.js';
import { supabaseAuth } from '#stores/supabaseAuth.svelte.js';
import type { GameMessage } from '#lib/types/supabase.js';

class RemoteMessageStore {
	message = $state.raw<GameMessage | null>(null);
	dismissedIds = $state.raw<string[]>([]);
	isVisible = $state(true);

	/** Banner height in rem, one 1.5rem row per 100 visible characters, so a long message does not overflow the bar. Zero when nothing is shown. */
	bannerHeightRem = $derived.by(() => {
		if (!this.message || !this.isVisible) return 0;
		const visibleLength = this.message.message_html.replace(/<[^>]*>/g, '').length;
		return 1.5 * Math.max(1, Math.ceil(visibleLength / 100));
	});

	/** Polls the active message once the Supabase client exists. */
	init() {
		this.dismissedIds = getJSON<string[]>('dismissed_messages', []);

		$effect(() => {
			if (!supabaseAuth.supabase) return;
			this.#fetchMessage();
			const timer = setInterval(() => this.#fetchMessage(), 120_000);
			return () => clearInterval(timer);
		});
	}

	async #fetchMessage() {
		if (!supabaseAuth.supabase) return;

		try {
			const { data, error } = await supabaseAuth.supabase
				.from('game_messages')
				.select('*')
				.eq('is_active', true)
				.order('created_at', { ascending: false })
				.limit(1)
				.maybeSingle();

			if (error) {
				if (error.code !== '42P01') {
					console.error('Error fetching remote message:', error);
				}
				return;
			}

			if (data) {
				const isNewMessage = data.id !== this.message?.id;
				this.message = data;
				if (isNewMessage) {
					this.isVisible = !this.dismissedIds.includes(data.id);
				}
			} else {
				this.message = null;
			}
		} catch (err) {
			console.error('Failed to fetch remote message:', err);
		}
	}

	dismiss() {
		if (!this.message) return;
		const newDismissedIds = [...new Set([...this.dismissedIds, this.message.id])];
		this.dismissedIds = newDismissedIds;
		setItem('dismissed_messages', JSON.stringify(newDismissedIds));
		this.isVisible = false;
	}

	show() {
		this.isVisible = true;
	}
}

export const remoteMessage = new RemoteMessageStore();
