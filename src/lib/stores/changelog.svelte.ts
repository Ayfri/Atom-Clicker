import { SAVE_KEY } from '#helpers/save/saves.js';
import { getItem, setItem } from '#helpers/safeLocalStorage.js';
import { latestBigUpdate } from '#lib/changelog.js';

const BIG_UPDATE_KEY = 'atom-clicker-big-update-seen';
const KEY = 'atom-clicker-changelog-seen';

class ChangelogStore {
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
}

export const changelog = new ChangelogStore();
