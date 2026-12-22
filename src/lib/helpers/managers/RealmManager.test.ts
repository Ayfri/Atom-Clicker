import { beforeEach, describe, expect, test } from 'bun:test';
import { watch } from '../../../../tests/watch.svelte.js';
import { RealmTypes } from '#data/realms.js';
import { SHIPYARD_ELEMENTS, STAR_CHART_TARGETS } from '#data/starship.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
import { statsConfig } from '#helpers/stats.js';

beforeEach(() => {
	gameManager.resetAll();
	realmManager.cosmosOpen = false;
	realmManager.tableOpen = false;
	realmManager.cosmosPanel = null;
	realmManager.shipIntroPlaying = false;
});

function openShipPanel() {
	realmManager.cosmosOpen = true;
	realmManager.cosmosPanel = 'ship';
}

describe('cosmosPanel', () => {
	test('closes with the Cosmos', () => {
		openShipPanel();
		realmManager.cosmosOpen = false;
		expect(realmManager.cosmosPanel).toBeNull();
	});

	test('stays up under the Periodic Table, so closing the Table gives the ship back', () => {
		openShipPanel();
		realmManager.tableOpen = true;
		expect(realmManager.cosmosPanel).toBe('ship');
		realmManager.tableOpen = false;
		expect(realmManager.cosmosPanel).toBe('ship');
	});

	test('closes on a save load', () => {
		openShipPanel();
		gameManager.loadSaveData(gameManager.getCurrentState());
		expect(realmManager.cosmosPanel).toBeNull();
	});

	test('a hard reset closes the panel and the Table, whose locked view would freeze the new game', () => {
		openShipPanel();
		realmManager.tableOpen = true;
		gameManager.reset();
		expect(realmManager.cosmosPanel).toBeNull();
		expect(realmManager.tableOpen).toBe(false);
	});

	test('survives the Cosmos being opened again and the Table being closed while it is up', () => {
		openShipPanel();
		realmManager.cosmosOpen = true;
		realmManager.tableOpen = false;
		expect(realmManager.cosmosPanel).toBe('ship');
	});
});

describe('openMap', () => {
	test('opens the Cosmos on the map and closes the Table it came from', () => {
		radiationManager.ionizes = 1;
		realmManager.tableOpen = true;
		realmManager.openMap();
		expect(realmManager.cosmosOpen).toBe(true);
		expect(realmManager.cosmosPanel).toBe('map');
		expect(realmManager.tableOpen).toBe(false);
		expect(realmManager.hintScope).toBe('map');
	});

	test('closes with the Cosmos and on a save load', () => {
		realmManager.openMap();
		realmManager.cosmosOpen = false;
		expect(realmManager.cosmosPanel).toBeNull();
		realmManager.openMap();
		gameManager.loadSaveData(gameManager.getCurrentState());
		expect(realmManager.cosmosPanel).toBeNull();
	});
});

describe('openShip', () => {
	beforeEach(() => {
		periodicManager.identified = [...SHIPYARD_ELEMENTS];
	});

	test('closes the Table, opens the Cosmos and shows the sheet only once the presentation was seen', () => {
		realmManager.tableOpen = true;
		realmManager.openShip();
		expect(realmManager.tableOpen).toBe(false);
		expect(realmManager.cosmosOpen).toBe(true);
		expect(realmManager.cosmosPanel).toBeNull();

		galaxyManager.introSeen = true;
		realmManager.openShip();
		expect(realmManager.cosmosPanel).toBe('ship');
	});

	test('leaves the sheet shut while the shipyard is locked, and takes the place of the map', () => {
		galaxyManager.introSeen = true;
		periodicManager.identified = [];
		realmManager.openShip();
		expect(realmManager.cosmosPanel).toBeNull();

		periodicManager.identified = [...SHIPYARD_ELEMENTS];
		realmManager.openMap();
		realmManager.openShip();
		expect(realmManager.cosmosPanel).toBe('ship');
	});
});

describe('hintScope', () => {
	test('is the shipyard while its sheet is open, the Table over it, the Cosmos once it closes', () => {
		radiationManager.ionizes = 1;
		realmManager.cosmosOpen = true;
		expect(realmManager.hintScope).toBe('cosmos');
		realmManager.cosmosPanel = 'ship';
		expect(realmManager.hintScope).toBe('ship');
		realmManager.tableOpen = true;
		expect(realmManager.hintScope).toBe('table');
		realmManager.tableOpen = false;
		realmManager.cosmosPanel = null;
		expect(realmManager.hintScope).toBe('cosmos');
	});

	test('is the star system while the ship is parked at a star, the map and the shipyard sheet over it, the Cosmos at Sol and during a flight', () => {
		radiationManager.ionizes = 1;
		realmManager.cosmosOpen = true;
		const saved = structuredClone(statsConfig.galaxy.defaultValue);
		galaxyManager.loadState({ ...saved, charts: [...STAR_CHART_TARGETS], location: 'tau_ceti' });
		expect(realmManager.hintScope).toBe('system');
		realmManager.cosmosPanel = 'map';
		expect(realmManager.hintScope).toBe('map');
		realmManager.cosmosPanel = 'ship';
		expect(realmManager.hintScope).toBe('ship');
		realmManager.cosmosPanel = null;
		galaxyManager.flight = { arrivesAt: 2, departedAt: 1, from: 'tau_ceti', to: 'sol' };
		expect(realmManager.hintScope).toBe('cosmos');
		galaxyManager.loadState(saved);
		expect(realmManager.hintScope).toBe('cosmos');
	});
});

describe('live', () => {
	test('follows the pulse on screen, the value itself when fast, and nothing off screen', () => {
		const slow = watch(() => realmManager.live(RealmTypes.ATOMS, () => gameManager.atoms));
		const fast = watch(() => realmManager.live(RealmTypes.ATOMS, () => gameManager.atoms, true));
		const hidden = watch(() => realmManager.live(RealmTypes.PHOTONS, () => gameManager.atoms, true));
		const reads = () => [slow.value, fast.value, hidden.value];

		gameManager.addAtoms(5);
		expect(reads()).toEqual([0, 5, 0]);
		realmManager.pulse();
		expect(reads()).toEqual([5, 5, 0]);

		for (const watched of [slow, fast, hidden]) watched.stop();
	});
});

describe('shipIntroPlaying', () => {
	test('is independent of the Periodic Table introduction', () => {
		realmManager.cosmosOpen = true;
		realmManager.playShipIntro();
		expect(realmManager.shipIntroPlaying).toBe(true);
		expect(realmManager.introPlaying).toBe(false);
	});

	test('ends with the Cosmos, so a reopened Cosmos plays it again from the trigger', () => {
		realmManager.cosmosOpen = true;
		realmManager.playShipIntro();
		realmManager.cosmosOpen = false;
		expect(realmManager.shipIntroPlaying).toBe(false);
	});

	test('ends when the Periodic Table opens over it', () => {
		realmManager.cosmosOpen = true;
		realmManager.playShipIntro();
		realmManager.tableOpen = true;
		expect(realmManager.shipIntroPlaying).toBe(false);
	});

	test('ends on a save load', () => {
		realmManager.cosmosOpen = true;
		realmManager.playShipIntro();
		gameManager.loadSaveData(gameManager.getCurrentState());
		expect(realmManager.shipIntroPlaying).toBe(false);
	});

	test('survives the Table closing and the Cosmos opening again', () => {
		realmManager.cosmosOpen = true;
		realmManager.playShipIntro();
		realmManager.tableOpen = false;
		realmManager.cosmosOpen = true;
		expect(realmManager.shipIntroPlaying).toBe(true);
	});
});
