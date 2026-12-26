import { CurrenciesTypes } from '#data/currencies.js';
import { ELEMENTS } from '#data/elements.js';
import { GENERATORS } from '#data/generators.js';
import { reactorCeiling, ROD_TIERS } from '#data/rods.js';
import { SKILL_UPGRADES, SYSTEM_SKILLS } from '#data/skillTree.js';
import { NEARBY_STARS, STAR_KINDS, type StarKind, starDistance, STARS_BY_ID } from '#data/stars.js';
import {
	CHART_RANGE,
	chartPrice,
	CHARTS_NEEDED,
	COLONY_COLONISTS,
	COLONY_PIECE_MS,
	COLONY_PIECES,
	colonyPiecePrice,
	colonyWeight,
	DRIVES,
	FIRST_FLIGHT_MS,
	flightLabel,
	flightMs,
	frontier,
	HOP_MS,
	MOON_TRIP_MS,
	PAID_PART_IDS,
	PAID_PARTS,
	PART_IDS,
	SHIELD_HOLD_MS,
	SHIELDS,
	STAR_CHART_TARGETS,
	SUPPORTED_BY_HULL,
	SWEEP_MS,
	TRIP_MAX_MS,
} from '#data/starship.js';
import { type BodyKind, generateSystem, type WorldArchetype } from '#data/systems.js';
import { UPGRADES } from '#data/upgrades.js';
import { boostLabel, worldGenerator } from '#data/worldGenerators.js';
import { compact, priceCell, priceText } from '#lib/server/guide.server.js';
import type { GuideCell } from '#lib/types/guide.js';

type WorldKind = Exclude<BodyKind, 'planet'> | WorldArchetype;

/** No system has an ice planet, ice only covers moons, comets and outer belts. */
const WORLDS: { kind: WorldKind; name: string }[] = [
	{ kind: 'gas', name: 'Gas giant' },
	{ kind: 'ocean', name: 'Ocean planet' },
	{ kind: 'rocky', name: 'Rocky planet' },
	{ kind: 'desert', name: 'Desert planet' },
	{ kind: 'lava', name: 'Lava planet' },
	{ kind: 'moon', name: 'Moon' },
	{ kind: 'belt', name: 'Asteroid belt' },
	{ kind: 'comet', name: 'Comet' },
	{ kind: 'asteroid', name: 'Asteroid' },
];

const FIRST_HOMES = STAR_CHART_TARGETS.filter(id => SUPPORTED_BY_HULL.includes(STARS_BY_ID[id].kind));

const elementNames = (elements: readonly number[]) => elements.map(z => ELEMENTS[z - 1].name).join(', ');

const LIST = new Intl.ListFormat('en-GB');

const range = (values: number[]) => `${compact(Math.min(...values))} to ${compact(Math.max(...values))}`;

/** The first level of an upgrade that shortens flights or construction. */
const speedUp = (family: string) => {
	const { cost, description } = Object.values(UPGRADES).find(({ category, familyName }) => category === 'Starship' && familyName === family)!;
	return { effect: description, price: priceText(cost) };
};

const colonyPrice = (colonyIndex: number) => compact(COLONY_PIECES.reduce((sum, _, piece) => sum + colonyPiecePrice(colonyIndex, piece).amount, 0));

const shieldFor = (kind: StarKind) => Object.values(SHIELDS).find(shield => shield.kind === kind);

/** Every body the ship can survey in the whole game, so the table shows what each kind of world really gives. */
const bodies = Map.groupBy(
	NEARBY_STARS.filter(({ id }) => id !== 'sol').flatMap(star => generateSystem(star).bodies),
	({ archetype, kind }): WorldKind => (kind === 'planet' ? archetype : kind),
);

/** Sun-like stars one flight away from the first two colonies. */
const nextStars = NEARBY_STARS.filter(
	({ id, kind }) =>
		id !== 'sol' && !STAR_CHART_TARGETS.includes(id) && SUPPORTED_BY_HULL.includes(kind) && FIRST_HOMES.some(home => starDistance(home, id) <= DRIVES.orion.reach),
);

