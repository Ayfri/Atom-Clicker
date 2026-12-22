import { browser } from '$app/env';
import { SAVE_KEY } from '#helpers/save/saves.js';
import { getItem, setItem } from '#helpers/safeLocalStorage.js';
import { latestBigUpdate } from '#lib/changelog.js';

const BIG_UPDATE_KEY = 'atom-clicker-big-update-seen';
const KEY = 'atom-clicker-changelog-seen';
/** A request still unanswered after this long may have shown nothing. */
const PROMPT_MS = 1500;

class ChangelogStore {
	/** `unsupported` in an embed on another site, and on iOS outside the installed app. */
	notifications = $state<'unsupported' | NotificationPermission>(
		browser && window.parent === window && 'Notification' in window && 'serviceWorker' in navigator ? Notification.permission : 'unsupported',
	);
	/** Asked without getting an answer. Chrome can swallow the prompt on its own (a site few accept, a player who often refuses) and gives no way to tell. */
	promptMissed = $state(false);
	#seen = $state(getItem(KEY));

	/** A player without a save starts with the current changelog read, so only returning players get the dot and the big update notice. */
	constructor() {
		if (this.#seen === null && getItem(SAVE_KEY) === null) {
			this.markSeen();
			this.takeBigUpdate();
		}
	}

	get unread() {
		return this.#seen !== __CHANGELOG_VERSION__;
	}

	markSeen() {
		this.#seen = __CHANGELOG_VERSION__;
		setItem(KEY, __CHANGELOG_VERSION__);
	}

	/** The big update this player has not been told about yet, once: kept apart from `unread`, a small release right after it must not hide it. */
	takeBigUpdate(): string | null {
		if (!__BIG_UPDATE__ || getItem(BIG_UPDATE_KEY) === __BIG_UPDATE__) return null;
		setItem(BIG_UPDATE_KEY, __BIG_UPDATE__);
		return __BIG_UPDATE__;
	}

	/** The big update deployed since this tab loaded, read from the new build's changelog. */
	async waitingBigUpdate(): Promise<string | null> {
		try {
			const name = latestBigUpdate(await (await fetch('/Changelog.md', { cache: 'no-store' })).text());
			return name && name !== __BIG_UPDATE__ ? name : null;
		} catch {
			return null;
		}
	}

	/** Only from a click: browsers refuse, or hide for good, a prompt nothing on the page asked for. */
	async askNotifications() {
		const timer = setTimeout(() => (this.promptMissed = true), PROMPT_MS);
		/** Allowing the site from the browser's own menu answers no request, only this event. */
		navigator.permissions.query({ name: 'notifications' }).then(status => (status.onchange = () => this.#readPermission()));
		await Notification.requestPermission();
		clearTimeout(timer);
		this.#readPermission();
	}

	#readPermission() {
		this.notifications = Notification.permission;
		this.promptMissed = this.notifications !== 'granted';
	}

	/** A system notification, for a player who is on another tab or app: the one looking at the game has the toast. Through the service worker, phones refuse `new Notification`. */
	async notifyBigUpdate(name: string) {
		if (this.notifications !== 'granted' || document.hasFocus()) return;
		const registration = await navigator.serviceWorker.getRegistration();
		await registration?.showNotification(`${name} is out`, {
			body: 'A big Atom Clicker update is waiting. Your progress is saved.',
			icon: '/icons/icon-192.png',
			tag: 'big-update',
		});
	}
}

export const changelog = new ChangelogStore();
