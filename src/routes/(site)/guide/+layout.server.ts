import { GUIDE_CHAPTERS, GUIDE_CURRENCIES } from '#data/guide.js';

export const prerender = true;

export const load = ({ url }) => {
	const image = `/og${url.pathname}.jpg`;
	const chapter = GUIDE_CHAPTERS.find(({ slug }) => url.pathname === `/guide/${slug}`);
	if (chapter) {
		return { meta: { description: chapter.description, image, title: `${chapter.title} - Guide` } };
	}
	const currency = GUIDE_CURRENCIES.find(({ slug }) => url.pathname === `/guide/currencies/${slug}`);
	if (currency) return { meta: { description: currency.description, image, title: `${currency.name}: how to earn and spend - Guide` } };
	return {
		meta: {
			description: 'The complete Atom Clicker guide: every chapter from the first click to the late game, and a page for each currency.',
			image,
			title: 'Guide',
		},
	};
};
