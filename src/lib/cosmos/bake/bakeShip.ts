import { gzipSync } from 'bun';
import { PART_IDS } from '#data/starship.js';
import { Starship } from '../starship.js';
import { geometryHash } from '../volumeFormat.js';
import { bakeVolume, trianglesOf, writeVolume } from './volumeBaker.js';

/**
 * Bakes the starship's occlusion volume into `static/cosmos/ship_occlusion.bin`: `bun bake:ship`, to run whenever the model changes (the
 * development build warns, and a test fails, while the file is stale). Development only, nothing in the game imports this file.
 */
const OUTPUT = new URL('../../../../static/cosmos/ship_occlusion.bin', import.meta.url);

const ship = new Starship();
const geometries = PART_IDS.map(id => ship.parts[id].mesh.geometry);

const started = performance.now();
const volume = bakeVolume(trianglesOf(geometries), undefined, message => console.log(message));
const bytes = writeVolume({ ...volume, hash: geometryHash(geometries) });
const file = gzipSync(bytes, { level: 9 });
await Bun.write(OUTPUT, file);
console.log(`${volume.dims.join(' x ')} voxels of ${volume.voxel}, ${bytes.length} bytes raw, ${file.length} gzip, ${((performance.now() - started) / 1000).toFixed(1)} s`);
