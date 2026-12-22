import { texture } from 'three/tsl';
import { DataTexture, type RenderTarget, SRGBColorSpace, type TextureNode, type WebGPURenderer } from 'three/webgpu';
import type { GeneratedBody } from '#data/systems.js';
import type { CosmosQuality } from '../sceneStage.svelte.js';
import { worldParams } from './palettes.js';
import { SHARP_WIDTH, WORLD_WIDTH, WorldBaker, type WorldMap } from './worlds.js';

/** The textures of a system's bodies, baked on the GPU one per frame in the order they were asked for. */
export class BakeQueue {
	readonly #albedo = new Map<number, TextureNode>();
	readonly #baked = new Set<number>();
	readonly #baker: WorldBaker;
	readonly #blank = new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
	readonly #generated: readonly GeneratedBody[];
	readonly #onMap: ((index: number, map: WorldMap) => void) | undefined;
	readonly #targets = new Map<number, RenderTarget>();
	/** The body the camera orbits, baked at `SHARP_WIDTH`, and during a flight also the one it leaves. */
	readonly #sharp = new Set<number>();
	readonly #wanted = new Map<number, boolean>();
	#compiled = false;
	#queue: number[] = [];

	constructor(renderer: WebGPURenderer, generated: readonly GeneratedBody[], onMap?: (index: number, map: WorldMap) => void) {
		this.#baker = new WorldBaker(renderer);
		this.#generated = generated;
		this.#onMap = onMap;
		this.#blank.colorSpace = SRGBColorSpace;
		this.#blank.needsUpdate = true;
		for (const { index } of generated) this.#albedo.set(index, texture(this.#blank));
	}

	albedoNode(index: number) {
		return this.#albedo.get(index)!;
	}

	isBaked(index: number) {
		return this.#baked.has(index);
	}

	compile() {
		const archetypes = new Set(this.#generated.map(body => body.archetype));
		/** Disposing mid-bake leaves the GPU call without its target, which is no error to report. */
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

	forget(index: number) {
		this.#wanted.delete(index);
	}

	/** Bakes the next body once the shaders are compiled. Returns it when it was wanted, with whether it grows in. */
	next(quality: CosmosQuality): { index: number; reveal: boolean } | null {
		if (!this.#compiled || this.#queue.length === 0) return null;
		const index = this.#queue.shift()!;
		const { archetype, seed } = this.#generated[index];
		const widths = this.#sharp.has(index) ? SHARP_WIDTH : WORLD_WIDTH;
		const target = this.#baker.bake(archetype, worldParams(archetype, seed), widths[quality]);
		this.#albedo.get(index)!.value = target.texture;
		this.#targets.get(index)?.dispose();
		this.#targets.set(index, target);
		/** A rebake only changes the width, one copy per body is enough. Disposing mid-read leaves nothing to report. */
		if (this.#onMap && !this.#baked.has(index)) this.#baker.read(archetype, worldParams(archetype, seed)).then(map => this.#onMap?.(index, map), () => {});
		this.#baked.add(index);
		const reveal = this.#wanted.get(index);
		if (reveal === undefined) return null;
		this.#wanted.delete(index);
		return { index, reveal };
	}

	queue(index: number) {
		if (!this.#baked.has(index) && !this.#queue.includes(index)) this.#queue.push(index);
	}

	requeueAll() {
		for (const index of this.#baked) if (!this.#queue.includes(index)) this.#queue.push(index);
	}

	rush(index: number) {
		this.#queue = [index, ...this.#queue.filter(other => other !== index)];
	}

	/**
	 * Gives the sharp width to a body, rebaked first. A flight sharpens its target at the start and `settle`s at the end:
	 * both stay sharp, ~90 MB at high quality.
	 */
	sharpen(index: number | null) {
		if (index === null || this.#sharp.has(index)) return;
		this.#sharp.add(index);
		this.#rebake(index);
	}

	/** Keeps only `index` sharp (null for none). The others rebake ahead of it so the big target is freed first. */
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
