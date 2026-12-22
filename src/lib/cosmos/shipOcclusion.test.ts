import { expect, test } from 'bun:test';
import { gunzipSync } from 'bun';
import { readFileSync } from 'node:fs';
import { Matrix4 } from 'three/webgpu';
import { PART_IDS } from '#data/starship.js';
import { Starship } from './starship.js';
import { geometryHash, readVolume } from './volumeFormat.js';

const file = readFileSync(new URL('../../../static/cosmos/ship_occlusion.bin', import.meta.url));
const volume = readVolume(new Uint8Array(gunzipSync(file)));
const ship = new Starship();

test('the baked volume is of this model, run `bun bake:ship` when this fails after a change to the ship', () => {
	expect(volume).not.toBeNull();
	expect(volume!.hash).toBe(geometryHash(PART_IDS.map(id => ship.parts[id].mesh.geometry)));
});

test('every part stays in ship space: the shader reads the volume at the positions of the geometries themselves', () => {
	for (const id of PART_IDS) {
		for (const object of [ship.parts[id].group, ship.parts[id].mesh]) {
			object.updateMatrix();
			expect(object.matrix.equals(new Matrix4())).toBe(true);
		}
	}
});

test('the volume stays small enough to ship and to hold in memory on a phone', () => {
	expect(volume!.voxels.length).toBeLessThan(2_000_000);
	expect(file.length).toBeLessThan(250_000);
});
