<script lang="ts">
	import { dev } from '$app/env';
	import Starlight from '#components/icons/Starlight.svelte';

	interface Props {
		failure: Error;
		onRetry: () => void;
	}

	let { failure, onRetry }: Props = $props();

	/** The scene draws on WebGPU or WebGL 2. Without either the browser refuses every scene, so a retry alone never helps. */
	const has3D = !!document.createElement('canvas').getContext('webgl2');

	let copied = $state(false);
</script>

<div
	class="absolute top-1/2 left-1/2 flex w-[min(28rem,calc(100%-2rem))] -translate-1/2 flex-col items-center overflow-hidden rounded-2xl bg-[#0b1430]/95 px-5 py-6 text-center text-sm select-text"
	role="alert"
>
	<span class="mb-5 grid size-20 place-items-center rounded-full border border-accent-400/30 bg-accent-500/10 shadow-[0_0_50px] shadow-accent-500/35">
		<Starlight size={44} />
	</span>
	<h2 class="text-xl font-bold text-white">{has3D ? 'The sky failed to load' : 'The Cosmos needs 3D graphics'}</h2>
	<p class="mt-1 text-balance text-white/70">
		{has3D ? 'Something went wrong with the 3D view.' : 'Turn on hardware acceleration in your browser settings, then restart the browser.'}
		Your Starlight keeps coming in meanwhile.
	</p>
	<p class="mt-2 max-w-full text-xs break-words text-white/40">{failure.message}</p>
	{#if dev && failure.stack}
		<pre class="mt-3 max-h-48 w-full overflow-auto rounded bg-black/40 p-2 text-left font-mono text-[11px] whitespace-pre-wrap text-white/60">{failure.stack}</pre>
	{/if}
	<div class="mt-5 flex gap-2">
		<button
			class="min-h-11 rounded-lg bg-accent-600 px-5 py-2 font-semibold text-white transition-colors hover:bg-accent-500"
			onclick={onRetry}
		>
			Try again
		</button>
		{#if dev}
			<button
				class="min-h-11 rounded-lg bg-white/10 px-3 py-1.5 hover:bg-white/15"
				onclick={() => {
					void navigator.clipboard.writeText(failure.stack ?? failure.message).then(() => (copied = true));
					setTimeout(() => (copied = false), 1500);
				}}
			>
				{copied ? 'Copied' : 'Copy error'}
			</button>
		{/if}
	</div>
</div>
