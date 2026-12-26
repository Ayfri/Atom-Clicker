import { COLLIDER_STEP, COLLIDER_STEP_BONUS } from '#data/collider.js';
import { CurrenciesTypes } from '#data/currencies.js';
import { DAILY_QUEST_COUNT } from '#data/dailyQuests.js';
import { PHOTON_UPGRADES } from '#data/photonUpgrades.js';
import { APP_REWARD_QUARKS, QUARK_ACHIEVEMENT_REWARD } from '#data/quarks.js';
import { QUARK_SHOP } from '#data/quarkShop.js';
import { UPGRADES } from '#data/upgrades.js';
import { APP_PRODUCTION_PERCENT } from '#lib/constants.js';
import { priceCell, skillPrice, skillRows } from '#lib/server/guide.server.js';
import type { GuideCell } from '#lib/types/guide.js';

const shop = Object.values(QUARK_SHOP);

const cosmeticPrices = shop.filter(({ type }) => type === 'banner' || type === 'theme').map(({ cost }) => cost);

const { baseCost, name: photonUpgrade } = PHOTON_UPGRADES.offline_progress;

export const load = () => ({
	achievementQuarks: QUARK_ACHIEVEMENT_REWARD,
	appPercent: APP_PRODUCTION_PERCENT,
	appQuarks: APP_REWARD_QUARKS,
	colliderPercent: COLLIDER_STEP_BONUS * 100,
	colliderStep: COLLIDER_STEP.toLocaleString('en-US'),
	cosmetics: `${Math.min(...cosmeticPrices)} to ${Math.max(...cosmeticPrices)}`,
	dailyQuests: DAILY_QUEST_COUNT,
	offline: skillPrice('offlineProgress'),
	offlineUpgrades: [
		...Object.values(UPGRADES)
			.filter(({ familyName }) => familyName === 'Offline Cap')
			.map(({ cost, description, name }) => [name, priceCell(cost), description]),
		...skillRows(['offlineAutoUpgrades', 'offlineAutoClick']),
		[photonUpgrade, priceCell({ amount: baseCost, currency: CurrenciesTypes.PHOTONS }), 'Automatic generator buyers and photon clicks keep going while you are away, at 1/120 speed'],
	] satisfies GuideCell[][],
	shop: shop
		.filter(({ type }) => type === 'boost' || type === 'convenience')
		.toSorted((a, b) => a.cost - b.cost)
		.map(({ cost, description, iconStack, name }): GuideCell[] => [{ icon: iconStack?.icon, text: name }, cost, description]),
});
