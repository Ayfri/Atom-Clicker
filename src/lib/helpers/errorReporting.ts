import { browser, dev } from '$app/env';
import { page } from '$app/state';
import { CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
import { type BrowserInfo, getBrowserInfo, isCrawler } from '#helpers/clientInfo.js';
import { isNoiseError } from '#helpers/errorNoise.js';

interface ErrorReport {
	browserInfo: BrowserInfo | null;
	errorMessage: string;
	gameState: Record<string, unknown> | null;
	stackTrace: string | null;
	url: string | null;
}

const recentErrorHashes = new Set<string>();
const DEDUP_WINDOW = 5 * 60 * 1000;

/** Zaraz frames carry a `?z=<base64>` payload that encodes the player's referrer and inflates the field. */
function sanitizeStackTrace(stackTrace: string | null): string | null {
	if (!stackTrace) return null;
	return stackTrace.replace(/\?z=[^\s):]*/g, '');
}

function isDuplicateError(errorMessage: string, stackTrace: string | null): boolean {
	const hash = `${errorMessage}::${stackTrace?.substring(0, 500) || ''}`;
	if (recentErrorHashes.has(hash)) return true;

	recentErrorHashes.add(hash);
	setTimeout(() => recentErrorHashes.delete(hash), DEDUP_WINDOW);
	return false;
}

/**
 * An allow-list rather than the whole state, so the payload stays small and a newly saved field never leaks in by accident.
 * The game is imported on demand: this module starts with every page, and the text pages load without the game.
 */
async function captureGameState(): Promise<Record<string, unknown> | null> {
	if (!browser) return null;

	try {
		const { gameManager } = await import('#helpers/managers/GameManager.svelte.js');
		const state = gameManager.getCurrentState();
		const amount = (currency: CurrencyName) => state.currencies?.[currency]?.amount ?? 0;

		return {
			achievements: state.achievements?.length ?? 0,
			activePowerUps: state.activePowerUps?.length ?? 0,
			atoms: amount(CurrenciesTypes.ATOMS),
			generators: Object.fromEntries(
				Object.entries(state.generators || {}).flatMap(([key, generator]) => (generator ? [[key, { count: generator.count, level: generator.level }] as const] : [])),
			),
			electronizes: state.totalElectronizesAllTime ?? 0,
			electrons: amount(CurrenciesTypes.ELECTRONS),
			excitedPhotons: amount(CurrenciesTypes.EXCITED_PHOTONS),
			higgsBoson: amount(CurrenciesTypes.HIGGS_BOSON),
			highestAPS: state.highestAPS ?? 0,
			inGameTime: state.inGameTime ?? 0,
			photons: amount(CurrenciesTypes.PHOTONS),
			protonises: state.totalProtonisesAllTime ?? 0,
			protons: amount(CurrenciesTypes.PROTONS),
			radiationMass: state.radiation?.mass ?? 0,
			radiationUnlocked: state.radiation?.unlocked ?? false,
			/** Every realm stays mounted, so this is the visible one only. */
			realm: state.selectedRealmId ?? null,
			saveTampered: gameManager.integrityFlagged,
			saveWarnings: gameManager.saveIntegrityWarnings,
			skillUpgrades: state.skillUpgrades?.length ?? 0,
			totalClicks: state.totalClicksAllTime ?? 0,
			totalXP: state.totalXP ?? 0,
			upgrades: state.upgrades?.length ?? 0,
			version: state.version
		};
	} catch {
		return null;
	}
}

export async function reportError(error: Error | string): Promise<void> {
	if (!browser) return;

	if (dev) {
		console.log('[ErrorReporting] Skipping error report in dev mode:', error);
		return;
	}

	if (isCrawler()) return;

	try {
		const errorMessage = error instanceof Error ? error.message : error;
		const stackTrace = sanitizeStackTrace(error instanceof Error ? (error.stack ?? null) : null);
		if (isNoiseError(errorMessage, stackTrace) || isDuplicateError(errorMessage, stackTrace)) return;

		/** The text pages have no game nor session to describe, and importing either would download the whole engine. */
		const inGame = !page.route.id?.startsWith('/(site)');
		const report: ErrorReport = {
			browserInfo: getBrowserInfo(),
			errorMessage,
			gameState: inGame ? await captureGameState() : null,
			stackTrace,
			/** Without query nor fragment, which can carry sign-in tokens. */
			url: window.location.origin + window.location.pathname,
		};

		/** The server attributes the report to the session behind this token, so an unauthenticated report stays anonymous. */
		const authHeaders = inGame ? await (await import('#stores/supabaseAuth.svelte.js')).supabaseAuth.authHeaders().catch(() => ({})) : {};

		await fetch('/api/errors', {
			body: JSON.stringify(report),
			headers: { ...authHeaders, 'Content-Type': 'application/json' },
			method: 'POST'
		});
	} catch {
		console.error('[ErrorReporting] Failed to report error');
	}
}

/**
 * Errors thrown by extension content scripts fail `instanceof Error` (other realm), and `new Error(String(reason))`
 * would stamp our own frame on them, so the original message and stack are carried over as-is.
 */
function toReportable(reason: unknown): Error | string {
	if (reason instanceof Error) return reason;
	if (reason && typeof reason === 'object' && 'message' in reason && typeof reason.message === 'string') {
		const error = new Error(reason.message);
		error.stack = 'stack' in reason && typeof reason.stack === 'string' ? reason.stack : undefined;
		return error;
	}
	return String(reason);
}

export function initGlobalErrorHandlers(): void {
	if (!browser) return;

	window.addEventListener('unhandledrejection', (event) => {
		reportError(toReportable(event.reason));
	});

	window.addEventListener('error', (event) => {
		/** Script loading errors carry no error object and nothing actionable. */
		if (!event.error) return;
		reportError(event.error);
	});
}
