import { describe, expect, test } from 'bun:test';
import { latestBigUpdate, parseChangelog } from '#lib/changelog.js';

test('parseChangelog reads the date, the big update, the groups and the themes', () => {
	const [unreleased, release] = parseChangelog("# Unreleased\n\n- Plain\n\n# What's new 22-12-2026: Interstellar\n\n## New\n\n- **Ship**: a **big** one\n");
	expect(unreleased).toEqual({ bigUpdate: undefined, date: undefined, groups: [{ entries: [{ parts: ['Plain'], theme: undefined }], label: undefined }], title: 'Unreleased' });
	expect(release).toEqual({
		bigUpdate: 'Interstellar',
		date: new Date('2026-12-22'),
		groups: [{ entries: [{ parts: ['a ', 'big', ' one'], theme: 'Ship' }], label: 'New' }],
		title: "What's new 22-12-2026",
	});
});

describe('latestBigUpdate', () => {
	test('is the newest named release, past the unreleased changes and the small releases above it', () => {
		const markdown = "# Unreleased: Later\n\n# What's new 24-12-2026\n\n- **Fix**: text\n\n# What's new 22-12-2026: Interstellar\n\n# What's new 07-11-2026: The Cosmos\n";
		expect(latestBigUpdate(markdown)).toBe('Interstellar');
	});

	test('is empty when no release has a name, as in an error page answered in place of the file', () => {
		expect(latestBigUpdate('<!doctype html>')).toBe('');
	});
});
