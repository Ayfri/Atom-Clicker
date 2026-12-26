interface ChangelogEntry {
	/** Text split on `**`, odd indices are bold. */
	parts: string[];
	theme: string | undefined;
}

interface ChangelogGroup {
	entries: ChangelogEntry[];
	label: string | undefined;
}

export interface Release {
	/** Only a big update has a name, written after its date. */
	bigUpdate: string | undefined;
	/** Missing on the unreleased changes. */
	date: Date | undefined;
	groups: ChangelogGroup[];
	title: string;
}

/** Release dates are midnight UTC, read in UTC so no time zone shows the day before. */
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC', year: 'numeric' });

export const formatReleaseDate = (date: Date): string => dateFormat.format(date);

/** The name of the newest big update of `Changelog.md`: a release is a big one when its heading names it, as in `# What's new 02-10-2026: Ionize & the Prism`. */
export const latestBigUpdate = (markdown: string): string => markdown.match(/^# .*\d{2}-\d{2}-\d{4}: (.+)$/m)?.[1].trim() ?? '';

/** Reads the `# Release` or `# Release: Big update`, `## Group` and `- **Theme**: text` lines of `Changelog.md`. */
export function parseChangelog(markdown: string): Release[] {
	const result: Release[] = [];
	let release: Release | undefined;
	for (const line of markdown.split('\n')) {
		if (line.startsWith('# ')) {
			const [title, bigUpdate] = line.slice(2).trim().split(': ');
			const [, day, month, year] = title.match(/(\d{2})-(\d{2})-(\d{4})/) ?? [];
			release = { bigUpdate, date: year ? new Date(Date.UTC(+year, +month - 1, +day)) : undefined, groups: [], title };
			result.push(release);
		} else if (line.startsWith('## ')) release?.groups.push({ entries: [], label: line.slice(3).trim() });
		else if (line.startsWith('- ') && release) {
			if (!release.groups.length) release.groups.push({ entries: [], label: undefined });
			const [, theme, text = ''] = line.slice(2).trim().match(/^(?:\*\*(.+?)\*\*:\s*)?(.*)$/) ?? [];
			release.groups.at(-1)!.entries.push({ parts: text.split('**'), theme });
		}
	}
	return result;
}
