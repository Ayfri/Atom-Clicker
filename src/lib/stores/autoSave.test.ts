import { describe, expect, test } from 'bun:test';
import { readAutoSave } from '#stores/autoSave.svelte.js';
import { useMemoryStorage } from '../../../tests/memoryStorage.js';

const storage = useMemoryStorage();

describe('cloud auto-save default', () => {
	test('is on for a new player and for one who never touched the old switch', () => {
		expect(readAutoSave()).toBe(true);
		storage.set('cloudAutoSaveEnabled', 'false');
		expect(readAutoSave()).toBe(true);
	});

	test('stays off for a player who declined the old prompt', () => {
		storage.set('cloudAutoSaveEnabled', 'false');
		storage.set('cloudSavePromptSeen:id', 'true');
		expect(readAutoSave()).toBe(false);
	});

	test('follows the switch once it is stored', () => {
		storage.set('cloudAutoSaveEnabled', 'true');
		storage.set('cloudAutoSave', 'off');
		expect(readAutoSave()).toBe(false);
	});
});
