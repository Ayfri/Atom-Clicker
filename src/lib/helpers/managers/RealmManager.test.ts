import { beforeEach, describe, expect, test } from 'bun:test';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
import { realmManager } from '#helpers/managers/RealmManager.svelte.js';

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
