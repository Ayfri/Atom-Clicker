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
