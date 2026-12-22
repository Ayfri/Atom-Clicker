import { describe, expect, test } from 'bun:test';
import { latestBigUpdate } from '#lib/changelog.js';

describe('latestBigUpdate', () => {
	test('is the newest named release, past the unreleased changes and the small releases above it', () => {
		const markdown = "# Unreleased: Later\n\n# What's new 24-12-2026\n\n- **Fix**: text\n\n# What's new 22-12-2026: Interstellar\n\n# What's new 07-11-2026: The Cosmos\n";
		expect(latestBigUpdate(markdown)).toBe('Interstellar');
	});

	test('is empty when no release has a name, as in an error page answered in place of the file', () => {
		expect(latestBigUpdate('<!doctype html>')).toBe('');
	});
});
