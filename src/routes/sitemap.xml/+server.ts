import { GUIDE_CHAPTERS, GUIDE_CURRENCIES } from '#data/guide.js';
import { parseChangelog } from '#lib/changelog.js';
import { SITE_URL } from '#lib/constants.js';

export const prerender = true;

/** Google only trusts `lastmod` when it is true, so the pages a release changes carry its date and the others none. It ignores `changefreq` and `priority`. */
export const GET = async ({ fetch }) => {
	const released = parseChangelog(await (await fetch('/Changelog.md')).text())
		.find(release => release.date)
		?.date?.toISOString()
		.slice(0, 10);
	const pages: { lastmod?: string; path: string }[] = [
		{ lastmod: released, path: '/' },
		{ lastmod: released, path: '/changelog' },
		{ path: '/guide' },
		...GUIDE_CHAPTERS.map(({ slug }) => ({ path: `/guide/${slug}` })),
		...GUIDE_CURRENCIES.map(({ slug }) => ({ path: `/guide/currencies/${slug}` })),
	];

	const urls = pages.map(({ lastmod, path }) => `\t<url>\n\t\t<loc>${SITE_URL}${path}</loc>${lastmod ? `\n\t\t<lastmod>${lastmod}</lastmod>` : ''}\n\t</url>`);
	return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`, {
		headers: { 'Content-Type': 'application/xml' },
	});
};
