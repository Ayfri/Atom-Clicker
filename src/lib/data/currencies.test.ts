import { expect, test } from 'bun:test';
import { CURRENCIES } from '#data/currencies.js';

test('every currency has the SVG the click particles load', async () => {
	for (const { id } of Object.values(CURRENCIES)) expect(await Bun.file(new URL(`../../../static/currencies/${id}.svg`, import.meta.url)).exists()).toBe(true);
});