/** How many stars a ship without any shield can settle, once all are measured. */
const settleable = (reach: number) => frontier(NEARBY_STARS.map(({ id }) => id), SUPPORTED_BY_HULL, reach).length;

export const load = () => ({
	chartRange: CHART_RANGE,
	charts: CHARTS_NEEDED,
	colonists: COLONY_COLONISTS,
	colonyPrices: { first: colonyPrice(0), fifth: colonyPrice(4), fourth: colonyPrice(3) },
	daedalus: { price: compact(DRIVES.daedalus.price), reach: DRIVES.daedalus.reach, stars: settleable(DRIVES.daedalus.reach), times: Math.round(DRIVES.orion.msPerLy / DRIVES.daedalus.msPerLy) },
	driveTuning: speedUp('Drive Tuning'),
	firstFlightHours: FIRST_FLIGHT_MS / 3_600_000,
	fourthWeight: Math.round(colonyWeight(3) * 100),
	hopSeconds: HOP_MS / 1000,
	nextStars: LIST.format(nextStars.map(({ id, name }) => `${name} (${compact(chartPrice(id, ['sol', ...FIRST_HOMES]))})`)),
	orionReach: DRIVES.orion.reach,
	orionStars: settleable(DRIVES.orion.reach),
	parts: PAID_PART_IDS.map((id): GuideCell[] => {
		const { elements, name, price } = PAID_PARTS[id];
		return [name, elementNames(elements), priceCell(price)];
	}),
	partsCount: PART_IDS.length,
	pieceMinutes: COLONY_PIECE_MS / 60_000,
	pieces: LIST.format(COLONY_PIECES.map(({ name }) => name)),
	prefab: speedUp('Prefab Modules'),
	pulseYield: speedUp('Pulse Yield'),
	rods: ROD_TIERS.map(({ elements, name, price }, i): GuideCell[] => [name, elementNames(elements), priceCell(price), `${compact(reactorCeiling(i + 1))} CPM`]),
	shieldCpm: compact(SHIELDS.flare_1.cpm),
	shieldHold: SHIELD_HOLD_MS / 1000,
	shields: Object.values(SHIELDS).map(({ colonists, element, kind, name }): GuideCell[] => [
		name,
		STAR_KINDS[kind].label,
		ELEMENTS[element - 1].name,
		priceCell({ amount: colonists, currency: CurrenciesTypes.COLONISTS }),
	]),
	skills: SYSTEM_SKILLS.map(({ id, systems }): GuideCell[] => {
		const { cost, description, icon, name } = SKILL_UPGRADES[id];
		return [{ icon, text: name }, systems, priceCell(cost), description];
	}),
	starCount: NEARBY_STARS.length - 1,
	steelCpm: compact(reactorCeiling(0)),
	sweepMinutes: SWEEP_MS / 60_000,
	targets: STAR_CHART_TARGETS.map((id): GuideCell[] => {
		const { distance, kind, name } = STARS_BY_ID[id];
		return [name, `${distance.toFixed(1)} ly`, STAR_KINDS[kind].label, shieldFor(kind)?.name ?? 'None', flightLabel(flightMs('sol', id, []))];
	}),
	topRods: ROD_TIERS.at(-1)!.name,
	tripMinutes: `${MOON_TRIP_MS / 60_000} to ${TRIP_MAX_MS / 60_000}`,
	worlds: WORLDS.map(({ kind, name }): GuideCell[] => {
		const worlds = bodies.get(kind)!;
		const generator = kind === 'moon' ? undefined : worldGenerator(worlds[0]);
		return [
			name,
			range(worlds.map(({ colonists }) => colonists)),
			`${range(worlds.map(({ starlight }) => starlight))} /s`,
			`+${compact(worlds[0].boost.amount * 100)}%`,
			generator ? `${GENERATORS[generator.tier].name} ${boostLabel(generator.amount)}` : kind === 'moon' ? 'Depends on its surface' : 'None',
		];
	}),
});
