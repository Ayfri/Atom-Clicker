<script lang="ts" module>
	/** Line drawings on Lucide's 24 grid (2 px margin, round joins, at least 2 px between strokes), inked in order while the instrument is built. */
	const BLUEPRINTS: Readonly<Record<string, readonly string[]>> = {
		airborne_observatory: [
			'M3 14C3 11.5 6 10.5 9 10.5H18C20.5 10.5 22 12 22 13.5C22 15 20.5 16.5 18 16.5H6C4 16.5 3 15.5 3 14Z',
			'M10 16.5L7 21H10L16 16.5',
			'M4 11.5L2.5 5H5.5L9 10.5',
			'M7.5 12.5H10.5V14.5H7.5Z',
		],
		balloon: [
			'M12 2C7 2 4 5.5 4 9.5C4 13 7.5 15 10 16.5H14C16.5 15 20 13 20 9.5C20 5.5 17 2 12 2Z',
			'M12 2C9 6 9 12 10 16.5',
			'M12 2C15 6 15 12 14 16.5',
			'M10 16.5L9.5 19',
			'M14 16.5L14.5 19',
			'M9.5 19H14.5V22H9.5Z',
		],
		blink_comparator: [
			'M3 4H10V11H3Z',
			'M14 4H21V11H14Z',
			'M6.5 7.5h.01',
			'M17.5 6.5h.01',
			'M6.5 11L10 15',
			'M17.5 11L14 15',
			'M9 15H15L14 21H10Z',
		],
		great_refractor: ['M3 14L16 4L19.5 8.5L6.5 18.5Z', 'M11 16V22', 'M7 22H15'],
		horn_antenna: [
			'M4 9L16 4V19L4 15Z',
			'M16 4L20 6V17L16 19',
			'M4 9.5H2.5V14.5H4',
			'M10 17.5V21',
			'M6 21H14',
		],
		ligo: [
			'M3 15H9V21H3Z',
			'M6 15V6.5',
			'M9 18H19',
			'M4 2.5H8V6.5H4Z',
			'M19 16H22V20H19Z',
			'M13 6Q15 3 17 6T21 6',
		],
		prediction: [
			'M6 3H15L19 7V21H6Z',
			'M15 3V7H19',
			'M8 16A4.5 2.5 0 1 0 17 16A4.5 2.5 0 1 0 8 16',
			'M12.5 16h.01',
			'M10 8.3V10.7M8.8 9.5H11.2',
		],
		reflector: [
			'M8 19L15 5L19 7L12 21Z',
			'M3 21H21',
			'M3 6V21M3 10H6M3 15H6',
			'M21 13V21',
		],
		refractor: [
			'M3 13L17 6L19 10L5 17Z',
			'M17 6L19.5 4.5L21 8L19 10',
			'M12 14L8 21',
			'M12 14L16 21',
			'M12 14V21',
		],
		sky_survey: [
			'M4 14H20V22H4Z',
			'M5 14A7 7 0 0 1 19 14',
			'M10.5 7.2V14H13.5V7.2',
			'M10 22V18H14V22',
			'M20 2.5V5.5M18.5 4H21.5',
		],
		spectroscope: [
			'M12 5L19 17H5Z',
			'M2 9L8.5 11H15.5',
			'M15.5 11L22 7',
			'M15.5 11L22 11',
			'M15.5 11L22 15',
		],
	};
</script>

<script lang="ts">
	import { clamp } from '#helpers/math.js';
	import type { ClassValue } from 'svelte/elements';

	interface Props {
		class?: ClassValue;
		id: string;
		progress: number;
	}

	let { class: className, id, progress }: Props = $props();

	const paths = $derived(BLUEPRINTS[id] ?? []);
</script>

<!-- The 1 s transition matches the tick that moves `progress`. -->
<span
	class={[
		'grid shrink-0 place-items-center overflow-hidden rounded-lg bg-cosmos-sky/80 ring-1 ring-cosmos-workshop/30 [background-image:linear-gradient(rgb(255_255_255/0.05)_1px,transparent_1px),linear-gradient(90deg,rgb(255_255_255/0.05)_1px,transparent_1px)] [background-size:6px_6px]',
		className,
	]}
	aria-hidden="true"
>
	<svg
		class="size-full p-[8%]"
		fill="none"
		stroke-linecap="round"
		stroke-linejoin="round"
		stroke-width="1.5"
		viewBox="0 0 24 24"
	>
		<g class="stroke-white/10">
			{#each paths as d, i (i)}
				<path {d} />
			{/each}
		</g>
		<g class="stroke-cosmos-workshop">
			{#each paths as d, i (i)}
				<path
					class="transition-[stroke-dashoffset] duration-1000 ease-linear motion-reduce:transition-none"
					{d}
					pathLength="1"
					stroke-dasharray="1"
					stroke-dashoffset={1.01 * (1 - clamp(progress * paths.length - i, 0, 1))}
				/>
			{/each}
		</g>
	</svg>
</span>
