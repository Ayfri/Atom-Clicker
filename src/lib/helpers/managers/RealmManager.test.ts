import { beforeEach, describe, expect, test } from 'bun:test';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { realmManager } from '#helpers/managers/RealmManager.svelte.js';

beforeEach(() => {
	gameManager.resetAll();
	realmManager.cosmosOpen = false;
	realmManager.tableOpen = false;
	realmManager.cosmosPanel = null;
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

	test('closes when the Periodic Table opens, and stays closed when the Table closes', () => {
		openShipPanel();
		realmManager.tableOpen = true;
		expect(realmManager.cosmosPanel).toBeNull();
		realmManager.tableOpen = false;
		expect(realmManager.cosmosPanel).toBeNull();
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
