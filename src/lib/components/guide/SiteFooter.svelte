<script lang="ts">
	import Atom from '#components/icons/Atom.svelte';
	import Brand from '#components/icons/Brand.svelte';
	import Discord from '#components/icons/Discord.svelte';
	import GitHub from '#components/icons/GitHub.svelte';
	import { Coffee, MessageSquare, X } from '@lucide/svelte';

	const PAGES = [
		{ href: '/guide', label: 'Guide' },
		{ href: '/leaderboard', label: 'Leaderboard' },
		{ href: '/changelog', label: 'Changelog' },
	] as const;

	const COMMUNITY = [
		{ hover: 'hover:text-[#8c9eff]', href: 'https://discord.ayfri.com', Icon: Discord, label: 'Discord' },
		{ hover: 'hover:text-white', href: 'https://github.com/Ayfri/Atom-Clicker', Icon: GitHub, label: 'GitHub' },
		{ hover: 'hover:text-yellow-300', href: 'https://buymeacoffee.com/ayfri', Icon: Coffee, label: 'Buy me a coffee' },
	] as const;

	const SOCIALS = [
		{ hover: 'hover:text-[#ff0033]', href: 'https://www.youtube.com/@Ayfri', icon: 'youtube', label: 'YouTube' },
		{ hover: 'hover:text-[#ff3d7f]', href: 'https://www.instagram.com/ayfri_/', icon: 'instagram', label: 'Instagram' },
		{ hover: 'hover:text-[#25f4ee]', href: 'https://www.tiktok.com/@ayfri__', icon: 'tiktok', label: 'TikTok' },
	] as const;

	const LINK = 'flex items-center gap-2 py-1.5 transition-colors';

	let contact = $state.raw<HTMLDialogElement>();
	/** The form comes from another site, it only loads for someone who asks for it. */
	let contactOpened = $state(false);

	function openContact() {
		contactOpened = true;
		contact?.showModal();
	}
</script>

<footer class="mt-8 border-t border-white/10 bg-black/20 px-4 text-sm text-white/60">
	<div class="mx-auto flex max-w-4xl flex-col items-center gap-8 py-10">
		<div class="flex flex-col items-center gap-4 text-center">
			<p class="text-lg font-bold text-white">Still reading? The atom won't click itself. <span class="text-white/40">Well, not yet.</span></p>
			<!-- A full load, so the game always starts on the current build. -->
			<a
				class="group flex items-center gap-2.5 rounded-xl bg-accent-600 px-7 py-3 text-base font-bold text-white transition-[background-color,scale] hover:scale-105 hover:bg-accent-500 active:scale-95"
				data-sveltekit-reload
				href="/"
			>
				<Atom class="transition-transform duration-700 group-hover:rotate-180" color="white" size={22} />
				Play Atom Clicker
			</a>
		</div>

		<div class="flex w-full flex-wrap items-center justify-center gap-x-6 gap-y-1 font-medium sm:justify-between">
			<nav aria-label="Footer" class="flex gap-x-5">
				{#each PAGES as { href, label } (href)}
					<a class="{LINK} hover:text-white" {href}>{label}</a>
				{/each}
			</nav>
			<div class="flex flex-wrap items-center justify-center gap-x-5">
				{#each COMMUNITY as { hover, href, Icon, label } (href)}
					<a class="{LINK} {hover}" {href}><Icon size={16} /> {label}</a>
				{/each}
				<button
					class="flex items-center gap-2 rounded-lg bg-accent-800 px-3.5 py-2 font-semibold text-white transition-colors hover:bg-accent-700"
					onclick={openContact}
					type="button"
				>
					<MessageSquare aria-hidden="true" size={16} /> Contact
				</button>
			</div>
		</div>

		<div class="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
			<p class="text-xs text-white/40">
				Made with ❤️ by <a class="font-semibold text-white/70 transition-colors hover:text-white" href="https://ayfri.com">Ayfri</a>. Free, with no ads.
			</p>
			<div class="flex">
				{#each SOCIALS as { hover, href, icon, label } (href)}
					<a aria-label="Ayfri on {label}" class={['p-2.5 transition-colors', hover]} {href} title={label}><Brand name={icon} size={18} /></a>
				{/each}
			</div>
		</div>
	</div>
</footer>

<dialog
	bind:this={contact}
	aria-label="Contact"
	class="m-auto h-[min(46rem,90dvh)] w-[min(44rem,calc(100vw-2rem))] flex-col rounded-xl bg-accent-900 text-white open:flex"
	closedby="any"
>
	<div class="flex items-center justify-between py-2 pr-2 pl-5">
		<h2 class="text-lg font-bold">Contact</h2>
		<button aria-label="Close" class="flex size-10 items-center justify-center rounded-lg transition-colors hover:bg-white/10" onclick={() => contact?.close()} type="button">
			<X size={20} />
		</button>
	</div>
	{#if contactOpened}
		<iframe class="min-h-0 w-full flex-1 px-3 [color-scheme:light]" src="https://tally.so/embed/mO8OxM?align-left=1&transparent-background=1" title="Feedback form"></iframe>
	{/if}
</dialog>

<style>
	/* Rises into place and leaves the same way. `allow-discrete` keeps the closed dialog on screen until its exit is over. */
	dialog {
		opacity: 0;
		scale: 0.94;
		transition:
			display 0.25s allow-discrete,
			opacity 0.25s ease-out,
			overlay 0.25s allow-discrete,
			scale 0.3s cubic-bezier(0.34, 1.4, 0.64, 1),
			translate 0.3s cubic-bezier(0.34, 1.4, 0.64, 1);
		translate: 0 2rem;

		&::backdrop {
			background: rgb(0 0 0 / 0.7);
			opacity: 0;
			transition:
				display 0.25s allow-discrete,
				opacity 0.25s ease-out,
				overlay 0.25s allow-discrete;
		}

		&[open] {
			opacity: 1;
			scale: 1;
			translate: 0;

			&::backdrop {
				opacity: 1;
			}
		}
	}

	@starting-style {
		dialog[open] {
			opacity: 0;
			scale: 0.94;
			translate: 0 2rem;

			&::backdrop {
				opacity: 0;
			}
		}
	}

	@media (prefers-reduced-motion: reduce) {
		dialog,
		dialog[open] {
			scale: 1;
			translate: 0;
		}
	}
</style>
