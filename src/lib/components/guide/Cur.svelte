<script lang="ts">
	import { GUIDE_CURRENCIES, type GuideCurrency } from '#data/guide.js';

	interface Props {
		/** Shown instead of the name, for `31 Protons` or a singular. */
		label?: string;
		name: GuideCurrency['name'];
	}

	let { label, name }: Props = $props();

	const currency = $derived(GUIDE_CURRENCIES.find(entry => entry.name === name)!);
</script>

<!-- A currency named in a sentence: its color and the way to its page. No icon, several of them in a paragraph make it hard to read. -->
<a class="cur font-semibold underline-offset-3 hover:underline" href="/guide/currencies/{currency.slug}" style:color={currency.color}>{label ?? name}</a>
