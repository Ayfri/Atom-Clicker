<script lang="ts">
	import type { ClassValue } from 'svelte/elements';

	interface Props {
		class?: ClassValue;
	}

	let { class: className }: Props = $props();
</script>

<!-- The starship as a small silhouette, nose up. -->
<svg
	class={className}
	aria-hidden="true"
	fill="none"
	viewBox="0 0 24 24"
>
	<path
		class="fill-current"
		d="M12 2C16.500 6 17 12 15.500 17H8.500C7 12 7.500 6 12 2Z"
	/>
	<path
		class="stroke-current"
		d="M8.500 15.500L5 20.500M15.500 15.500L19 20.500M12 18.500V21.500"
		stroke-linecap="round"
		stroke-width="1.800"
	/>
</svg>
