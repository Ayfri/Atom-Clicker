<script lang="ts">
	import { CURRENCIES } from '#lib/data/currencies.js';
	import SvgIcon, { type IconProps } from './SvgIcon.svelte';

	let { color = CURRENCIES['Colonists'].color, size = 18, ...props }: IconProps = $props();
</script>

<SvgIcon stroke-width="2" {color} {size} {...props}>
	<circle cx="12" cy="7.5" r="3" />
	<path d="M6.5 20.5a5.5 5.5 0 0 1 11 0" />
	<circle cx="4.8" cy="10" r="1.9" />
	<path d="M1.5 19.5a3.4 3.4 0 0 1 4.6-3.2" />
	<circle cx="19.2" cy="10" r="1.9" />
	<path d="M22.5 19.5a3.4 3.4 0 0 0-4.6-3.2" />
</SvgIcon>
