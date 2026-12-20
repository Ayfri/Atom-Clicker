<script lang="ts">
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { getItem } from '#helpers/safeLocalStorage.js';
	import { SAVE_KEY, SAVE_VERSION } from '#helpers/save/saves.js';
	import { statsConfig } from '#helpers/stats.js';
	import type { StateFix } from '#lib/types/audit.js';
	import type { GameState } from '#lib/types/game.js';
	import { formatNumber } from '#lib/utils.js';
	import { supabaseAuth } from '#stores/supabaseAuth.svelte.js';
	import { toastStore } from '#stores/toasts.svelte.js';
	import { integrityCheck } from '../integrity.svelte.js';
	import NumberInput from '../NumberInput.svelte';
	import Section from '../Section.svelte';
	import { btn, btnAccent, btnDanger, field, reloadWithSave, snapshots } from '../shared.svelte.js';

	const saveSize = $derived.by(() => {
		gameManager.lastSave;
		return getItem(SAVE_KEY)?.length ?? 0;
	});

	async function copy(text: string, what: string) {
		await navigator.clipboard.writeText(text);
		toastStore.success({ duration: 2000, message: `${what} copied to the clipboard.`, title: 'DevTools' });
	}

	function download() {
		const url = URL.createObjectURL(new Blob([JSON.stringify(gameManager.getCurrentState(), null, 2)], { type: 'application/json' }));
		Object.assign(document.createElement('a'), { download: `atom-clicker-${new Date().toISOString().slice(0, 19)}.json`, href: url }).click();
		URL.revokeObjectURL(url);
	}

	function jsonError(text?: string | null): string | null {
		if (!text) return null;
		try {
			JSON.parse(text);
			return null;
		} catch (error) {
			return (error as Error).message;
		}
	}

	let importText = $state<string | null>(null);
	const importError = $derived(jsonError(importText));

	let snapshotName = $state('');

	/** Reads one field instead of `getCurrentState()`, so each row only re-renders when its own value changes and not on every tick. */
	function read(key: string): unknown {
		if (key === 'radiation') return radiationManager.getState();
		if (key === 'selectedRealmId') return realmManager.selectedRealmId;
		if (key === 'tutorial') return gameManager.tutorialManager.state;
		return (gameManager as unknown as Record<string, unknown>)[key];
	}

	let query = $state('');
	const keys = $derived(Object.keys(statsConfig).filter(key => key.toLowerCase().includes(query.trim().toLowerCase())));
	let editing = $state.deep<{ key: string; text: string } | null>(null);
	const editError = $derived(jsonError(editing?.text));

	/** `loadSaveData` already knows how to route the odd keys (settings merge, radiation, tutorial, selected realm). */
	function write(key: string, value: unknown) {
		gameManager.loadSaveData({ [key]: value } as Partial<GameState>);
		gameManager.syncUnlocks();
	}

	const report = $derived(integrityCheck.report);
	const checked = $derived(report?.status === 'checked' ? report : null);

	const fixTarget = (fix: StateFix) => ('currency' in fix ? `${fix.currency}.${fix.field}` : fix.key);
	/** Dates read as dates, and 0 for a run start means the save doesn't know it. */
	function fixValue(fix: StateFix, value: number): string {
		if ('currency' in fix || (fix.key !== 'runStartedAt' && fix.key !== 'startDate')) return formatNumber(value);
		return value === 0 ? 'unknown' : new Date(value).toLocaleString();
	}

	let rawJson = $state<string | null>(null);
	let cloudJson = $state<string | null>(null);

	async function fetchCloud() {
		cloudJson = 'Loading...';
		const supabase = supabaseAuth.supabase;
		const user = supabase && (await supabase.auth.getUser()).data.user;
		if (!supabase || !user) return (cloudJson = 'Not signed in');
		const { data, error } = await supabase.from('profiles').select('*').eq('id', user.id).single();
		cloudJson = error ? error.message : JSON.stringify(data, null, 2);
	}
</script>

