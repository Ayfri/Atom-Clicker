import { CHROMATIC_UPGRADES } from '#data/chromatic.js';
import { APERTURE_WIDEN_MS, COSMOS_INSTRUMENTS, COSMOS_OBJECTS_BY_ID } from '#data/cosmos.js';
import { CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
import { ELEMENTS, FAMILIES, zs } from '#data/elements.js';
import { familyProgress } from '#data/hints.js';
import { RealmTypes, type RealmType } from '#data/realms.js';
import { getRadiationUpgradeCost, RADIATION_UPGRADES } from '#data/radiationUpgrades.js';
import { reactorCeiling, RODS_ELEMENT } from '#data/rods.js';
import { CHAINS, FORGED_BY, SITES, type SiteId } from '#data/sites.js';
import { SKILL_UPGRADES } from '#data/skillTree.js';
import { STARS_BY_ID } from '#data/stars.js';
import { CHARTS_NEEDED, COLONY_PIECES, DRIVES, flightLeft, hasGasGiant, PAID_PARTS, PART_IDS, SHIELD_HOLD_MS, type ShieldId, SHIELDS } from '#data/starship.js';
import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { periodicManager, type SiteStatus } from '#helpers/managers/PeriodicManager.svelte.js';
import { IONIZE_HOLD_SECONDS, radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
import { ELECTRONS_PROTONS_REQUIRED, PROTONS_ATOMS_REQUIRED } from '#lib/constants.js';
import type { GalaxyFlight, SkillUpgrade } from '#lib/types/game.js';
import { formatNumber } from '#lib/utils.js';

/** Where a tap on the goal leads. A realm place is only worth following to a realm that is unlocked. */
export type GoalPlace = 'map' | 'ship' | { cosmos: string | null } | { modal: 'electronize' | 'ionize' | 'protonise' | 'skill-tree' } | { realm: RealmType } | { table: number | null };

export type GoalProgress =
	| { current: number; currency?: CurrencyName; target: number; unit?: string }
	| { leftMs: number; totalMs: number }
	/** From 0 to 1, shown as a percentage. */
	| { share: number };

export interface GoalStep {
	label: string;
	place?: GoalPlace;
	progress?: GoalProgress;
}

const CPM = 'CPM';
const SKY: GoalPlace = { cosmos: null };
const TABLE: GoalPlace = { table: null };

const prefixed = (step: GoalStep, prefix: string): GoalStep => ({ ...step, label: `${prefix}: ${step.label}` });

const starlight = () => currenciesManager.getAmount(CurrenciesTypes.STARLIGHT);

/** The first skill on the way to `id` that is not owned and whose own requirements are, which is the one to buy now. */
const nextSkill = (id: string): SkillUpgrade => {
	const skill = SKILL_UPGRADES[id];
	const blocker = skill.requires?.find(required => !gameManager.skillUpgrades.includes(required));
	return blocker ? nextSkill(blocker) : skill;
};

/** The Skill Tree opens once the skill is affordable, until then the currency is earned in the Atom Realm, where every prestige is too. */
export function skillStep(id: string): GoalStep {
	const { cost, name } = nextSkill(id);
	return {
		label: `Buy ${name} in the Skill Tree`,
		place: gameManager.canAfford(cost) ? { modal: 'skill-tree' } : { realm: RealmTypes.ATOMS },
		progress: { current: currenciesManager.getAmount(cost.currency), currency: cost.currency, target: cost.amount },
	};
}

/** Blue Coolant sits in the Prism, the next place to go once the reactor's own cap upgrades are maxed. */
/** Protons only come from Protonizing, so the Protonize reset is where to go while they run short. */
export function electronizeStep(): GoalStep {
	if (gameManager.protons >= ELECTRONS_PROTONS_REQUIRED) return { label: 'Electronize now', place: { modal: 'electronize' } };
	return {
		label: 'Protonize for more Protons to Electronize',
		place: gameManager.atoms >= PROTONS_ATOMS_REQUIRED ? { modal: 'protonise' } : { realm: RealmTypes.ATOMS },
		progress: { current: gameManager.protons, currency: CurrenciesTypes.PROTONS, target: ELECTRONS_PROTONS_REQUIRED },
	};
}

/** Names the cheapest upgrade that raises the cap, the other reactor upgrades leave it where it is. With none left to buy, the Prism is the last way up. */
function capStep(target: number): GoalStep {
	const [next] = [RADIATION_UPGRADES.coolant_pumps, RADIATION_UPGRADES.fusion_ignition]
		.map(upgrade => ({ level: radiationManager.getUpgradeEffect(upgrade.id), upgrade }))
		.filter(({ level, upgrade }) => level < upgrade.maxLevel && radiationManager.ionizes >= (upgrade.ionizes ?? 0))
		.map(({ level, upgrade }) => ({ cost: getRadiationUpgradeCost(upgrade, level), name: upgrade.name }))
		.sort((a, b) => a.cost - b.cost);
	if (!next) {
		return {
			label: `Raise the reactor cap with ${CHROMATIC_UPGRADES.blue_coolant.name} in the Prism`,
			place: { realm: RealmTypes.PHOTONS },
			progress: { current: radiationManager.maxCpm, target, unit: CPM },
		};
	}
	const { cost, name } = next;
	const affordable = gameManager.electrons >= cost;
	return {
		label: `${affordable ? 'Buy' : 'Electronize for'} ${name} to raise the reactor cap`,
		place: affordable ? { realm: RealmTypes.RADIATION } : electronizeStep().place,
		progress: { current: gameManager.electrons, currency: CurrenciesTypes.ELECTRONS, target: cost },
	};
}

export function ionizeStep(): GoalStep {
	if (!radiationManager.unlocked) return skillStep('radiationRealm');
	const { currentCpm, ionizeCpm, ionizeHold, ionizeReady, mass, maxCpm } = radiationManager;
	const place: GoalPlace = { realm: RealmTypes.RADIATION };
	if (ionizeReady) return { label: 'Ionize now', place: { modal: 'ionize' } };
	if (mass === 0) return { label: 'Turn Electrons into core mass', place };
	if (maxCpm < ionizeCpm) return capStep(ionizeCpm);
	if (currentCpm < ionizeCpm) return { label: 'Push the core past the line', place, progress: { current: currentCpm, target: ionizeCpm, unit: CPM } };
	return { label: 'Hold the line', place, progress: { current: ionizeHold, target: IONIZE_HOLD_SECONDS, unit: 's' } };
}

/** The Sol sky holds the observations, the Aperture and the instruments: a ship parked at another star has to come back to it. */
export function inSolSky(step: GoalStep): GoalStep {
	return galaxyManager.visiting === null ? step : { label: 'Fly back to Sol', place: 'map' };
}

export function cosmosStep(): GoalStep {
	const { apertureMaxed, canObserve, nextApertureCost, nextDiscovery, nextInstrument, research, wideningMs } = cosmosManager;
	if (nextDiscovery && canObserve) return inSolSky({ label: `Observe ${nextDiscovery.name}`, place: { cosmos: nextDiscovery.id } });
	if (wideningMs > 0) return inSolSky({ label: 'Widening the Aperture', place: SKY, progress: { leftMs: wideningMs, totalMs: APERTURE_WIDEN_MS } });
	if (!apertureMaxed) {
		return inSolSky({ label: 'Widen the Aperture', place: SKY, progress: { current: starlight(), currency: CurrenciesTypes.STARLIGHT, target: nextApertureCost } });
	}
	if (research) {
		const { name, researchMs } = COSMOS_INSTRUMENTS.find(({ id }) => id === research.id)!;
		return inSolSky({ label: `Building ${name}`, place: SKY, progress: { leftMs: research.leftMs, totalMs: researchMs } });
	}
	if (nextInstrument) {
		return inSolSky({ label: `Buy ${nextInstrument.name}`, place: SKY, progress: { current: starlight(), currency: CurrenciesTypes.STARLIGHT, target: nextInstrument.cost } });
	}
	return inSolSky({ label: 'Every object found', place: SKY });
}

export function objectStep(id: string): GoalStep {
	return prefixed(cosmosStep(), `Toward ${COSMOS_OBJECTS_BY_ID[id].name}`);
}

/** A closed source opens with a Cosmos object, or with elements for the ones no object gates. */
function lockedStep(site: SiteId): GoalStep {
	const { object, opensWith } = SITES[site];
	if (object) return objectStep(object);
	/** Only the sources `opensWith` gates and no object gates are ever locked once the Table is open. */
	return elementStep(zs(opensWith!).find(z => !periodicManager.identifiedSet.has(z))!);
}

/** What to do now to get element `z` identified, following what its source waits for down to the first thing the player can act on. */
export function elementStep(z: number): GoalStep {
	const { name } = ELEMENTS[z - 1];
	if (periodicManager.ready.includes(z)) return { label: `Read ${name}`, place: { table: z }, progress: { share: periodicManager.paid[z] ?? 0 } };
	const site = FORGED_BY[z];
	const status = periodicManager.statuses[site];
	if (status.kind === 'locked') return lockedStep(site);
	if (status.kind === 'full') return elementStep(status.unread[0]);
	if (status.kind === 'idle' || status.kind === 'waiting') {
		if (status.missing.length) return elementStep(status.missing[0]);
		if (status.object) return objectStep(status.object);
	}
	if (!periodicManager.activeSet.has(site)) return { label: `Move a forge to ${SITES[site].name}`, place: TABLE };
	if (status.kind === 'forging' && status.z === z) return { label: `Forging ${name}`, place: TABLE, progress: { share: status.progress / ELEMENTS[z - 1].need } };
	return {
		label: `Forging toward ${name} at ${SITES[site].short}`,
		place: TABLE,
		progress: { current: periodicManager.forge(site).index, target: CHAINS[site].steps.indexOf(z), unit: 'elements' },
	};
}

/** `what` names the group, the step is the first of its elements still to identify. */
export function elementsStep(elements: readonly number[], what: string): GoalStep {
	const missing = elements.filter(z => !periodicManager.identifiedSet.has(z));
	const step = elementStep(missing[0]);
	return { ...prefixed(step, `${what} ${elements.length - missing.length}/${elements.length}`), progress: step.progress ?? { current: elements.length - missing.length, target: elements.length, unit: 'elements' } };
}

export function tableStep(): GoalStep {
	if (!periodicManager.introSeen) return { label: 'Open the Periodic Table', place: TABLE };
	const [ready] = periodicManager.ready;
	if (ready !== undefined) return elementStep(ready);
	const running = periodicManager.active.map(id => periodicManager.statuses[id]).filter((status): status is Exclude<SiteStatus, { kind: 'done' | 'locked' }> => 'z' in status);
	const share = (status: (typeof running)[number]) => (status.kind === 'forging' ? status.progress / ELEMENTS[status.z - 1].need : -1);
	const lead = running.reduce<(typeof running)[number] | undefined>((best, status) => (best && share(best) >= share(status) ? best : status), undefined);
	return lead ? elementStep(lead.z) : { label: 'Start forging at a source', place: TABLE };
}

/** The family closest to complete, with the first of its elements left to identify. */
export function familyStep(): GoalStep {
	const open = familyProgress().filter(({ lit, size }) => lit < size);
	const best = open.reduce((top, family) => (family.lit / family.size > top.lit / top.size ? family : top));
	const missing = ELEMENTS.find(({ family, z }) => family === best.family && !periodicManager.identifiedSet.has(z))!;
	return { ...prefixed(elementStep(missing.z), `${FAMILIES[best.family].name} ${best.lit}/${best.size}`), progress: { current: best.lit, target: best.size, unit: 'elements' } };
}

function flyingStep(flight: GalaxyFlight): GoalStep {
	return {
		label: `Flying to ${STARS_BY_ID[flight.to].name}`,
		place: 'map',
		progress: { leftMs: flightLeft(flight, gameManager.tickTime), totalMs: flight.arrivesAt - flight.departedAt },
	};
}

const colonyAt = (star: string) => galaxyManager.colonies.find(colony => colony.star === star);

/** What a goal at a colony asks for: the ship has to be parked at one. */
export function atColonyStep(label: string): GoalStep {
	const { flight, visiting } = galaxyManager;
	if (flight) return flyingStep(flight);
	return visiting !== null && colonyAt(visiting) ? { label, place: SKY } : { label: 'Fly to a colony', place: 'map' };
}

/** The ship is built: the next star of the frontier without a colony, or what makes more stars reachable. */
export function flightStep(): GoalStep {
	const { flight, frontier, visiting } = galaxyManager;
	if (flight) return flyingStep(flight);
	if (visiting !== null && !colonyAt(visiting)) return { label: `Found a colony at ${STARS_BY_ID[visiting].name}`, place: SKY };
	const target = frontier.find(star => !colonyAt(star));
	return target ? { label: `Launch toward ${STARS_BY_ID[target].name}`, place: 'map' } : shieldStep(galaxyManager.nextShield ?? 'flare_1');
}

/** The first colony not settled. Only paying a piece needs the ship parked there: a piece builds and a finished colony settles wherever the ship is. */
export function colonyStep(): GoalStep {
	const colony = galaxyManager.colonies.find(({ settled }) => !settled);
	if (!colony) return flightStep();
	const now = gameManager.tickTime;
	/** A piece is only paid once the one before it is built, so the last one is the last to finish. */
	const last = colony.pieces.at(-1);
	if (last && now < last.at + last.ms) {
		return { label: `Building ${COLONY_PIECES[colony.pieces.length - 1].name}`, place: SKY, progress: { leftMs: last.at + last.ms - now, totalMs: last.ms } };
	}
	const name = STARS_BY_ID[colony.star].name;
	if (colony.pieces.length === COLONY_PIECES.length) return { label: `Settling ${name}` };
	if (galaxyManager.flight) return flyingStep(galaxyManager.flight);
	if (galaxyManager.location !== colony.star) return { label: `Fly back to ${name}`, place: 'map' };
	const { amount, currency } = galaxyManager.nextPiecePrice(colony.star)!;
	return { label: `Build ${COLONY_PIECES[colony.pieces.length].name}`, place: SKY, progress: { current: starlight(), currency, target: amount } };
}

export function partStep(): GoalStep {
	const done = PART_IDS.filter(id => galaxyManager.progress[id] === 1).length;
	const tag = `${done}/${PART_IDS.length}`;
	for (const id of PART_IDS) {
		if (galaxyManager.progress[id] === 1) continue;
		if (id === 'charts') {
			return {
				label: `Measure ${STARS_BY_ID[galaxyManager.nextChart!].name} (${tag})`,
				place: 'ship',
				progress: { current: galaxyManager.shipCharts, target: CHARTS_NEEDED, unit: 'stars' },
			};
		}
		const part = PAID_PARTS[id];
		const missing = part.elements.find(z => !periodicManager.identifiedSet.has(z));
		if (missing !== undefined) return prefixed(elementStep(missing), `${part.name} (${tag})`);
		return {
			label: `Build ${part.name} (${tag})`,
			place: 'ship',
			progress: { current: galaxyManager.parts[id] ?? 0, currency: part.price.currency, target: part.price.amount },
		};
	}
	return flightStep();
}

export function rodsStep(): GoalStep {
	const next = periodicManager.nextRods;
	if (!next) return elementStep(RODS_ELEMENT);
	const missing = next.elements.find(z => !periodicManager.identifiedSet.has(z));
	if (missing !== undefined) return prefixed(elementStep(missing), `${next.name} rods`);
	return {
		label: `Fit ${next.name} rods`,
		place: { realm: RealmTypes.RADIATION },
		progress: { current: currenciesManager.getAmount(next.price.currency), currency: next.price.currency, target: next.price.amount },
	};
}

/**
 * Colonists come from founding, settling and surveying: a colony to carry on or a star to reach first, then a star to measure once the reachable
 * ones are settled, then the bodies left. A colony step never falls back here, so the two never loop.
 */
function colonistsStep(target: number): GoalStep {
	const progress: GoalProgress = { current: currenciesManager.getAmount(CurrenciesTypes.COLONISTS), currency: CurrenciesTypes.COLONISTS, target };
	if (galaxyManager.colonies.some(({ settled }) => !settled) || galaxyManager.frontier.some(star => !colonyAt(star))) return { ...colonyStep(), progress };
	return { ...(galaxyManager.canWidenFrontier ? { label: 'Measure a star near a colony', place: 'map' as const } : atColonyStep('Tap a signal, send the ship, hold to survey')), progress };
}

/** A gas giant surveyed fuels it, then its Colonists. */
export function daedalusStep(): GoalStep {
	const { name, price } = DRIVES.daedalus;
	if (!hasGasGiant(galaxyManager.surveyed)) return atColonyStep('Survey a gas giant for its helium 3');
	const step = colonistsStep(price);
	return currenciesManager.getAmount(CurrenciesTypes.COLONISTS) < price ? step : { ...step, label: `Fit ${name}`, place: 'ship' };
}

export function shieldStep(id: ShieldId): GoalStep {
	const shield = SHIELDS[id];
	if (!periodicManager.identifiedSet.has(shield.element)) return elementStep(shield.element);
	if (reactorCeiling(radiationManager.rods) < shield.cpm) return rodsStep();
	const place: GoalPlace = { realm: RealmTypes.RADIATION };
	const { currentCpm, maxCpm } = radiationManager;
	if (maxCpm < shield.cpm) return capStep(shield.cpm);
	/** The earlier shields are fitted, so tested: this one is the shield the reactor tests now. */
	if (!galaxyManager.tested.includes(id)) {
		const label = `Hold ${formatNumber(shield.cpm, 0)} ${CPM} for ${SHIELD_HOLD_MS / 60_000} minute`;
		const progress = currentCpm >= shield.cpm ? { leftMs: SHIELD_HOLD_MS - galaxyManager.heldMs, totalMs: SHIELD_HOLD_MS } : { current: currentCpm, target: shield.cpm, unit: CPM };
		return { label, place, progress };
	}
	const step = colonistsStep(shield.colonists);
	return currenciesManager.getAmount(CurrenciesTypes.COLONISTS) < shield.colonists ? step : { ...step, label: `Fit ${shield.name}`, place: 'ship' };
}
