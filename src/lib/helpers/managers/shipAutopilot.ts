import { CURRENCIES } from '#data/currencies.js';
import { STARS_BY_ID } from '#data/stars.js';
import { COLONY_PIECES } from '#data/starship.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';

/** Does what the player does at a colony, one step per tick: the next piece, the deep scan, the survey of the body under the ship, then the nearest signal. */
export function settleSystem(now: number) {
	if (galaxyManager.visiting === null) return;
	galaxyManager.buildPiece(now);
	galaxyManager.startDeepScan(now);
	if (galaxyManager.trip !== null) return;
	if (galaxyManager.body !== null) galaxyManager.survey(galaxyManager.body);
	const signal = galaxyManager.nearestSignal(now);
	if (signal !== null) galaxyManager.sendShip(signal, now);
}

/** Founds the colony where the ship landed and leaves once the system is done. It never measures a star: the player keeps the choice of where to go. */
export function flyShip(now: number) {
	if (!galaxyManager.shipReady || galaxyManager.flight !== null) return;
	galaxyManager.foundColony(now);
	if (galaxyManager.visiting !== null && !galaxyManager.systemDone) return;
	const leg = galaxyManager.nextLeg();
	if (leg !== null) galaxyManager.launch(leg, now);
}

export interface AutopilotStep {
	/** Happening now, against queued. */
	active: boolean;
	/** When it ends, for a step with a countdown. */
	at?: number;
	label: string;
}

const PLAN_LENGTH = 4;

const signals = (count: number) => (count === 1 ? '1 signal' : `${count} signals`);

/** What the autopilots that are on do now, then what comes next, in the order `settleSystem` and `flyShip` would do it. */
export function autopilotPlan(now: number, { ship, system }: { ship: boolean; system: boolean }): AutopilotStep[] {
	if (!galaxyManager.shipReady || !(ship || system)) return [];
	const steps: AutopilotStep[] = [];
	const doing = (label: string, at?: number) => steps.push({ active: true, at, label });
	const queue = (label: string) => steps.push({ active: false, label });
	const { flight, location, trip } = galaxyManager;
	const star = flight?.to ?? location;
	const colony = galaxyManager.colonies.find(entry => entry.star === star);
	const abroad = star !== 'sol';

	if (flight) doing(`Flying to ${STARS_BY_ID[star].name}`, flight.arrivesAt);
	if (abroad && !colony) {
		if (ship) queue('Found the colony');
		else if (!flight) doing('Waiting for you to found the colony');
	}
	if (abroad && system && (colony || ship)) {
		const pieces = colony?.pieces ?? [];
		const last = pieces.at(-1);
		const building = last !== undefined && last.at + last.ms > now;
		const surveyed = galaxyManager.surveyed[star] ?? [];
		if (trip) doing(surveyed.includes(trip.to) ? 'Flying to a world' : 'Flying to a signal', trip.arrivesAt);
		if (building) doing(`Building the ${COLONY_PIECES[pieces.length - 1].name}`, last.at + last.ms);

		const { detected, located } = galaxyManager.signals(now);
		const waiting = located.filter(index => index !== trip?.to).length;
		if (waiting > 0) queue(`Survey ${signals(waiting)}`);
		if (detected.length > 0) doing(`Locating ${signals(detected.length)}`, Math.min(...detected.map(index => galaxyManager.locatedAt(star, index)!)));
		else if (!flight && galaxyManager.beams(star, now).length > 0) doing('Scanning for signals');

		if (pieces.length < COLONY_PIECES.length) {
			const { name } = COLONY_PIECES[pieces.length];
			const price = galaxyManager.nextPiecePrice(star);
			if (price && !building && currenciesManager.getAmount(price.currency) < price.amount) doing(`Saving ${CURRENCIES[price.currency].name} for the ${name}`);
			else queue(`Build the ${name}`);
		}
		if (colony?.deepScanAt === undefined) queue('Deep scan');
	}
	if (ship && !flight) {
		const done = !abroad || galaxyManager.systemDone;
		if (!done && !system) doing('Waiting for this system to be done');
		const leg = galaxyManager.nextLeg();
		if (leg !== null) queue(`Fly to ${STARS_BY_ID[leg].name}`);
		else if (done) doing('No star left to settle, measure one on the map');
	}
	if (steps.length === 0) doing('Everything here is done');
	return steps.sort((a, b) => Number(b.active) - Number(a.active)).slice(0, PLAN_LENGTH);
}
