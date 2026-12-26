<script lang="ts" module>
	import { starDistance, STARS_BY_ID } from '#data/stars.js';
	import { SHIELDS, SUPPORTED_BY_HULL } from '#data/starship.js';
	import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';

	/** What keeps the ship from this star, empty when it can go. The reach is measured from the ship's star, a home is always in reach. */
	export function blocker(starId: string): string {
		const { drive, homes, location } = galaxyManager;
		const { kind } = STARS_BY_ID[starId];
		if (starId === location) return 'The ship is here.';
		if (starId !== 'sol' && !galaxyManager.charts.includes(starId)) return 'Measure it from an observatory to plot a course.';
		if (!galaxyManager.supportedKinds.includes(kind)) {
			const shield = Object.values(SHIELDS).find(entry => entry.kind === kind);
			return shield ? `Needs the ${shield.name}.` : 'Too harsh for this hull.';
		}
		const away = starDistance(location, starId);
		if (!homes.includes(starId) && away > drive.reach) {
			const far = `${away.toFixed(1)} ly from ${STARS_BY_ID[location].name}, the drive reaches ${drive.reach} ly.`;
			const home = homes.find(id => starDistance(id, starId) <= drive.reach);
			return home ? `${far} Go home first, ${STARS_BY_ID[home].name} is in reach.` : far;
		}
		return galaxyManager.shipReady ? '' : "The ship isn't finished.";
	}
</script>

<script lang="ts">
	import { CurrenciesTypes } from '#data/currencies.js';
	import { STAR_KINDS } from '#data/stars.js';
	import { COLONY_PIECES, flightLabel, MEASURE_HOLD_MS } from '#data/starship.js';
	import { Confirm, ignoreKeyRepeat } from '#helpers/Confirm.svelte.js';
	import { Hold } from '#helpers/Hold.svelte.js';
	import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
	import { gameManager } from '#helpers/managers/GameManager.svelte.js';
	import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
	import { perfTracker } from '#helpers/perf/perfTracker.js';
	import FillLine from '#components/cosmos/FillLine.svelte';
	import Value from '#components/ui/Value.svelte';
	import { X } from '@lucide/svelte';

	interface Props {
		onClose: () => void;
		starId: string;
	}

	let { onClose, starId }: Props = $props();

	const star = $derived(STARS_BY_ID[starId]);
	const progress = $derived(galaxyManager.systemProgress(starId));
	const safe = $derived(galaxyManager.supportedKinds.includes(star.kind));
	const status = $derived(blocker(starId));
	const subline = $derived(
		[
			star.spectral,
			STAR_KINDS[star.kind].label,
			...(star.planets.length > 0 ? [`${star.planets.length} known planet${star.planets.length > 1 ? 's' : ''}`] : []),
			...(starId === 'sol' ? ['Home'] : []),
		].join(' · '),
	);

	const hold = new Hold(MEASURE_HOLD_MS, () => galaxyManager.measure(starId));
	/** The sheet stays mounted from one star to the next: a hold started on the last one must not pay for this one. */
	$effect(() => {
		void starId;
		return hold.stop;
	});

	const confirm = new Confirm();
	/** A first press counts for this star and this spot of the ship only. */
	$effect(() => {
		void [starId, galaxyManager.location, galaxyManager.flight, galaxyManager.body, galaxyManager.trip];
		return confirm.disarm;
	});
	const unfinished = $derived(galaxyManager.canLaunch(starId) ? galaxyManager.unfinished : '');

	function launch() {
		confirm.press(galaxyManager.unfinished !== '', () => {
			perfTracker.action('galaxy:launch');
			galaxyManager.launch(starId, gameManager.clock());
		});
	}
</script>

