/** `value` held between `min` and `max` (`max` wins when they are inverted). */
export const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** The 3t^2 - 2t^3 ease, `t` held to [0, 1]. */
export const smoothstep = (t: number) => {
	const x = clamp(t, 0, 1);
	return x * x * (3 - 2 * x);
};
