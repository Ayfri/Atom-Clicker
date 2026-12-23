<script lang="ts">
	interface Props {
		alt: string;
		caption: string;
		/** The picture on screen at load, the others wait for the scroll. */
		eager?: boolean;
		/** File of `static/guide/`, all captured at 1600x900. */
		name: string;
	}

	let { alt, caption, eager = false, name }: Props = $props();
</script>

<figure class="my-2 flex flex-col gap-2">
	<!-- The full picture, details are hard to read at the width of the text on a phone. -->
	<a href="/guide/{name}.webp" target="_blank">
		<img
			class="aspect-video w-full rounded-xl"
			fetchpriority={eager ? 'high' : undefined}
			height="900"
			loading={eager ? 'eager' : 'lazy'}
			src="/guide/{name}.webp"
			width="1600"
			{alt}
		/>
	</a>
	<figcaption class="text-center text-sm text-white/50">{caption}</figcaption>
</figure>