<Section title="Local save">
	<div class="mb-2 flex flex-wrap gap-x-3 font-mono text-[12px] text-white/50">
		<span>v{SAVE_VERSION}</span>
		<span>{(saveSize / 1024).toFixed(1)} KB</span>
		<span>saved {new Date(gameManager.lastSave).toLocaleTimeString()}</span>
		{#if gameManager.integrityFlagged}<span class="text-red-400">integrity flagged</span>{/if}
	</div>
	{#each gameManager.saveIntegrityWarnings as warning (warning)}
		<p class="mb-1 text-[12px] text-yellow-300/80">{warning}</p>
	{/each}
	<div class="flex flex-wrap gap-1">
		<button class={btnAccent} onclick={() => gameManager.save()}>Save now</button>
		<button class={btn} onclick={() => copy(getItem(SAVE_KEY) ?? '', 'Stored save')}>Copy stored</button>
		<button class={btn} onclick={download}>Download JSON</button>
		<button class={btn} onclick={() => (importText = importText === null ? '' : null)}>Import</button>
		<button class="{btnDanger} ml-auto" onclick={() => confirm('Wipe the local save and reload?') && reloadWithSave(null)}>Hard reset</button>
	</div>
	{#if importText !== null}
		<textarea aria-label="Save to import" bind:value={importText} class="{field} mt-2 h-24 resize-y" placeholder="Paste a stored save or a raw state JSON"></textarea>
		<div class="mt-1 flex items-center gap-2">
			<span class="flex-1 truncate text-[12px] text-red-300">{importError ?? ''}</span>
			<button class={btnAccent} disabled={!importText || !!importError} onclick={() => reloadWithSave(importText)}>Load and reload</button>
		</div>
	{/if}
</Section>

<Section title="Leaderboard check">
	<div class="flex flex-wrap gap-1">
		<button class={btn} disabled={integrityCheck.busy} onclick={() => integrityCheck.run()}>Check integrity</button>
		<button class={btnAccent} disabled={integrityCheck.busy || !integrityCheck.fixable} onclick={() => integrityCheck.fix()}>Fix</button>
	</div>
	<p class="mt-1.5 font-mono text-[11px]">
		{#if integrityCheck.error}
			<span class="text-red-400">{integrityCheck.error}</span>
		{:else if report?.status === 'outdated'}
			<span class="text-yellow-300/80">outdated, reload</span>
		{:else if report?.status === 'malformed'}
			<span class="text-red-400">malformed</span>
		{:else if checked}
			{const time = $derived(new Date(integrityCheck.checkedAt).toLocaleTimeString())}
			{#if checked.issues.length === 0}
				<span class="text-green-400">checked {time}, passes</span>
			{:else}
				<span class="text-red-400">checked {time}, {checked.issues.length} {checked.issues.length === 1 ? 'issue' : 'issues'}</span>
			{/if}
		{:else}
			<span class="text-white/40">not checked yet</span>
		{/if}
	</p>
	{#if integrityCheck.storedTampered}<p class="mt-1 text-[11px] text-red-400">stored save signature mismatch</p>{/if}
	{#if checked}
		{#if checked.checks.length > 0}
			<div class="mt-1.5 grid grid-cols-[1fr_auto_auto] gap-x-3 gap-y-0.5 font-mono text-[11px]">
				{#each checked.checks as check (check.id + check.label)}
					<span class="min-w-0 truncate text-white/70" title="{check.id}: {check.label}">{check.id}: {check.label}</span>
					<span class="text-red-300">{check.value === null ? 'n/a' : formatNumber(check.value)}</span>
					<span class="text-white/40">{check.limit === null ? 'n/a' : `> ${formatNumber(check.limit)}`}</span>
				{/each}
			</div>
		{/if}
		{#if checked.fixes.length > 0}
			<div class="mt-1.5 flex flex-col gap-0.5 font-mono text-[11px]">
				{#each checked.fixes as fix (fixTarget(fix))}
					<div class="flex flex-wrap gap-x-2">
						<span class="text-white/70">{fixTarget(fix)}</span>
						<span class="text-white/50">{fixValue(fix, fix.from)} -> {fixValue(fix, fix.to)}</span>
					</div>
				{/each}
			</div>
		{/if}
		{#each checked.remaining as id (id)}
			<p class="mt-1 text-[11px] text-yellow-300/80">{id}: no automatic fix, edit in the State editor</p>
		{/each}
	{/if}
	<p class="mt-1.5 text-[11px] text-white/30">Checked as a first submission with an account as old as the save.</p>
</Section>

<Section title="Snapshots">
	<form
		class="flex gap-1"
		onsubmit={e => {
			e.preventDefault();
			snapshots.capture(snapshotName.trim() || `Snapshot ${snapshots.list.length + 1}`);
			snapshotName = '';
		}}
	>
		<input aria-label="Snapshot name" bind:value={snapshotName} class={field} placeholder="Name, e.g. before electronize" />
		<button class={btnAccent} type="submit">Capture</button>
	</form>
	<div class="mt-1.5 flex flex-col gap-0.5">
		{#each snapshots.list as snapshot (snapshot.date)}
			<div class="flex items-center gap-2 rounded px-1 text-xs hover:bg-white/5">
				<span class="min-w-0 flex-1 truncate text-white/80">{snapshot.name}</span>
				<span class="font-mono text-[11px] text-white/45">{new Date(snapshot.date).toLocaleString()}</span>
				<button class={btn} onclick={() => snapshots.restore(snapshot)}>Load</button>
				<button class={btn} onclick={() => snapshots.remove(snapshot.date)}>x</button>
			</div>
		{:else}
			<p class="text-[12px] text-white/45">Captures the stored save, loading one reloads the page.</p>
		{/each}
	</div>
</Section>

<Section title="State editor">
	<input aria-label="Filter keys" bind:value={query} class="{field} mb-1.5" placeholder="Filter keys" type="search" />
	<div class="flex flex-col">
		{#each keys as key (key)}
			{const value = $derived(read(key))}
			<div class="grid grid-cols-[10rem_1fr] items-center gap-2 border-b border-white/5 py-0.5 text-xs last:border-0">
				<span class="truncate font-mono text-[12px] text-white/50" title={key}>{key}</span>
				{#if typeof value === 'number'}
					<NumberInput label={key} onCommit={next => write(key, next)} {value} />
				{:else if typeof value === 'string'}
					<input aria-label={key} class={field} onchange={e => write(key, e.currentTarget.value)} {value} />
				{:else}
					<button
						class="truncate rounded px-1 text-left font-mono text-[12px] text-white/40 hover:bg-white/5 hover:text-white/70"
						onclick={() => (editing = editing?.key === key ? null : { key, text: JSON.stringify(value, null, 2) })}
					>
						{Array.isArray(value) ? `[${value.length}]` : `{${Object.keys(value ?? {}).length}}`}
						{JSON.stringify(value)?.slice(0, 80)}
					</button>
				{/if}
			</div>
			{#if editing?.key === key}
				<textarea
					aria-label="{key} JSON"
					bind:value={editing.text}
					class="{field} my-1 h-48 resize-y"
					onkeydown={e => {
						e.stopPropagation();
						if (e.key === 'Escape') editing = null;
						if (e.key === 'Enter' && e.ctrlKey && !editError && editing) {
							write(key, JSON.parse(editing.text));
							editing = null;
						}
					}}
				></textarea>
				<p class="mb-1 text-[11px] {editError ? 'text-red-300' : 'text-white/45'}">{editError ?? 'Ctrl+Enter to apply, Esc to cancel'}</p>
			{/if}
		{/each}
	</div>
</Section>

<Section collapsed title="Raw JSON">
	{#snippet actions()}
		<button class={btn} onclick={() => (rawJson = JSON.stringify(gameManager.getCurrentState(), null, 2))}>{rawJson ? 'Refresh' : 'Show'}</button>
		<button class={btn} onclick={() => copy(JSON.stringify(gameManager.getCurrentState(), null, 2), 'State JSON')}>Copy</button>
	{/snippet}
	{#if rawJson}
		<pre class="max-h-96 overflow-auto rounded bg-black/40 p-2 font-mono text-[11px] text-green-300/90">{rawJson}</pre>
	{/if}
</Section>

<Section collapsed title="Cloud profile">
	{#snippet actions()}
		<button class={btn} onclick={fetchCloud}>Fetch</button>
	{/snippet}
	{#if cloudJson}
		<pre class="max-h-96 overflow-auto rounded bg-black/40 p-2 font-mono text-[11px] text-green-300/90">{cloudJson}</pre>
	{/if}
</Section>
