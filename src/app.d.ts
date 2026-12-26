/// <reference types="svelte" />
/// <reference types="vite/client" />

declare global {
	/** Name of the newest big update in this build. */
	const __BIG_UPDATE__: string;
	const __CHANGELOG_VERSION__: string;

	namespace App {
		interface Error {
			message: string;
			/** Only filled in dev, so the error page shows the trace without it ever reaching players. */
			stack?: string;
		}

		interface PageData {
			/** Head tags of a text page, the game keeps the defaults of `SEO.svelte`. */
			meta?: {
				description: string;
				/** Path of a 1600x900 picture shown when the page is shared, instead of the game's. */
				image?: string;
				noindex?: boolean;
				title: string;
			};
		}
	}

	/** Chromium only: fired when the page can be installed as an app, `prompt()` needs a user gesture and works once per event. */
	interface BeforeInstallPromptEvent extends Event {
		platforms: string[];
		prompt(): Promise<void>;
		userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
	}

	interface WindowEventMap {
		appinstalled: Event;
		beforeinstallprompt: BeforeInstallPromptEvent;
	}

	interface Window {
		/** gtag.js opt-out flags, `ga-disable-<measurement id>`. */
		[optOut: `ga-disable-${string}`]: boolean;
		dataLayer: unknown[];
		/** Google Identity Services, set once `https://accounts.google.com/gsi/client` loads. */
		google?: {
			accounts: {
				id: {
					cancel: () => void;
					initialize: (config: {
						callback: (response: { credential: string }) => void;
						client_id: string;
						context: 'signin' | 'signup' | 'use';
						itp_support: boolean;
						nonce: string;
						use_fedcm_for_prompt: boolean;
					}) => void;
					prompt: () => void;
				};
			};
		};
		gtag: (...args: unknown[]) => void;
		/** Caught by the inline script of `app.html`, before the install store exists. */
		installPrompt?: BeforeInstallPromptEvent;
	}
}

declare module 'svelte/elements' {
	interface SvelteWindowAttributes {
		/** Dispatched by the dev tools to spawn a Higgs Boson right away. */
		'onforce-bonus'?: (event: Event) => void;
	}
}

export {};
