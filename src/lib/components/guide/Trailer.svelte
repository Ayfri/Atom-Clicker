<script lang="ts">
	import Brand from '#components/icons/Brand.svelte';
	import type { Snippet } from 'svelte';

	interface Props {
		/** More links, next to the one to the video. */
		children?: Snippet;
		description: string;
		/** File of `static/guide/`, a copy of the YouTube thumbnail so that the page asks nothing of YouTube. */
		image: string;
		title: string;
		/** YouTube id. */
		video: string;
	}

	let { children, description, image, title, video }: Props = $props();

	const href = $derived(`https://www.youtube.com/shorts/${video}`);
</script>

<div class="flex items-center gap-5 sm:gap-7">
	<a aria-label="Watch {title} on YouTube" class="group relative w-28 shrink-0 overflow-hidden rounded-xl sm:w-36" {href}>
		<img alt="" class="aspect-9/16 w-full object-cover transition-[filter] group-hover:brightness-125" height="640" loading="lazy" src="/guide/{image}.webp" width="360" />
		<span class="absolute inset-0 flex items-center justify-center">
			<Brand class="text-white drop-shadow-[0_2px_6px_black] transition-[color,scale] group-hover:scale-110 group-hover:text-[#ff0033]" name="youtube" size={44} />
		</span>
	</a>
	<div class="flex min-w-0 flex-col items-start gap-2">
		<h3 class="text-lg font-bold text-white">{title}</h3>
		<p class="max-w-prose text-sm leading-relaxed text-white/60">{description}</p>
		<div class="mt-1 flex flex-wrap gap-2 text-sm font-semibold">
			<a class="flex items-center gap-2 rounded-lg bg-accent-800 px-3.5 py-2.5 text-white transition-colors hover:bg-accent-700" {href}><Brand name="youtube" /> Watch the trailer</a>
			{@render children?.()}
		</div>
	</div>
</div>
