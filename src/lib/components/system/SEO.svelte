<script lang="ts">
	import { building } from '$app/env';
	import { PUBLIC_SUPABASE_URL } from '$app/env/public';
	import { page } from '$app/state';
	import { SITE_URL } from '#lib/constants.js';
	import { VERSION } from '@sveltejs/kit';

	const name = 'Atom Clicker';
	const author = 'Ayfri';
	const gameDescription =
		'Atom Clicker is a free incremental game. Click atoms, buy upgrades and generators, prestige through protons, electrons and photons, and climb the leaderboard.';

	/** Set by the `load` of the text pages, the game has none. */
	const meta = $derived(page.data.meta);
	const title = $derived(meta ? `${meta.title} - ${name}` : `${name} - Free Incremental Idle Game`);
	const description = $derived(meta?.description ?? gameDescription);
	const url = $derived(meta ? SITE_URL + page.url.pathname : `${SITE_URL}/`);

	/** Images come from the serving origin, so a preview deploy links its own assets rather than the ones live on the main site. A prerendered page has no real origin. */
	const origin = $derived(building ? SITE_URL : page.url.origin);
	const image = $derived(origin + (meta?.image ?? '/og-image.png'));

	const creator = {
		'@type': 'Person',
		alternateName: 'Pierre Roy',
		image: 'https://ayfri.com/images/avatar.png',
		jobTitle: 'Software Engineer',
		name: author,
		sameAs: ['https://github.com/Ayfri', 'https://www.linkedin.com/in/pierre-roy-ayfri/', 'https://www.twitch.tv/ayfri_', 'https://x.com/Ayfri_'],
		url: 'https://ayfri.com',
	};

	/** `WebSite` gives Google the name shown above the results, it only reads it on the home page. */
	const structuredData = {
		'@context': 'https://schema.org',
		'@graph': [
			{ '@type': 'WebSite', name, url: `${SITE_URL}/` },
			{
				/** Google ignores an app typed only as a `VideoGame`. */
				'@type': ['VideoGame', 'WebApplication'],
				applicationCategory: 'GameApplication',
				author: creator,
				description: gameDescription,
				gamePlatform: 'Web browser',
				genre: ['Incremental', 'Clicker', 'Idle'],
				image: `${SITE_URL}/og-image.png`,
				inLanguage: 'en',
				isAccessibleForFree: true,
				name,
				offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
				operatingSystem: 'Any',
				playMode: 'SinglePlayer',
				publisher: creator,
				url: `${SITE_URL}/`,
			},
		],
	};
</script>

<svelte:head>
	{#if !meta}
		<!-- Auth and quarks both hit Supabase right after mount, so the TLS handshake starts during HTML parse. -->
		<link rel="preconnect" href={PUBLIC_SUPABASE_URL} crossorigin="anonymous" />
	{/if}
	<meta name="description" content={description} />
	<meta name="author" content={author} />
	<meta name="generator" content={`SvelteKit ${VERSION}`} />
	<meta name="theme-color" content="#1a1a1a" />

	<link rel="icon" type="image/svg+xml" href={`${origin}/currencies/atom.svg`} />
	<!-- iOS ignores manifest icons and SVG touch icons, it screenshots the page instead -->
	<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
	<link rel="manifest" href="/manifest.webmanifest" />

	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta property="og:image" content={image} />
	<meta property="og:image:width" content={meta?.image ? '1600' : '1200'} />
	<meta property="og:image:height" content={meta?.image ? '900' : '630'} />
	<meta property="og:image:alt" content={meta?.image ? meta.description : `${name}, a free incremental game with a glowing 3D atom`} />
	<meta property="og:url" content={url} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content={name} />

	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:creator" content="@Ayfri_" />
	<meta name="twitter:site" content="@Ayfri_" />
	<meta name="twitter:title" content={title} />
	<meta name="twitter:description" content={description} />
	<meta name="twitter:image" content={image} />

	<link rel="canonical" href={url} />
	<meta name="robots" content={meta?.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large'} />

	<title>{title}</title>

	{#if !meta}
		{@html `<script type="application/ld+json">${JSON.stringify(structuredData)}<\/script>`}
	{/if}
</svelte:head>
