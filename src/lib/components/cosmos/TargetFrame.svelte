<script lang="ts">
	import type { ScreenTrack } from '#lib/cosmos/screenTrack.js';
	import { X } from '@lucide/svelte';
	import type { Snippet } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { fade } from 'svelte/transition';

	/** What the player looks at on desktop: brackets around the world in the scene, tied by a line to its facts. */
	interface Props {
		children: Snippet;
		color: string;
		id: number | string;
		kicker: string;
		name: string;
		onClose: () => void;
		track: ScreenTrack<number | string>;
	}

	let { children, color, id, kicker, name, onClose, track }: Props = $props();

	const PANEL_WIDTH = 320;
	/** From the panel's top to the rule under its title, fixed so the line to the world carries it on without reading the layout. */
	const TITLE_HEIGHT = 76;
	const MARGIN = 24;
	/** Room the brackets keep around the world, and the smallest box they draw. */
	const AIR = 1.14;
	const MIN_HALF = 24;
	/** Past this share of the view's height the world fills the screen and the brackets would sit under the HUD. */
	const MAX_HALF = 0.36;

	let height = $state(0);
	let width = $state(0);

	/** Beside a world seen from the distance the camera flies to, which draws it at a sixth of the view's height. */
	const left = $derived(Math.max(MARGIN, width / 2 - 0.2 * height - PANEL_WIDTH - 56));
	const top = $derived(Math.max(112, height * 0.21));

	let frame = $state<HTMLElement>();
	let line = $state<SVGPolylineElement>();

	const follow: Attachment = () => {
		const [box, leader] = [frame!, line!];
		const [viewHeight, x0, y0] = [height, left, top + TITLE_HEIGHT];
		return track.follow(id, (x, y, radius) => {
			const half = Math.max(MIN_HALF, radius * AIR);
			const shown = radius > 0 && half < viewHeight * MAX_HALF;
			box.style.visibility = shown ? 'visible' : 'hidden';
			const reached = shown && x - half > x0 + PANEL_WIDTH + 12;
			leader.style.visibility = reached ? 'visible' : 'hidden';
			if (!shown) return;
			box.style.width = box.style.height = `${2 * half}px`;
			box.style.transform = `translate(${x - half}px, ${y - half}px)`;
			if (reached) leader.setAttribute('points', `${x0 + PANEL_WIDTH},${y0} ${x - half},${y - half * 0.6}`);
		});
	};
</script>

<div
	bind:clientHeight={height}
	bind:clientWidth={width}
	class="pointer-events-none absolute inset-0 overflow-hidden"
	{@attach follow}
	in:fade|global={{ duration: 200 }}
>
	<svg
		class="absolute inset-0 size-full"
		aria-hidden="true"
		fill="none"
	>
		<polyline
			bind:this={line}
			class="invisible stroke-cosmos-reticle/50"
		/>
	</svg>
	<div
		bind:this={frame}
		class="invisible absolute top-0 left-0 *:absolute *:size-5 *:border-cosmos-reticle/75"
		aria-hidden="true"
	>
		<span class="top-0 left-0 border-t-2 border-l-2"></span>
		<span class="top-0 right-0 border-t-2 border-r-2"></span>
		<span class="bottom-0 left-0 border-b-2 border-l-2"></span>
		<span class="right-0 bottom-0 border-r-2 border-b-2"></span>
	</div>
	{#if width > 0}
		<article
			style:left="{left}px"
			style:max-height="calc(100% - {top}px - 14rem)"
			style:top="{top}px"
			style:width="{PANEL_WIDTH}px"
			class="custom-scrollbar pointer-events-auto absolute overflow-y-auto overscroll-contain rounded-xl bg-cosmos-hud/80 ring-1 ring-white/10"
		>
			<header
				style:height="{TITLE_HEIGHT}px"
				class="flex items-start border-b border-cosmos-reticle/30 pt-3 pr-2 pl-4"
			>
				<div class="min-w-0 flex-1">
					<p class="truncate text-[10px] font-semibold tracking-[0.18em] text-white/50 uppercase">{kicker}</p>
					<h2
						class="truncate text-[1.75rem] leading-10 font-semibold"
						style:color
						title={name}
					>
						{name}
					</h2>
				</div>
				<button
					class="grid size-9 shrink-0 place-items-center rounded-lg text-white/45 transition-colors hover:bg-white/10 hover:text-white"
					aria-label="Close"
					onclick={onClose}
					title="Close (Escape)"
					type="button"
				>
					<X size={16} />
				</button>
			</header>
			<div class="flex flex-col gap-3 px-4 pt-3 pb-4 [&_button[aria-keyshortcuts]]:-ml-2.5">
				{@render children()}
			</div>
		</article>
	{/if}
</div>
