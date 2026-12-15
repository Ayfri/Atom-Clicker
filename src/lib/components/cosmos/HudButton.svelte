<script
	lang="ts"
	module
>
	import type { Component } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	export interface HudButtonProps extends HTMLButtonAttributes {
		active?: boolean;
		icon: Component<{ class?: string; size?: number }>;
		label: string;
		labelled?: 'always' | 'md';
		/** Something waits behind the button: the game's notification dot sits on its icon. */
		notification?: boolean;
	}
</script>

<script lang="ts">
	import NotificationDot from '#components/ui/NotificationDot.svelte';

	let { active = false, class: className, icon: Icon, label, labelled, notification = false, ...rest }: HudButtonProps = $props();
</script>

<button
	class={[
		'relative flex h-11 min-w-11 items-center justify-center gap-2 rounded-lg text-xs font-semibold ring-1 transition-colors disabled:cursor-not-allowed disabled:opacity-40 md:h-10 md:min-w-10',
		!labelled && 'w-11 md:w-10',
		labelled === 'md' && 'px-3 max-md:w-11 max-md:px-0',
		labelled === 'always' && 'px-3',
		active ? 'bg-accent-600 text-white ring-accent-400/60' : 'bg-accent-900/80 text-accent-300 ring-accent-500/30 enabled:hover:bg-accent-800',
		className,
	]}
	aria-label={label}
	type="button"
	{...rest}
>
	<NotificationDot
		class="relative flex"
		hasNotification={notification}
	>
		<Icon size={18} />
	</NotificationDot>
	{#if labelled}
		<span class={labelled === 'md' ? 'max-md:hidden' : undefined}>{label}</span>
	{/if}
</button>
