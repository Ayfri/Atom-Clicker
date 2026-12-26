import { error } from '@sveltejs/kit';
import { GUIDE_CURRENCIES } from '#data/guide.js';
import { EARLY_CURRENCY_GUIDES } from '#lib/server/guideCurrencies.server.js';
import { LATE_CURRENCY_GUIDES } from '#lib/server/guideLateCurrencies.server.js';

export const entries = () => GUIDE_CURRENCIES.map(({ slug }) => ({ slug }));

export const load = ({ params }) => {
	const guide = EARLY_CURRENCY_GUIDES[params.slug] ?? LATE_CURRENCY_GUIDES[params.slug];
	if (!guide) error(404, 'No such currency');
	return { guide };
};
