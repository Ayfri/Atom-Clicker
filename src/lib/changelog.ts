/** The name of the newest big update of `Changelog.md`: a release is a big one when its heading names it, as in `# What's new 02-10-2026: Ionize & the Prism`. */
export const latestBigUpdate = (markdown: string): string => markdown.match(/^# .*\d{2}-\d{2}-\d{4}: (.+)$/m)?.[1].trim() ?? '';
