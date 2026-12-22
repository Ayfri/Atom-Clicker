<script lang="ts">
	/**
	 * Keyboard of the Cosmos on desktop. Every key presses the button on screen that declares it in `aria-keyshortcuts`,
	 * and the arrows walk along the orbit rail.
	 */
	interface Props {
		enabled: boolean;
		onEscape: () => void;
	}

	let { enabled, onEscape }: Props = $props();

	const EDITABLE = 'input, select, textarea, [contenteditable]';

	let held: HTMLElement | null = null;

	function step(by: 1 | -1) {
		/** The deep sky's group is a stop only while closed: a step onto it opens it, the next one walks in. */
		const stops = [...document.querySelectorAll<HTMLButtonElement>('[data-rail] button:not(:disabled, [aria-expanded="true"])')];
		if (!stops.length) return;
		const current = stops.findIndex(stop => stop.getAttribute('aria-pressed') === 'true');
		const next = current < 0 && by < 0 ? stops.length - 1 : (current + by + stops.length) % stops.length;
		stops[next].click();
	}

	function onkeydown(event: KeyboardEvent) {
		if (!enabled || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
		const target = event.target instanceof Element ? event.target : null;
		if (target?.closest(EDITABLE)) return;
		if (event.key === 'Escape') return onEscape();
		if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
			event.preventDefault();
			return step(event.key === 'ArrowRight' ? 1 : -1);
		}
		const space = event.key === ' ';
		/** A focused button keeps its own Space, except a rail stop: a click left the focus there, and picking it again does nothing. */
		if (space && target?.closest('a, button') && !target.closest('[data-rail]')) return;
		const key = space ? 'Space' : event.key.toUpperCase();
		if (!/^([A-Z]|Space)$/.test(key)) return;
		if (space) event.preventDefault();
		if (event.repeat) return;
		const button = document.querySelector<HTMLButtonElement>(`button[aria-keyshortcuts="${key}"]:not(:disabled)`);
		if (!button) return;
		if (space) held = button;
		button.click();
	}

	/** A scripted click starts the whole wait of a button to hold, which the released key has to cancel. */
	function release() {
		held?.dispatchEvent(new PointerEvent('pointercancel'));
		held = null;
	}
</script>

<svelte:window
	onblur={release}
	{onkeydown}
	onkeyup={event => {
		if (event.key !== ' ' || !held) return;
		event.preventDefault();
		release();
	}}
/>
