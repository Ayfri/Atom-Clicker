import { IncidentKinds, incidentKind } from '#helpers/perf/perfIncidents.js';
import { BAD_WINDOWS, isDegraded, JANK_MIN_FRAMES, JANK_RATIO_BAD, LAG_BAD_MS, rankSources } from '#helpers/perf/perfStats.js';
import type { IncidentKind, PerfIncident, PerfWindow, SessionGame, SessionPerf, SessionProblem } from '#lib/types/session.js';

interface SessionVerdict {
	cause: string | null;
	degraded: boolean;
	problem: SessionProblem | null;
	summary: string | null;
}

/** A player feels a session from this share of its visible time blocked or of janky frames, or from a timer lag past `LAG_BAD_MS`. */
const FELT_BLOCKED_SHARE = 0.01;
const FELT_JANK_RATIO = 0.05;
const MAX_CAUSE = 80;
const MAX_MOMENTS = 5;
/** Discord embed descriptions stop at 4096 characters. */
const MAX_SUMMARY = 3_500;
/** Below this much blocked time the session is judged on its steady timer lag and frame jank instead. */
const MIN_BLOCKED_MS = 1_000;
/** A breakdown that leaves at least this much, and a quarter of the incident, unexplained shows a `rest`. */
const MIN_REST_MS = 100;
const MOMENTS_HEADER = '\n\nWorst moments';
const SCRIPTS_SHOWN = 2;
const SOURCES_SHOWN = 4;
const SPANS_SHOWN = 2;
/** The cause of a block that no script and no named call explains. */
const UNATTRIBUTED = 'unattributed';

/** The order breaks ties between kinds that blocked the same time. */
const KINDS = [IncidentKinds.INPUT, IncidentKinds.FREEZE, IncidentKinds.STALL, IncidentKinds.FRAME] as const;

const KIND_NOUNS: Record<IncidentKind, readonly [string, string]> = {
	[IncidentKinds.FRAME]: ['long frame', 'long frames'],
	[IncidentKinds.FREEZE]: ['freeze', 'freezes'],
	[IncidentKinds.INPUT]: ['slow interaction', 'slow interactions'],
	[IncidentKinds.STALL]: ['stall', 'stalls'],
};

const KIND_PROBLEMS: Record<IncidentKind, SessionProblem> = {
	[IncidentKinds.FRAME]: 'render-bound',
	[IncidentKinds.FREEZE]: 'freezes',
	[IncidentKinds.INPUT]: 'slow-interactions',
	[IncidentKinds.STALL]: 'low-frame-rate',
};

const PROBLEM_LABELS: Record<SessionProblem, string> = {
	freezes: 'Freezes',
	'low-frame-rate': 'Low frame rate',
	'render-bound': 'Render bound',
	'slow-interactions': 'Slow interactions',
};

/**
 * Client text goes into one backtick span with no backtick, control character or line break inside: Discord parses neither
 * mentions nor links there, so a name like `@everyone` or `https://evil` stays inert.
 */
const code = (text: string, max: number) => `\`${text.replace(/[\p{Cc}\p{Cf}`]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max) || '?'}\``;

const duration = (ms: number) => (ms < 1_000 ? `${Math.round(ms)} ms` : `${(ms / 1_000).toFixed(ms < 10_000 ? 1 : 0)} s`);

