import { dev } from '$app/env';
import { isNoiseError } from '#helpers/errorNoise.js';
import { stripUrlDetails } from '#helpers/perf/perfIncidents.js';
import { supabaseAdmin } from '#lib/server/supabase.server.js';
import type { Json } from '#lib/types/supabase.js';

interface ServerErrorReport {
	browserInfo?: Record<string, unknown> | null;
	errorMessage: string;
	gameState?: Record<string, unknown> | null;
	stackTrace?: string | null;
	url?: string | null;
	userId?: string | null;
}

const DEDUP_WINDOW_MINUTES = 5;

async function isDuplicateError(errorMessage: string, stackTrace: string | null): Promise<boolean> {
	const windowStart = new Date(Date.now() - DEDUP_WINDOW_MINUTES * 60 * 1000).toISOString();

	const { data } = await supabaseAdmin
		.from('error_logs')
		.select('id')
		.eq('error_message', errorMessage)
		.eq('stack_trace', stackTrace || '')
		.gte('created_at', windowStart)
		.limit(1);

	return (data?.length ?? 0) > 0;
}

/** Only the addresses in a text are cleaned, so a message such as `Unexpected token '?'` stays whole. */
function stripAddresses(text: string): string {
	return text.replace(/https?:\/\/\S+/g, stripUrlDetails);
}

/** The Discord notification is a Postgres trigger on the insert. */
export async function logError(report: ServerErrorReport): Promise<{ id: string } | null> {
	if (dev) {
		console.log('[ErrorHandler] Skipping error log in dev mode:', report.errorMessage.substring(0, 50));
		return null;
	}

	const { browserInfo, gameState, userId } = report;
	/** Addresses can carry sign-in tokens in their query or fragment: `/callback`, and tabs on an older build send them as they are. */
	const errorMessage = stripAddresses(report.errorMessage);
	const stackTrace = report.stackTrace && stripAddresses(report.stackTrace);
	const url = report.url?.split(/[?#]/)[0];

	/** Filtered here as well so reports from builds that predate the client-side filter stay out of Discord. */
	if (isNoiseError(errorMessage, stackTrace ?? null)) return null;

	if (await isDuplicateError(errorMessage, stackTrace || null)) return null;

	const { data, error: dbError } = await supabaseAdmin
		.from('error_logs')
		.insert({
			browser_info: browserInfo as Json,
			error_message: errorMessage,
			game_state: gameState as Json,
			stack_trace: stackTrace,
			url,
			user_id: userId
		})
		.select('id')
		/** No row comes back when the database drops the report over its daily cap. */
		.maybeSingle();

	if (dbError) {
		console.error('[ErrorHandler] Failed to insert error log:', dbError);
		return null;
	}

	return data;
}
