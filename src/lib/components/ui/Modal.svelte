<script module lang="ts">
	/** Escape only closes the topmost modal, a Login opened over Settings would otherwise close both. */
	const stack: symbol[] = [];
</script>

<script lang="ts">
	import { fade, fly, scale } from '#helpers/transitions.js';
	import { ui } from '#stores/ui.svelte.js';
	import { X } from '@lucide/svelte';
	import { onMount, type Snippet } from 'svelte';
	import type { ClassValue } from 'svelte/elements';
	import { prefersReducedMotion } from 'svelte/motion';

	interface Props {
		children?: Snippet;
		/** Dialog only, replaces its default border and background. */
		class?: ClassValue;
		containerClass?: string;
		/** Pauses the realm canvases, on by default for full modals. */
		cover?: boolean;
		/** A centered card sized to its content, whose heading lives in its children while `title` names it for screen readers. */
		dialog?: boolean;
		/** On desktop, sized to its content up to 85vh instead of always 85vh tall. */
		fit?: boolean;
		header?: Snippet;
		onClose?: () => void;
		title?: string;
		width?: 'sm' | 'md' | 'lg' | 'xl';
	}

	let { children, class: className, containerClass, cover, dialog = false, fit = false, header, onClose = () => {}, title, width = 'md' }: Props = $props();

	const widthClasses = $derived({ lg: 'max-w-5xl', md: 'max-w-3xl', sm: 'max-w-xl', xl: 'max-w-7xl' }[width]);

	/** A full modal pauses the canvases on every screen: one under the desktop blur redoes the blur each frame. A dialog covers only with `cover`. */
	$effect(() => {
		if (cover ?? !dialog) return ui.cover();
	});

	const id = Symbol();
	onMount(() => {
		stack.push(id);
		return () => stack.splice(stack.indexOf(id), 1);
	});

	let overlay = $state<HTMLDivElement>();
	let closing = false;

	/**
	 * Fades out with WAAPI, then calls `onClose`: a Svelte outro makes the modal `inert`, which restyles ~900 elements in the Skill Tree.
	 * The fade is cancelled a frame later so a refused close shows the modal again.
	 */
	function requestClose() {
		if (closing) return;
		if (!overlay || prefersReducedMotion.current) return onClose();
		closing = true;
		const animation = overlay.animate([{ opacity: 0 }], { duration: 200, fill: 'forwards' });
		animation.finished.then(() => {
			onClose();
			requestAnimationFrame(() => {
				animation.cancel();
				closing = false;
			});
		});
	}
</script>

<svelte:window onkeydown={e => e.key === 'Escape' && stack.at(-1) === id && requestClose()} />

{#snippet close(className: string, size: number)}
	<button aria-label="Close" class={['flex shrink-0 items-center justify-center rounded-lg transition-colors *:hover:stroke-3', className]} onclick={requestClose} type="button">
		<X class="transition-all duration-300" {size} />
	</button>
{/snippet}

<!-- No Svelte exit transition, `requestClose()` plays the exit (see its comment for why). -->
<div
	bind:this={overlay}
	class={['overlay fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs', dialog && 'p-4']}
	in:fade={{ duration: 200 }}
	onclick={e => e.target === e.currentTarget && requestClose()}
	role="presentation"
>
	{#if dialog}
		<div
			aria-label={title}
			aria-modal="true"
			class={[
				'custom-scrollbar relative max-h-full w-full max-w-md overflow-y-auto rounded-2xl p-6 shadow-2xl',
				className ?? 'border border-white/10 bg-linear-to-b from-accent-800 to-accent-900',
			]}
			role="dialog"
			tabindex="-1"
			transition:scale={{ duration: 250, start: 0.9 }}
		>
			<div class="absolute top-3 right-3 z-10">{@render close('size-8 text-white/50 hover:text-white', 18)}</div>
			{@render children?.()}
		</div>
	{:else}
		<div
			aria-label={title}
			aria-modal="true"
			class={[
				'modal flex h-dvh w-screen md:w-[85vw] flex-col overflow-hidden md:rounded-2xl shadow-2xl bg-linear-to-br from-accent-900 to-accent-800',
				fit ? 'md:h-auto md:max-h-[85vh]' : 'md:h-[85vh]',
				widthClasses,
			]}
			role="dialog"
			tabindex="-1"
			transition:fly={{ duration: 300, y: -100 }}
		>
			<div class="flex items-center justify-between gap-4 border-b border-white/10 bg-black/40 p-4 sm:px-6">
				{#if header}
					{@render header()}
				{:else if title}
					<h2 class="flex-1 text-2xl font-bold text-white">{title}</h2>
				{:else}
					<div class="flex-1"></div>
				{/if}
				{@render close('size-10', 24)}
			</div>

			<div class={['flex-1 overflow-y-auto p-4 sm:p-8', containerClass]}>
				{@render children?.()}
			</div>
		</div>
	{/if}
</div>
