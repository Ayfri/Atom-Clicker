import { CurrenciesTypes } from '#data/currencies.js';
import { FeatureTypes } from '#data/features.js';
import { GENERATOR_TYPES } from '#data/generators.js';
import { POWER_UPS } from '#data/powerUp.js';
import type { GameManager } from '#helpers/managers/GameManager.svelte.js';
import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
import { MAX_BOOST_POINTS, XP_PER_ATOM } from '#lib/constants.js';

/** Bumped by any change that lowers what a run earns: saves rebase their run once on load, the server refuses older versions. */
export const BALANCE_VERSION = 3;
/** Manual clicks per second credited over a run, macros included (Click Mastery reads the client's counter). Also caps sky taps over the save. */
export const MAX_CLICKS_PER_SECOND = 100;
/** Margin over the best case, it absorbs float drift and small balance changes, never whole orders of magnitude. */
export const RUN_BOUND_SLACK = 10;
/** No save predates the first commit of the game. */
const GAME_EPOCH = Date.UTC(2024, 9, 31);

/** Seconds the current run has lasted, from the save start when the run start is unknown. */
export function runSeconds(runStartedAt: number, startDate: number, now: number): number {
	return Math.max(0, now - Math.max(runStartedAt > 0 ? runStartedAt : startDate, GAME_EPOCH)) / 1000;
}

export interface RunBounds {
	autoClicksPerSecond: number;
	clickPower: number;
	/** Power-up factor averaged over a long stretch, one of each power-up per shortest spawn interval. */
	powerUpAverage: number;
	/** Every power-up stacked at once, which a short window can hold for `peakSeconds`. */
	powerUpPeak: number;
	peakSeconds: number;
	/** Production and auto-click income per second without power-ups. */
	rate: number;
	startAtoms: number;
	xpPerAtom: number;
}

/**
 * Best rates the loaded state can reach in a run of `seconds`: the whole boost pool, a full Stability Field, the reactor at its CPM cap,
 * the app bonus, Overdrive on every generator, auto-click on. Nothing is sold within a run, so the rates only grow and bound the whole run.
 */
export function measureRunBounds(manager: GameManager, now: number, seconds: number): RunBounds {
	const saved = {
		activePowerUps: manager.activePowerUps,
		autoClick: manager.settings.automation.autoClick,
		controlRodLevel: radiationManager.controlRodLevel,
		currencyBoosts: manager.currencyBoosts,
		installedApp: manager.installedApp,
		lastInteractionTime: manager.lastInteractionTime,
		mass: radiationManager.mass,
		overdrive: manager.overdrive,
		tickTime: manager.tickTime,
		totalClicksRun: manager.totalClicksRun,
	};

	try {
		manager.activePowerUps = [];
		manager.settings.automation.autoClick = true;
		manager.installedApp = true;
		manager.lastInteractionTime = 0;
		manager.tickTime = now;
		if (manager.features[FeatureTypes.OVERDRIVE]) {
			manager.overdrive = Object.fromEntries(GENERATOR_TYPES.map(type => [type, { active: true, paidUntil: Infinity }]));
		}
		manager.currencyBoosts = { ...saved.currencyBoosts, [CurrenciesTypes.ATOMS]: Math.min(MAX_BOOST_POINTS, manager.boostPointsTotal) };
		manager.totalClicksRun = Math.min(saved.totalClicksRun, (manager.autoClicksPerSecond + MAX_CLICKS_PER_SECOND) * seconds);
		if (radiationManager.unlocked) {
			radiationManager.mass = 1e300;
			radiationManager.controlRodLevel = 1;
		}

		const effect = manager.powerUpEffectMultiplier;
		const duration = manager.powerUpDurationMultiplier;
		const interval = manager.powerUpInterval[0];
		const powerUpPeak = POWER_UPS.reduce((product, powerUp) => product * powerUp.multiplier * effect, 1);
		const averageGain = POWER_UPS.reduce((total, powerUp) => total + (powerUp.multiplier * effect - 1) * powerUp.duration * duration, 0) / interval;

		return {
			autoClicksPerSecond: manager.autoClicksPerSecond,
			clickPower: manager.clickPower,
			peakSeconds: (Math.max(...POWER_UPS.map(powerUp => powerUp.duration)) * duration) / 1000,
			powerUpAverage: Math.min(powerUpPeak, 1 + averageGain),
			powerUpPeak,
			rate: manager.atomsPerSecond + manager.clickPower * manager.autoClicksPerSecond,
			startAtoms: manager.effects.value('start_atoms', 0, manager),
			xpPerAtom: XP_PER_ATOM * manager.xpGainMultiplier,
		};
	} finally {
		manager.activePowerUps = saved.activePowerUps;
		manager.settings.automation.autoClick = saved.autoClick;
		manager.installedApp = saved.installedApp;
		manager.lastInteractionTime = saved.lastInteractionTime;
		manager.tickTime = saved.tickTime;
		manager.overdrive = saved.overdrive;
		manager.currencyBoosts = saved.currencyBoosts;
		manager.totalClicksRun = saved.totalClicksRun;
		radiationManager.mass = saved.mass;
		radiationManager.controlRodLevel = saved.controlRodLevel;
	}
}

/**
 * Most atoms a Protonize run can earn in `seconds` with `clicks` clicks. Offline pays a tenth, so `seconds` covers it. Auto-click income is
 * already in `rate`, only manual clicks add on top, at the average power-up factor and at the peak for `peakSeconds`.
 */
export function maxRunAtoms(bounds: RunBounds, seconds: number, clicks: number): number {
	const { clickPower, peakSeconds, powerUpAverage, powerUpPeak, rate, startAtoms } = bounds;
	const production = rate * (powerUpAverage * seconds + (powerUpPeak - powerUpAverage) * Math.min(seconds, peakSeconds));
	const manualClicks = Math.min(clicks, MAX_CLICKS_PER_SECOND * seconds);
	const peakClicks = Math.min(manualClicks, MAX_CLICKS_PER_SECOND * peakSeconds);
	const clicking = clickPower * (powerUpAverage * manualClicks + (powerUpPeak - powerUpAverage) * peakClicks);
	return RUN_BOUND_SLACK * (production + clicking + startAtoms);
}