<article class="rounded-xl bg-cosmos-hud/95 p-4 shadow-2xl ring-1 ring-white/10">
	<header class="flex items-start gap-2">
		<div class="min-w-0 flex-1">
			<h2 class="text-xl font-bold">{star.name}</h2>
			<p class="text-xs text-white/50">{subline}</p>
		</div>
		{#if galaxyManager.measurable(starId)}
			{const price = $derived(galaxyManager.chartPrice(starId))}
			<button
				class="relative -mt-1.5 flex min-h-11 min-w-38 shrink-0 touch-none flex-col items-center justify-center overflow-hidden rounded-lg bg-cosmos-reticle px-3 leading-tight font-semibold text-cosmos-sky transition-colors select-none hover:bg-cosmos-reticle/80 disabled:cursor-not-allowed disabled:opacity-40"
				data-hint="map-measure"
				disabled={realmManager.slow(() => currenciesManager.getAmount(CurrenciesTypes.STARLIGHT)) < price}
				type="button"
				{...hold.events}
			>
				{#if hold.active}
					<FillLine
						color="var(--color-cosmos-sky)"
						duration={MEASURE_HOLD_MS}
						full
					/>
				{/if}
				{hold.active ? 'Measuring…' : 'Hold to measure'}
				<!-- The pale Starlight icon vanishes on the reticle cyan, black matches the label. -->
				<Value
					class="text-[10px] font-medium"
					currency={CurrenciesTypes.STARLIGHT}
					currencyClass="size-3 brightness-0"
					value={price}
				/>
			</button>
		{:else if galaxyManager.canLaunch(starId)}
			<!-- Wide enough for both labels before the first press, so the second one lands on the same button. -->
			<button
				class={[
					'-mt-1.5 min-h-11 shrink-0 rounded-lg px-4 font-semibold text-cosmos-sky transition-colors',
					unfinished && 'min-w-38',
					confirm.armed ? 'bg-cosmos-workshop hover:bg-cosmos-workshop/80' : 'bg-cosmos-reticle hover:bg-cosmos-reticle/80',
				]}
				data-hint="map-launch"
				onclick={launch}
				onkeydown={ignoreKeyRepeat}
				type="button"
			>
				{confirm.armed ? 'Leave anyway?' : 'Launch'}
			</button>
		{/if}
		<button
			class="-mt-1.5 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-white/50 transition-colors hover:bg-white/10 hover:text-white"
			aria-label="Close"
			onclick={onClose}
			type="button"
		>
			<X size={18} />
		</button>
	</header>

	<dl class="mt-2 grid grid-cols-4 gap-2">
		<div>
			<dt class="text-[11px] uppercase text-white/50">Distance</dt>
			<dd class="font-mono text-sm">{starDistance(galaxyManager.location, starId).toFixed(1)} ly</dd>
		</div>
		<div>
			<dt class="text-[11px] uppercase text-white/50">Flight</dt>
			<dd class="font-mono text-sm">{starId === galaxyManager.location ? 'Here' : flightLabel(galaxyManager.flightTime(starId))}</dd>
		</div>
		<div>
			<dt class="text-[11px] uppercase text-white/50">Drive</dt>
			<dd class="font-mono text-sm">{galaxyManager.drive.name}</dd>
		</div>
		<div>
			<dt class="text-[11px] uppercase text-white/50">Radiation</dt>
			<dd class={['font-mono text-sm', safe ? 'text-cosmos-reticle' : 'text-white/50']}>{SUPPORTED_BY_HULL.includes(star.kind) ? 'Safe' : safe ? 'Shielded' : 'Too harsh'}</dd>
		</div>
	</dl>

	{#if progress}
		<dl class="mt-2 grid grid-cols-2 gap-2">
			<div>
				<dt class="text-[11px] uppercase text-white/50">Colony</dt>
				<dd class={['font-mono text-sm', progress.settled ? 'text-cosmos-reticle' : 'text-cosmos-workshop']}>
					{progress.settled ? 'Settled' : progress.pieces > 0 ? `Building ${progress.pieces} of ${COLONY_PIECES.length}` : 'Founded'}
				</dd>
			</div>
			<div data-hint="map-progress">
				<dt class="text-[11px] uppercase text-white/50">Surveyed</dt>
				<dd class="font-mono text-sm tabular-nums">{progress.surveyed} of {progress.bodies}</dd>
				<div class="mt-1 h-0.5 rounded-full bg-white/15">
					<div
						class="h-full rounded-full bg-[#ff9e7a]"
						style:width="{(100 * progress.surveyed) / progress.bodies}%"
					></div>
				</div>
			</div>
		</dl>
	{/if}

	{#if status}
		<p class={['mt-2 text-xs', starId === galaxyManager.location ? 'text-cosmos-reticle' : 'text-white/60']}>{status}</p>
	{/if}
	{#if starId === 'sol' && galaxyManager.location !== 'sol'}
		<p class="mt-1 text-xs text-white/60">Known route: the jump home is quick.</p>
	{/if}
	{#if unfinished}
		<!-- Its room is held before the first press: the sheet sits at the bottom of the screen, a new line would move the button up. -->
		<p class={['mt-1 text-xs text-cosmos-workshop', !confirm.armed && 'invisible']}>{unfinished}</p>
	{/if}
</article>
