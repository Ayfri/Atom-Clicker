<script lang="ts">
	import { particlesEnabled } from '#helpers/canvas/CanvasLoop.js';
	import { ClickParticles } from '#helpers/canvas/ClickParticles.js';
	import { ui } from '#stores/ui.svelte.js';

	$effect(() => {
		if (!particlesEnabled) return;
		const canvas = document.createElement('canvas');
		/** On the body, outside the transformed realms, sized by CSS: a pixel width from innerWidth kept the page wide after rotating back. */
		canvas.style.cssText = 'height: 100%; inset: 0; position: fixed; width: 100%;';
		document.body.appendChild(canvas);
		const field = new ClickParticles(canvas);
		$effect(() => field.setActive(!ui.covered));
		return () => {
			field.destroy();
			canvas.remove();
		};
	});
</script>