const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1_000) % 60).padStart(2, '0')}`;

const percent = (share: number) => `${(share * 100).toFixed(1)}%`;

const plural = (count: number, [one, many]: readonly [string, string]) => `${count} ${count === 1 ? one : many}`;

const invokerName = (invoker: string) => invoker.replace(/^event-listener:/, '');

/** Render time against script time over a set of incidents, taken from the best breakdown each one has. */
function renderDominates(incidents: readonly PerfIncident[]): boolean {
	let js = 0;
	let render = 0;
	for (const incident of incidents) {
		if (incident.loaf) {
			js += incident.loaf.scriptMs;
			render += incident.loaf.styleLayoutMs;
		} else if (incident.input) {
			js += incident.input.processingMs;
			render += incident.input.presentationMs;
		} else if (incidentKind(incident) === IncidentKinds.FRAME) {
			render += incident.durationMs;
		}
	}
	return render > 0 && render >= 2 * js;
}

/** Steady jank with a late timer is the main thread being busy, with an on-time timer it is rendering. */
function steadyProblem(lagMs: number, jank: number): SessionProblem | null {
	if (jank >= JANK_RATIO_BAD) return lagMs <= 50 ? 'render-bound' : 'low-frame-rate';
	return lagMs > LAG_BAD_MS ? 'low-frame-rate' : null;
}

/** Too few frames say nothing about jank. */
const jankShare = ({ frameCount, frameJankCount }: PerfWindow) => (frameCount >= JANK_MIN_FRAMES ? frameJankCount / frameCount : 0);

/**
 * The cause that blocked the most time. It never holds the player's last action, a target like `tap:Rock Lv 3` changes per session
 * and would keep the alerts from grouping sessions by cause.
 */
function heaviestCause(incidents: readonly PerfIncident[], causeOf: (incident: PerfIncident) => string): string | null {
	const blocked = new Map<string, number>();
	for (const incident of incidents) blocked.set(causeOf(incident), (blocked.get(causeOf(incident)) ?? 0) + incident.durationMs);
	return [...blocked].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** What ran inside a block: its longest script, else its longest named call. */
function scriptCause({ loaf, sources }: PerfIncident): string {
	const script = loaf?.scripts.toSorted((a, b) => b.durationMs - a.durationMs)[0];
	if (script) return `${invokerName(script.invoker)}${script.fn ? ` (${script.fn})` : ''}`;
	return sources.toSorted((a, b) => b.ms - a.ms)[0]?.name ?? UNATTRIBUTED;
}

/** Rendering has no script to blame, it is named by where it happens. */
const renderCause = ({ modal, realm }: Pick<PerfIncident, 'modal' | 'realm'>) => `${modal || `${realm} realm`} > render`;

/** The cause is stored and compared by the throttle, so it keeps plain characters only. */
const cleanCause = (cause: string | null) => cause?.replace(/[^\w :@.#>()-]/g, '').slice(0, MAX_CAUSE) || null;

const restText = (restMs: number, durationMs: number) => (restMs >= MIN_REST_MS && restMs * 4 >= durationMs ? `, rest ${duration(restMs)}` : '');

function momentText(incident: PerfIncident, index: number): string {
	const lines = [
		`${index + 1}. **${duration(incident.durationMs)}** at ${clock(incident.atMs)}${incident.action ? ` after ${code(incident.action, 80)}` : ''}, ${incident.realm} realm${incident.modal ? `, modal ${code(incident.modal, 40)}` : ''}`,
	];

	const { input, loaf } = incident;
	if (input) {
		const rest = incident.durationMs - input.delayMs - input.processingMs - input.presentationMs;
		lines.push(`   delay ${duration(input.delayMs)}, handlers ${duration(input.processingMs)}, presentation ${duration(input.presentationMs)}${restText(rest, incident.durationMs)}`);
	} else if (loaf) {
		const rest = incident.durationMs - loaf.scriptMs - loaf.styleLayoutMs - loaf.otherMs;
		lines.push(`   script ${duration(loaf.scriptMs)}, style/layout ${duration(loaf.styleLayoutMs)}, other ${duration(loaf.otherMs)} (blocking ${duration(loaf.blockingMs)})${restText(rest, incident.durationMs)}`);
	}

	const scripts = (incident.loaf?.scripts ?? []).slice(0, SCRIPTS_SHOWN).map(({ durationMs, file, fn, invoker }) =>
		[code(invokerName(invoker), 80), fn && code(fn, 60), file && `(${code(file, 60)})`, duration(durationMs)].filter(Boolean).join(' '),
	);
	const spans = incident.sources.slice(0, SPANS_SHOWN).map(({ ms, name }) => `named ${code(name, 40)} ${duration(ms)}`);
	if (scripts.length + spans.length > 0) lines.push(`   ${[...scripts, ...spans].join(', ')}`);

	return lines.join('\n');
}

function buildSummary(perf: SessionPerf, game: SessionGame, problem: SessionProblem | null, cause: string | null): string {
	const { blocked, commitLagP95Ms, ignored, jankRatio, visibleMs } = perf.totals;
	const count = KINDS.reduce((sum, kind) => sum + blocked[kind].count, 0);
	const blockedMs = KINDS.reduce((sum, kind) => sum + blocked[kind].ms, 0);
	const parts = KINDS.filter(kind => blocked[kind].count > 0).map(kind => plural(blocked[kind].count, KIND_NOUNS[kind]));

	const head = [`**${problem ? PROBLEM_LABELS[problem] : 'Unclassified'}**${cause ? `: ${code(cause, MAX_CAUSE)}` : ''}`];
	if (count > 0) head.push(`${plural(count, ['incident', 'incidents'])} blocked ${duration(blockedMs)} of ${duration(visibleMs)} visible: ${parts.join(', ')}`);

	const share = (totalMs: number) => percent(visibleMs > 0 ? totalMs / visibleMs : 0);
	const sources = rankSources(perf.sources, SOURCES_SHOWN).map(({ name, totalMs }) => `${code(name, 40)} ${share(totalMs)}`);
	const steady = `Steady load: timer lag p95 ${Math.round(commitLagP95Ms)} ms, ${percent(jankRatio)} janky frames${sources.length ? `, main thread ${sources.join(', ')}` : ''}${ignored.count > 0 ? `, ${plural(ignored.count, ['idle gap', 'idle gaps'])} ignored (${duration(ignored.ms)})` : ''}`;

	const context = [
		`${game.realm} realm`,
		...(game.modal ? [`${code(game.modal, 40)} open`] : []),
		plural(game.protonises, ['Protonize', 'Protonizes']),
		game.level === null ? 'levels locked' : `level ${Math.round(game.level)}`,
		`${plural(game.canvases, ['canvas', 'canvases'])} (${(game.canvasBytes / 1_048_576).toFixed(1)} MB)`,
		game.animations === null ? '? animations' : plural(game.animations, ['animation', 'animations']),
		plural(game.glows, ['glow', 'glows']),
		plural(game.backdrops, ['blur', 'blurs']),
	];

	const tail = `\n\n${steady}\nContext: ${context.join(', ')}`;
	const summary = head.join('\n');
	let moments = '';
	const worst = perf.incidents.toSorted((a, b) => b.durationMs - a.durationMs).slice(0, MAX_MOMENTS);
	for (const [index, incident] of worst.entries()) {
		const next = `${moments}\n${momentText(incident, index)}`;
		if (summary.length + MOMENTS_HEADER.length + next.length + tail.length > MAX_SUMMARY) break;
		moments = next;
	}
	return summary + (moments && MOMENTS_HEADER + moments) + tail;
}

/**
 * The problem, cause, summary and degraded flag of a session, computed here so the SQL trigger only throttles and posts.
 * A session the player can't feel has no problem and is not degraded, so a few hitches in hours of smooth play don't count.
 * A steady slowdown always does: a game that gets slow after hours is a real problem, which the session totals dilute.
 * The problem is the most blocked kind past 1 s, else steady lag or jank.
 */
export function judgeSession(perf: SessionPerf, game: SessionGame): SessionVerdict {
	const { blocked, commitLagP95Ms, jankRatio, visibleMs } = perf.totals;
	const blockedMs = KINDS.reduce((sum, kind) => sum + blocked[kind].ms, 0);
	const slowWindows = perf.evidence.filter(window => steadyProblem(window.commitLagP95Ms, jankShare(window))).length;
	const felt = slowWindows >= BAD_WINDOWS || blockedMs / visibleMs >= FELT_BLOCKED_SHARE || jankRatio >= FELT_JANK_RATIO || commitLagP95Ms > LAG_BAD_MS;

	let problem: SessionProblem | null = null;
	let cause: string | null = null;
	if (felt && blockedMs >= MIN_BLOCKED_MS) {
		const kind = KINDS.reduce((best, next) => (blocked[next].ms > blocked[best].ms ? next : best));
		const ofKind = perf.incidents.filter(incident => incidentKind(incident) === kind);
		const incidents = ofKind.length > 0 ? ofKind : perf.incidents;
		problem = kind !== IncidentKinds.FREEZE && renderDominates(ofKind) ? 'render-bound' : KIND_PROBLEMS[kind];
		cause = heaviestCause(incidents, problem === 'render-bound' ? renderCause : scriptCause);
	} else if (felt) {
		/** The evidence windows are the ones that made the session degraded, the session totals dilute a late slow stretch. */
		problem =
			steadyProblem(Math.max(0, ...perf.evidence.map(window => window.commitLagP95Ms)), Math.max(0, ...perf.evidence.map(jankShare))) ??
			steadyProblem(commitLagP95Ms, jankRatio);
		cause = problem === 'low-frame-rate' ? (rankSources(perf.sources, 1)[0]?.name ?? null) : problem === 'render-bound' ? renderCause(game) : null;
	}

	const cleaned = cleanCause(cause);
	return { cause: cleaned, degraded: felt && isDegraded(perf.evidence), problem, summary: buildSummary(perf, game, problem, cleaned) };
}
