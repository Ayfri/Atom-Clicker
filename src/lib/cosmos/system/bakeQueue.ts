import { texture } from 'three/tsl';
import { DataTexture, type RenderTarget, SRGBColorSpace, type TextureNode, type WebGPURenderer } from 'three/webgpu';
import type { GeneratedBody } from '#data/systems.js';
import type { CosmosQuality } from '../sceneStage.svelte.js';
import { worldParams } from './palettes.js';
import { SHARP_WIDTH, WORLD_WIDTH, WorldBaker } from './worlds.js';

/** The textures of a system's bodies, baked on the GPU one per frame in the order they were asked for. */
export class BakeQueue {
	/** The albedo reads of every body, a bake swaps their texture. */
	readonly #albedo = new Map<number, TextureNode>();
	/** Bodies whose texture is baked. */
	readonly #baked = new Set<number>();
	readonly #baker: WorldBaker;
	readonly #blank = new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
	readonly #generated: readonly GeneratedBody[];
	readonly #targets = new Map<number, RenderTarget>();
	/** Surveyed bodies waiting for their bake, and whether they grow in once it lands. */
	readonly #wanted = new Map<number, boolean>();
	/** Whether the first bake of every archetype has compiled its shader, the queue waits for it. */
	#compiled = false;
	/** Bodies to bake, the next one first. */
	#queue: number[] = [];
	/** The body the camera orbits, baked at `SHARP_WIDTH`, and during a flight also the one it leaves. */
	readonly #sharp = new Set<number>();

	constructor(renderer: WebGPURenderer, generated: readonly GeneratedBody[]) {
		this.#baker = new WorldBaker(renderer);
		this.#generated = generated;
		this.#blank.colorSpace = SRGBColorSpace;
		this.#blank.needsUpdate = true;
		for (const { index } of generated) this.#albedo.set(index, texture(this.#blank));
	}

	/** Read of a body's texture, blank until its bake. */
	albedoNode(index: number) {
		return this.#albedo.get(index)!;
	}

	isBaked(index: number) {
		return this.#baked.has(index);
	}

	/** Compiles the shader of every archetype with a first bake, `next` waits for it. */
	compile() {
		const archetypes = new Set(this.#generated.map(body => body.archetype));
		/** A bake closed mid-way leaves the GPU call without its target, which is no error to report. */
		this.#baker.compile(archetypes).then(
			() => (this.#compiled = true),
			() => {},
		);
	}

	dispose() {
		for (const target of this.#targets.values()) target.dispose();
		this.#baker.dispose();
		this.#blank.dispose();
	}

	/** Drops what a body was waiting for, its baked texture stays. */
	forget(index: number) {
		this.#wanted.delete(index);
	}

	/** Bakes the next body of the queue, once the shaders are compiled. Returns it when it was wanted, with whether it grows in. */
	next(quality: CosmosQuality): { index: number; reveal: boolean } | null {
		if (!this.#compiled || this.#queue.length === 0) return null;
		const index = this.#queue.shift()!;
		const { archetype, seed } = this.#generated[index];
		const widths = this.#sharp.has(index) ? SHARP_WIDTH : WORLD_WIDTH;
		const target = this.#baker.bake(archetype, worldParams(archetype, seed), widths[quality]);
		this.#albedo.get(index)!.value = target.texture;
		this.#targets.get(index)?.dispose();
		this.#targets.set(index, target);
		this.#baked.add(index);
		const reveal = this.#wanted.get(index);
		if (reveal === undefined) return null;
		this.#wanted.delete(index);
		return { index, reveal };
	}

	/** Adds a body to the end of the queue, unless it is baked or already in it. */
	queue(index: number) {
		if (!this.#baked.has(index) && !this.#queue.includes(index)) this.#queue.push(index);
	}

	/** Bakes every baked body again, a change of quality changes their width. */
	requeueAll() {
		for (const index of this.#baked) if (!this.#queue.includes(index)) this.#queue.push(index);
	}

	/** Moves a body to the front of the queue. */
	rush(index: number) {
		this.#queue = [index, ...this.#queue.filter(other => other !== index)];
	}

	/**
	 * Gives the sharp width to a body, rebaked first in the queue, and keeps it on the ones that have it. A camera flight sharpens its target
	 * when it starts and `settle`s when it ends, so the world it leaves keeps its detail while it still fills the screen: the two are sharp
	 * together for the flight's 2.2 s, about 90 MB of GPU memory at high quality (45 MB each). Null does nothing. A body that is neither baked
	 * nor queued bakes sharp whenever it gets its turn.
	 */
	sharpen(index: number | null) {
		if (index === null || this.#sharp.has(index)) return;
		this.#sharp.add(index);
		this.#rebake(index);
	}

	/** Keeps only `index` sharp (null for none), the others go back to the normal width. Their rebake goes ahead of the new one's so the big target is freed first. */
	settle(index: number | null) {
		this.sharpen(index);
		for (const other of this.#sharp) {
			if (other === index) continue;
			this.#sharp.delete(other);
			this.#rebake(other);
		}
	}

	want(index: number, reveal: boolean) {
		this.#wanted.set(index, reveal);
	}

	#rebake(index: number) {
		if (this.#baked.has(index) || this.#queue.includes(index)) this.rush(index);
	}
}
