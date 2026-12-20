import type { Snippet } from 'svelte';

export type TooltipPosition = 'bottom' | 'left' | 'right' | 'top';
export type TooltipSize = 'lg' | 'md' | 'sm';

class TooltipStore {
	content = $state.raw<Snippet | null>(null);
	position = $state<TooltipPosition>('top');
	size = $state<TooltipSize>('md');
	triggerRect = $state.raw<DOMRect | null>(null);
	visible = $state(false);

	hide() {
		this.visible = false;
	}

	show(options: { content: Snippet; position?: TooltipPosition; size?: TooltipSize; triggerRect: DOMRect }) {
		this.content = options.content;
		this.position = options.position ?? 'top';
		this.size = options.size ?? 'md';
		this.triggerRect = options.triggerRect;
		this.visible = true;
	}
}

export const tooltip = new TooltipStore();
