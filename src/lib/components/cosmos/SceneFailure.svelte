<script lang="ts">
	import { dev } from '$app/env';

	interface Props {
		failure: Error;
		onRetry: () => void;
	}

	let { failure, onRetry }: Props = $props();

	let copied = $state(false);
</script>

<div
	class="absolute top-1/2 left-1/2 flex w-[min(28rem,calc(100%-2rem))] -translate-1/2 flex-col gap-3 rounded-xl bg-[#0b1430]/95 p-4 text-sm select-text"
	role="alert"
>
	<p class="font-semibold text-red-300">The 3D view failed to start.</p>
	<p class="break-words text-white/80">{failure.message}</p>
	{#if dev && failure.stack}
		<pre class="max-h-48 overflow-auto rounded bg-black/40 p-2 font-mono text-[11px] whitespace-pre-wrap text-white/60">{failure.stack}</pre>
	{/if}
	<div class="flex gap-2">
		<button
			class="min-h-11 rounded-lg bg-white/10 px-3 py-1.5 hover:bg-white/15"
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
