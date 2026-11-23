<script lang="ts">
	import OfflineProgress from '#components/modals/OfflineProgress.svelte';
	import Currency from '#components/ui/Currency.svelte';
	import { CURRENCIES, type CurrencyName } from '#data/currencies.js';
	import { POWER_UPS } from '#data/powerUp.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { IONIZE_HOLD_SECONDS, radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
	import { applyOfflineProgress } from '#helpers/save/offlineProgress.js';
	import { formatDuration, formatNumber } from '#lib/utils.js';
	import { toastStore } from '#stores/toasts.svelte.js';
	import { ui } from '#stores/ui.svelte.js';
	import NumberInput from '../NumberInput.svelte';
	import Section from '../Section.svelte';
	import { btn, btnAccent, setCurrency } from '../shared.svelte.js';

	const currencies = Object.keys(CURRENCIES) as CurrencyName[];
	const SKIPS = [
		['1m', 60_000],
		['10m', 600_000],
		['1h', 3_600_000],
		['1d', 86_400_000],
	] as const;

	const readouts = $derived([
		['Atoms/s', formatNumber(gameManager.atomsPerSecond)],
		['Click', formatNumber(gameManager.clickPower)],
		['Global', `x${formatNumber(gameManager.globalMultiplier)}`],
		['Power-ups', `x${formatNumber(gameManager.bonusMultiplier)}`],
		['Stability', `x${gameManager.stabilityMultiplier.toFixed(2)}`],
		['Radiation', `x${formatNumber(gameManager.radiationMultiplier)}`],
		['Level', `${gameManager.playerLevel} (${gameManager.xpProgress.toFixed(0)}%)`],
		['Played', formatDuration(gameManager.inGameTime)],
	]);

	/**
	 * A starship flight, a trip, the pieces of a colony and a body study run on the wall clock, which a skip leaves alone: their timestamps
	 * move back instead, and the next tick lands, pays or finishes them if they are due.
	 */
	function advanceGalaxy(ms: number) {
		const { colonies, flight, studying, trip } = galaxyManager;
		if (studying) galaxyManager.studying = { ...studying, at: studying.at - ms };
		if (flight) galaxyManager.flight = { ...flight, arrivesAt: flight.arrivesAt - ms, departedAt: flight.departedAt - ms };
		if (trip) galaxyManager.trip = { ...trip, arrivesAt: trip.arrivesAt - ms, departedAt: trip.departedAt - ms };
		galaxyManager.colonies = colonies.map(colony => ({ ...colony, at: colony.at - ms, pieces: colony.pieces.map(piece => ({ ...piece, at: piece.at - ms })) }));
	}

	/**
	 * Runs the real tick in at most 1000 steps so achievements and reactor decay behave like played time.
	 * `inGameTime` is put back afterwards, the save plausibility check flags play time longer than the wall clock.
	 */
	function skip(ms: number) {
		advanceGalaxy(ms);
		const inGameTime = gameManager.inGameTime;
		const steps = Math.min(1000, ms / 1000);
		for (let i = 0; i < steps; i++) gameManager.tick(ms / steps);
		gameManager.inGameTime = inGameTime;
	}

	function simulateOffline() {
		advanceGalaxy(12 * 3_600_000);
		const summary = applyOfflineProgress(gameManager, 12 * 3_600_000);
		if (!summary) return toastStore.info({ message: 'Offline progress is locked or disabled in settings.', title: 'Offline progress' });
		gameManager.offlineProgressSummary = summary;
		ui.openModal(OfflineProgress);
	}

	function addPowerUp({ duration, multiplier, name }: (typeof POWER_UPS)[number]) {
		gameManager.addPowerUp({
			description: name,
			duration: duration * gameManager.powerUpDurationMultiplier,
			id: crypto.randomUUID(),
			multiplier: multiplier * gameManager.powerUpEffectMultiplier,
			name,
			startTime: Date.now(),
		});
	}
</script>

<div class="grid grid-cols-4 gap-px overflow-hidden rounded-lg bg-white/5 text-center">
	{#each readouts as [label, value] (label)}
		<div class="bg-accent-950/60 px-1 py-2">
			<div class="text-[11px] tracking-wider text-white/50 uppercase">{label}</div>
			<div class="truncate font-mono text-sm text-white">{value}</div>
		</div>
	{/each}
</div>

<Section title="Currencies">
	{#snippet actions()}
		<button class={btn} onclick={() => currencies.forEach(currency => setCurrency(currency, 1e100))}>All 1e100</button>
	{/snippet}
	<div class="grid grid-cols-[auto_1fr_auto_auto] items-center gap-x-2 gap-y-1.5">
		{#each currencies as currency (currency)}
			{const amount = $derived(gameManager.currencies[currency].amount)}
			<span class="flex items-center gap-1.5 text-xs text-white/70"><Currency name={currency} size={14} />{currency}</span>
			<NumberInput label={currency} onCommit={value => setCurrency(currency, value)} value={amount} />
			<button class={btn} onclick={() => setCurrency(currency, Math.max(amount, 1) * 10)}>x10</button>
			<button class={btn} onclick={() => setCurrency(currency, 0)}>0</button>
		{/each}
	</div>
</Section>

<Section title="Time">
	<div class="flex flex-wrap items-center gap-1">
		<span class="mr-1 text-xs text-white/50">Skip</span>
		{#each SKIPS as [label, ms] (label)}
			<button class={btnAccent} onclick={() => skip(ms)}>{label}</button>
		{/each}
		<button class="{btn} ml-auto" onclick={simulateOffline}>Offline 12h</button>
	</div>
</Section>

<Section title="Power-ups ({gameManager.activePowerUps.length} active)">
	{#snippet actions()}
		<button class={btn} onclick={() => window.dispatchEvent(new CustomEvent('force-bonus'))}>Spawn Higgs</button>
		<button class={btn} disabled={!gameManager.hasBonus} onclick={() => (gameManager.activePowerUps = [])}>Clear</button>
	{/snippet}
	<div class="flex flex-wrap gap-1">
		{#each POWER_UPS as powerUp (powerUp.name)}
			<button class={btn} onclick={() => addPowerUp(powerUp)}>
				{powerUp.name} <span class="font-mono text-white/40">x{powerUp.multiplier} {powerUp.duration / 1000}s</span>
			</button>
		{/each}
	</div>
</Section>

<Section title="Prestige">
	<div class="grid grid-cols-2 gap-1">
		<button class={btnAccent} disabled={!gameManager.canProtonise} onclick={() => gameManager.protonise()}>
			Protonise +{formatNumber(gameManager.protoniseProtonsGain)}
		</button>
		<button class={btnAccent} disabled={gameManager.electronizeElectronsGain <= 0} onclick={() => gameManager.electronize()}>
			Electronize +{formatNumber(gameManager.electronizeElectronsGain)}
		</button>
		<!-- Skips the one-minute hold above IONIZE_CPM, so the Prism can be tested without a maxed reactor. -->
		<button
			class="{btnAccent} col-span-2"
			onclick={() => {
				radiationManager.ionizeHold = IONIZE_HOLD_SECONDS;
				gameManager.ionize();
			}}
		>
			Ionize ({gameManager.totalIonizesAllTime})
		</button>
	</div>
</Section>
