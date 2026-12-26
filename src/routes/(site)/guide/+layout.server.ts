import { GUIDE_CHAPTERS, GUIDE_CURRENCIES } from '#data/guide.js';

export const prerender = true;

export const load = ({ url }) => {
	const chapter = GUIDE_CHAPTERS.find(({ slug }) => url.pathname === `/guide/${slug}`);
	if (chapter) {
		return { meta: { description: chapter.description, image: chapter.image && `/guide/${chapter.image}.webp`, title: `${chapter.title} - Guide` } };
	}
	const currency = GUIDE_CURRENCIES.find(({ slug }) => url.pathname === `/guide/currencies/${slug}`);
	if (currency) return { meta: { description: currency.description, title: `${currency.name}: how to earn and spend - Guide` } };
	return {
		meta: {
			description: 'The complete Atom Clicker guide: every chapter from the first click to the late game, and a page for each currency.',
			title: 'Guide',
		},
	};
};
