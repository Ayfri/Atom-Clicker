/** A star as the Cosmos draws the chart stars: a white core in a halo of the star's color, crossed by four thin rays. For `CanvasLoop.sprite`. */
export const paintStar = (color: string) => (ctx: CanvasRenderingContext2D, half: number) => {
	const size = half * 2;
	const halo = ctx.createRadialGradient(half, half, 0, half, half, half * 0.6);
	halo.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
	halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
	ctx.fillStyle = halo;
	ctx.fillRect(0, 0, size, size);
	const across = ctx.createLinearGradient(0, 0, size, 0);
	const down = ctx.createLinearGradient(0, 0, 0, size);
	for (const ray of [across, down]) {
		ray.addColorStop(0, 'rgba(255, 255, 255, 0)');
		ray.addColorStop(0.5, 'rgba(255, 255, 255, 0.85)');
		ray.addColorStop(1, 'rgba(255, 255, 255, 0)');
	}
	ctx.fillStyle = across;
	ctx.fillRect(0, half - 1, size, 2);
	ctx.fillStyle = down;
	ctx.fillRect(half - 1, 0, 2, size);
	ctx.globalCompositeOperation = 'source-in';
	ctx.fillStyle = color;
	ctx.fillRect(0, 0, size, size);
	ctx.globalCompositeOperation = 'source-over';
	const core = ctx.createRadialGradient(half, half, 0, half, half, half * 0.14);
	core.addColorStop(0, 'rgba(255, 255, 255, 1)');
	core.addColorStop(1, 'rgba(255, 255, 255, 0)');
	ctx.fillStyle = core;
	ctx.fillRect(0, 0, size, size);
};
