import { wavelengthColor } from '#data/elements.js';

/** The reveal draws its spectral lines one after the other from this delay on, a step apart. */
export const REVEAL_LINES_AT = 700;
export const REVEAL_LINE_STEP = 140;

/** The visible spectrum from violet to red. */
export const SPECTRUM = `linear-gradient(90deg, ${[380, 420, 450, 480, 510, 550, 580, 610, 650, 700, 780].map(wavelengthColor).join(', ')})`;
