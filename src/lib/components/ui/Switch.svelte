<script lang="ts">
	interface Props {
		checked: boolean;
		label: string;
		onchange?: (checked: boolean) => void;
	}

	let { checked = $bindable(), label, onchange }: Props = $props();
</script>

<!-- The knob is a small atom: it springs across, leans the way it is pressed, and its electron makes one turn as it lights up. -->
<button
	aria-checked={checked}
	aria-label={label}
	class={[
		'group relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-[background-color,box-shadow] duration-300 before:absolute before:-inset-2 focus-visible:ring-2 focus-visible:ring-accent-300 motion-reduce:transition-none',
		checked ?
			'bg-accent shadow-[inset_0_0_4px_rgb(0_0_0/0.25),0_0_12px_color-mix(in_srgb,var(--color-accent)_50%,transparent)]'
		:	'bg-white/15 shadow-[inset_0_0_4px_rgb(0_0_0/0.35)] hover:bg-white/20',
	]}
	onclick={() => {
		checked = !checked;
		onchange?.(checked);
	}}
	role="switch"
	type="button"
>
	<!-- Placed from inside the button's 1px border: `my-auto` centers it, and 3px on the side leaves the same 4px as above and below. -->
	<span
		class={[
			'absolute inset-y-0 left-0.75 my-auto grid size-5 place-items-center rounded-full shadow-[0_0_4px_rgb(0_0_0/0.35)] transition-[background-color,scale,translate] duration-350 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-active:scale-x-120 motion-reduce:transition-none',
			checked ? 'origin-right translate-x-5 bg-white' : 'origin-left bg-white/75',
		]}
	>
		<svg
			class={[
				'size-4 overflow-visible text-accent transition-[opacity,rotate,scale] duration-700 ease-out motion-reduce:transition-none',
				checked ? 'rotate-330' : '-rotate-30 scale-50 opacity-0',
			]}
			aria-hidden="true"
			viewBox="0 0 16 16"
		>
			{#each [0, 60, 120] as angle (angle)}
				<ellipse
					cx="8"
					cy="8"
					fill="none"
					rx="7"
					ry="2.6"
					stroke="currentColor"
					stroke-width="0.9"
					transform="rotate({angle} 8 8)"
				/>
			{/each}
			<circle
				cx="8"
				cy="8"
				fill="currentColor"
				r="1.5"
			/>
			<circle
				cx="15"
				cy="8"
				fill="currentColor"
				r="1.3"
			/>
		</svg>
	</span>
</button>
