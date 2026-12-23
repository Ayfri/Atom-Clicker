import {
	APERTURE_WIDEN_MS,
	apertureCost,
	COSMOS_INSTRUMENTS,
	COSMOS_OBJECTS,
	type CosmosInstrument,
	type CosmosObject,
	IONIZE_FLASH_SECONDS,
	IONIZE_STARLIGHT_STEP,
	OBSERVE_APS_SECONDS,
	SKY_CLICK_STARLIGHT_SECONDS,
	SKY_CLICK_TIER_BOOST,
	SKY_CLICK_TIERS,
	SPECTROSCOPE_ID,
	STUDY_MS,
	studyCost,
} from '#data/cosmos.js';
import { CurrenciesTypes } from '#data/currencies.js';
import type { LightColor } from '#data/elements.js';
import { GUEST_STAR_INTERVAL_MS, GUEST_STAR_LIFE, GUEST_STAR_REWARD_SECONDS } from '#data/guestStars.js';
import { objectLinks, unlockPhrase } from '#data/tableLinks.js';
import { MAX_BOOST_POINTS } from '#lib/constants.js';
import { compact, priceCell } from '#lib/server/guide.server.js';
import type { GuideCell } from '#lib/types/guide.js';

/** Pictures of `static/cosmos/` not named after their object: the catalogue numbers of the deep sky, and the planet of a ring. */
const PICTURES: Record<string, string> = {
	andromeda: 'm31',
	crab_nebula: 'm1',
	kilonova: 'ngc4993',
	orion_nebula: 'm42',
	saturn_rings: 'saturn',
	tycho: 'sn1572',
	uranus_rings: 'uranus',
};

const LIST = new Intl.ListFormat('en-GB');

const COLORS: [color: LightColor, name: string][] = [
	['red', 'Red'],
	['green', 'Green'],
	['blue', 'Blue'],
];

const eraObjects = ({ era }: CosmosInstrument) => COSMOS_OBJECTS.filter(object => object.era === era && !object.given);

const brings = (instrument: CosmosInstrument): string =>
	instrument.id === SPECTROSCOPE_ID ? 'The Periodic Table, and Light from the sky' : eraObjects(instrument).map(({ name }) => name).join(', ');

const percent = (amount: number) => `+${Math.round(amount * 100)}%`;

const duration = (seconds: number): string => {
	const [size, unit] = seconds < 120 ? [1, 's'] : seconds < 3600 ? [60, 'min'] : seconds < 2 * 86_400 ? [3600, 'h'] : [86_400, 'days'];
	return `${Math.round(seconds / size)} ${unit}`;
};

const objectCard = ({ boost, era, given, id, light, name, starlight }: CosmosObject) => ({
	boost: `${percent(boost.amount)} ${boost.label}`,
	id,
	instrument: given ? 'Yours from the start' : COSMOS_INSTRUMENTS.find(instrument => instrument.era === era)!.name,
	light: light && LIST.format(COLORS.flatMap(([color, name]) => (light[color] ? [name] : []))),
	name,
	picture: `/cosmos/${PICTURES[id] ?? id}.webp`,
	ringed: id.startsWith('saturn') || id === 'uranus_rings',
	starlight: compact(starlight),
	unlocks: unlockPhrase(objectLinks(id), 'line'),
});

/** The boost most objects give, the others give a third of it. */
const COMMON_BOOST = 0.03;

export const load = () => ({
	apertureCost: compact(apertureCost(0)),
	apertureSeconds: APERTURE_WIDEN_MS / 1000,
	boostPoints: MAX_BOOST_POINTS,
	flashMinutes: IONIZE_FLASH_SECONDS / 60,
	guestLife: GUEST_STAR_LIFE,
	guestMinutes: GUEST_STAR_INTERVAL_MS.map(ms => ms / 60_000).join(' to '),
	guestReward: GUEST_STAR_REWARD_SECONDS,
	instruments: COSMOS_INSTRUMENTS.filter(({ cost }) => cost > 0).map((instrument): GuideCell[] => [
		instrument.name,
		instrument.year,
		priceCell({ amount: instrument.cost, currency: CurrenciesTypes.STARLIGHT }),
		`${instrument.researchMs / 60_000} min`,
		brings(instrument),
	]),
	ionizePercent: IONIZE_STARLIGHT_STEP * 100,
	objects: COSMOS_OBJECTS.map(objectCard),
	observeSeconds: OBSERVE_APS_SECONDS,
	studies: [1, 2, 3, 5, 7, 9, 11, 13].map((level): GuideCell[] => [
		`Level ${level}`,
		duration(studyCost({ starlight: 1 }, level - 1)),
		`x${level + 1}`,
		percent(COMMON_BOOST * (level + 1)),
	]),
	studySeconds: STUDY_MS / 1000,
	tapPercent: SKY_CLICK_TIER_BOOST * 100,
	tapSeconds: SKY_CLICK_STARLIGHT_SECONDS,
	tapTiers: LIST.format(SKY_CLICK_TIERS.map(tier => tier.toLocaleString('en-US'))),
	toFind: COSMOS_OBJECTS.filter(({ given }) => !given).length,
});
