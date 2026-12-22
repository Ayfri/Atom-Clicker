import { FeatureTypes } from '#data/features.js';
import type { GameManager } from '#helpers/managers/GameManager.svelte.js';
import { formatDuration } from '#lib/utils.js';

/** The gain a prestige has to reach, as a multiple of the last one of its kind, far under the 0.5/s `protonise_rate` warning of the audit. */
export const GAIN_RATIO = 5;
/** Shortest run an automatic prestige ends: the gain ratio alone fired ~1,000 Protonizes a day while production grows exponentially. */
export const MIN_AUTO_RUN_MS = 10 * 60_000;
/** Past this a run ends on any gain above the last one: once growth plateaus the ratio is never reached and prestiges would stop for good. */
export const PLATEAU_RUN_MS = 60 * 60_000;

/**
 * Fires at 5x the last gain, or any gain after an hour. The last gain is memory only: null after a load (so a reload never bursts),
 * 0 after an Ionize.
 * @see reactorAutopilot.ts
 */
export class AutoPrestige {
	#electronize: number | null = null;
	#protonize: number | null = null;

	electronized(gain: number) {
		this.#electronize = gain;
		this.#protonize = 0;
	}

	ionized() {
		this.#electronize = this.#protonize = 0;
	}

	loaded() {
		this.#electronize = this.#protonize = null;
	}

	protonized(gain: number) {
		this.#protonize = gain;
	}

	/** When the next one fires if the gain stays where it is, which only a growing gain makes sooner. */
	forecast(manager: GameManager, kind: 'electronize' | 'protonize'): string {
		const gain = kind === 'electronize' ? manager.electronizeElectronsGain : manager.protoniseProtonsGain;
		if (gain <= 0) return 'Waiting for a first gain.';
		const last = (kind === 'electronize' ? this.#electronize : this.#protonize) ?? gain;
		const run = manager.clock() - manager.runStartedAt;
		const left = (ms: number) => formatDuration(Math.max(0, ms - run));
		if (gain >= GAIN_RATIO * last) return `Next in ${left(MIN_AUTO_RUN_MS)}.`;
		const now = `now ${+(gain / last).toFixed(2)}x`;
		if (gain > last) return `Next in ${left(PLATEAU_RUN_MS)}, sooner at ${GAIN_RATIO}x the last gain (${now}).`;
		return `Waiting to beat the last gain (${now}).`;
	}

	/** The Electronize goes first, it empties the atoms so no Protonize follows in the same tick. */
	tick(manager: GameManager) {
		const run = manager.clock() - manager.runStartedAt;
		if (run < MIN_AUTO_RUN_MS) return;
		const due = (gain: number, last: number) => gain > 0 && (gain >= GAIN_RATIO * last || (run >= PLATEAU_RUN_MS && gain > last));
		const { automation } = manager.settings;
		if (manager.features[FeatureTypes.AUTO_ELECTRONIZE] && automation.electronize) {
			const gain = manager.electronizeElectronsGain;
			this.#electronize ??= gain;
			if (due(gain, this.#electronize)) manager.electronize();
		}
		if (manager.features[FeatureTypes.AUTO_PROTONIZE] && automation.protonize) {
			const gain = manager.protoniseProtonsGain;
			this.#protonize ??= gain;
			if (due(gain, this.#protonize)) manager.protonise();
		}
	}
}
