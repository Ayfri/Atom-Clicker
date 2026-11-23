import { abs, color, max, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float, oneMinus, pow, sin, smoothstep, uniform, uv, vec3, vec4 } from 'three/tsl';
import {
	Color,
	DoubleSide,
	LinearMipmapLinearFilter,
	Mesh,
	MeshBasicNodeMaterial,
	type Node,
	PerspectiveCamera,
	RenderTarget,
	RepeatWrapping,
	Scene,
	SphereGeometry,
	SRGBColorSpace,
	Vector3,
	type WebGPURenderer,
} from 'three/webgpu';
import type { WorldArchetype } from '#data/systems.js';
import { perfTracker } from '#helpers/perf/perfTracker.js';
import { createRandom } from '#helpers/random.js';
import { edge, surfacePoint } from '../shading.js';
import { bandedSurface, rockySurface } from '../surfaces.js';

/** Light, dark and a third color whose role depends on the archetype, see `PALETTES`. */
export type Palette = readonly [string, string, string];

export interface WorldParams {
	colors: Palette;
	/** The two numbers each archetype reads, ranges in `KNOBS`. */
	knobs: readonly [number, number];
	/** Moves every noise, so two worlds of a palette differ. */
	offset: readonly [number, number, number];
}

/** Five palettes per archetype, picked by the seed. The third color is the province, pale bands, highland, cracks, high ground or lava. */
export const PALETTES: Record<WorldArchetype, readonly Palette[]> = {
	desert: [
		['#8a5a32', '#c98f55', '#efd2a2'],
		['#7a3a22', '#b8613f', '#e0a27a'],
		['#9c8d78', '#cdbf9f', '#f1ead6'],
		['#5d5750', '#8f877b', '#c9c1b2'],
		['#8c6a2a', '#c9a24a', '#ecd98f'],
	],
	gas: [
		['#d9b27c', '#a8693c', '#f4e6c8'],
		['#8fc3ea', '#3f7fc4', '#d7eefc'],
		['#e3a9b6', '#a65a78', '#f7dcd9'],
		['#9fe0cf', '#2f8f86', '#e2fbf2'],
		['#e0c48e', '#b58a4e', '#f2e3c0'],
	],
	ice: [
		['#c8dcee', '#eef5fb', '#7f9fbf'],
		['#d3d6dc', '#bfc4cc', '#b48e7b'],
		['#b9bec6', '#e1e4e8', '#6f7681'],
		['#a9d6e0', '#e4f6f8', '#4f8796'],
		['#d9c2bd', '#f2e6e2', '#9a6f6a'],
	],
	lava: [
		['#120b0a', '#3a2420', '#ff8a2a'],
		['#1a1212', '#4a2a22', '#ff5a1f'],
		['#1c1a10', '#3d3a22', '#ffd04a'],
		['#202024', '#4a4a50', '#ff7a3a'],
		['#0f1220', '#2a3048', '#7ad0ff'],
	],
	ocean: [
		['#17427f', '#4d9a45', '#c9a86a'],
		['#0f4a5c', '#5c8f4a', '#a89870'],
		['#1d2f6b', '#6a4f8f', '#b9a6c9'],
		['#1b3f73', '#9a7a3e', '#d8c49a'],
		['#123a66', '#8a3f36', '#c79a74'],
	],
	rocky: [
		['#a39a90', '#7b736b', '#c2b8a8'],
		['#b07a5a', '#7d4f38', '#d1a27c'],
		['#b59a76', '#8a7458', '#cbb48c'],
		['#8e949c', '#5f646b', '#b4b9bf'],
		['#6f675e', '#4a443e', '#9a8f80'],
	],
};

/** Texture width by quality, the height is half. */
export const WORLD_WIDTH = { high: 1024, low: 512 } as const;

/** Range of knob A then knob B per archetype: craters and highlands, bands and turbulence, sea level and clouds, cracks and their strength, dunes and bleached poles, lava cracks and lakes. */
const KNOBS: Record<WorldArchetype, readonly [readonly [number, number], readonly [number, number]]> = {
	desert: [
		[18, 40],
		[0, 0.6],
	],
	gas: [
		[6, 14],
		[0.1, 0.35],
	],
	ice: [
		[3, 7],
		[0.35, 0.8],
	],
	lava: [
		[0.04, 0.1],
		[0, 1],
	],
	ocean: [
		[-0.05, 0.2],
		[0.05, 0.35],
	],
	rocky: [
		[4, 9],
		[0.15, 0.5],
	],
};

/** Palette `seed % palettes.length`, then the offset and the knobs from the seed's own stream. */
export function worldParams(archetype: WorldArchetype, seed: number): WorldParams {
	const palettes = PALETTES[archetype];
	const random = createRandom(seed);
	const offset = [random() * 64, random() * 64, random() * 64] as const;
	const [[lowA, highA], [lowB, highB]] = KNOBS[archetype];
	return { colors: palettes[seed % palettes.length], knobs: [lowA + random() * (highA - lowA), lowB + random() * (highB - lowB)], offset };
}

/** `edge()` around a node instead of a number, the sea level and the lava share read from a uniform. */
const edgeAt = (at: Node<'float'>, value: Node<'float'>, width: number) => smoothstep(at.sub(width), at.add(width), value);

const fbm = (point: Node<'vec3'>, octaves: number) => mx_fractal_noise_float(point, octaves, 2, 0.5);

/** The numbers every archetype reads, one set shared by the six shaders so each compiles once and a bake only writes values. */
interface Uniforms {
	a: Node<'float'>;
	b: Node<'float'>;
	c0: Node<'color'>;
	c1: Node<'color'>;
	c2: Node<'color'>;
	offset: Node<'vec3'>;
}

/** Albedo of each archetype from `surfacePoint`, in linear color. `o` is the offset, `a` and `b` the knobs, see `KNOBS`. */
const RECIPES: Record<WorldArchetype, (uniforms: Uniforms) => Node<'vec3'>> = {
	desert: ({ a: dunesFrequency, b: bleach, c0, c1, c2, offset: o }) => {
		const p = surfacePoint;
		const height = fbm(p.mul(2.4).add(o), 4).add(fbm(p.mul(9).add(o.zxy), 2).mul(0.12));
		const high = edge(0.22, height, 0.1);
		const ground = mix(mix(c0, c1, edge(-0.12, height, 0.15)), c2, high);
		const dunes = sin(p.y.mul(dunesFrequency).add(fbm(p.mul(3).add(o.yzx), 2).mul(4)))
			.mul(0.5)
			.add(0.5);
		const dunedGround = mix(ground, ground.mul(dunes.mul(0.08).add(0.92)), oneMinus(high));
		return mix(dunedGround, c2, smoothstep(0.55, 0.95, abs(p.y)).mul(bleach));
	},
	gas: ({ a: bands, b: turbulence, c0, c1, c2, offset }) => bandedSurface([c0, c1, c2], bands, turbulence, offset),
	ice: ({ a: crackScale, b: crackStrength, c0, c1, c2, offset: o }) => {
		const p = surfacePoint;
		const base = mix(c0, c1, edge(0, fbm(p.mul(2).add(o), 4), 0.25));
		const frosted = mix(base, c1, smoothstep(0.6, 0.95, abs(p.y)).mul(0.5));
		const crack = oneMinus(smoothstep(0.015, 0.045, abs(fbm(p.mul(crackScale).add(o.zxy), 3))));
		const fine = oneMinus(smoothstep(0.01, 0.03, abs(mx_noise_float(p.mul(crackScale.mul(2.3)).add(o.yzx)))));
		return mix(frosted, c2, max(crack, fine.mul(0.6)).mul(crackStrength)).mul(0.88);
	},
	lava: ({ a: crackWidth, b: lakeShare, c0, c1, c2, offset: o }) => {
		const p = surfacePoint;
		const crack = abs(fbm(p.mul(3.2).add(o), 4));
		const glow = pow(oneMinus(smoothstep(0, crackWidth, crack)), 2);
		const crust = mix(c0, c1, edge(0, fbm(p.mul(7).add(o.zxy), 2), 0.3));
		const vent = mx_worley_noise_float(p.mul(5).add(o.yzx));
		const active = edgeAt(lakeShare.mul(-0.6).add(0.3), mx_noise_float(p.mul(3).add(o.yzx)), 0.1);
		const lakes = oneMinus(edge(0.07, vent, 0.02)).mul(active);
		return mix(crust, c2, max(glow, lakes));
	},
	ocean: ({ a: seaLevel, b: cloudThreshold, c0, c1, c2, offset: o }) => {
		const p = surfacePoint;
		const height = fbm(p.mul(1.9).add(o), 5);
		const water = mix(c0, c0.mul(1.7), edgeAt(seaLevel.sub(0.08), height, 0.06));
		const land = mix(c1, c2, edgeAt(seaLevel.add(0.22), height, 0.08));
		const surface = mix(water, land, edgeAt(seaLevel, height, 0.015));
		const caps = edge(0.84, abs(p.y).add(fbm(p.mul(4).add(o.yzx), 2).mul(0.1)), 0.03);
		const warp = fbm(p.mul(1.2).add(o), 2).mul(0.8);
		const cover = smoothstep(cloudThreshold, cloudThreshold.add(0.25), fbm(p.mul(vec3(3, 7, 3)).add(o.zxy).add(warp), 4));
		return mix(mix(surface, color('#eef3f8'), caps), color('#f4f7fb'), cover.mul(0.75));
	},
	rocky: ({ a: craters, b: provinces, c0, c1, c2, offset: o }) => {
		const province = edge(0.15, fbm(surfacePoint.mul(0.9).add(o.zxy), 2), 0.12);
		return mix(rockySurface(c0, c1, craters, o), c2, province.mul(provinces));
	},
};

/**
 * Bakes the generated worlds into equirectangular textures on the GPU, the way `bakeSurfaces` does for the Solar System: each sphere
 * vertex moves to where its UV points in the map, so fragments evaluate the surface at that spot. The texture stays in video memory, no
 * readback and no file.
 */
export class WorldBaker {
	readonly #camera = new PerspectiveCamera();
	readonly #geometry = new SphereGeometry(1, 512, 256);
	readonly #materials = new Map<WorldArchetype, MeshBasicNodeMaterial>();
	readonly #mesh: Mesh;
	readonly #renderer: WebGPURenderer;
	readonly #scene = new Scene();
	readonly #uniforms = {
		a: uniform(0),
		b: uniform(0),
		c0: uniform(new Color()),
		c1: uniform(new Color()),
		c2: uniform(new Color()),
		offset: uniform(new Vector3()),
	};

	constructor(renderer: WebGPURenderer) {
		this.#renderer = renderer;
		this.#mesh = new Mesh(this.#geometry);
		this.#mesh.frustumCulled = false;
		this.#scene.add(this.#mesh);
	}

	/** Bakes each archetype once at 16x8 and awaits a 1x1 readback, so a later bake never waits on a shader and each compile is its own task. */
	async compile(archetypes: Iterable<WorldArchetype>) {
		for (const archetype of archetypes) {
			const target = this.#render(archetype, worldParams(archetype, 0), 16);
			await this.#renderer.readRenderTargetPixelsAsync(target, 0, 0, 1, 1);
			target.dispose();
		}
	}

	/** The caller owns the target, disposing it frees the texture. Mipmaps keep a noisy map from shimmering on a spinning small planet, they cost a third more. */
	bake(archetype: WorldArchetype, params: WorldParams, width: number) {
		const start = performance.now();
		const target = this.#render(archetype, params, width);
		perfTracker.track('cosmos:system-bake', start);
		return target;
	}

	#render(archetype: WorldArchetype, { colors: [c0, c1, c2], knobs: [a, b], offset: [x, y, z] }: WorldParams, width: number) {
		const target = new RenderTarget(width, width / 2, { depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
		/** The hardware encodes on write and decodes on sampling, the shaders stay in linear color. */
		target.texture.colorSpace = SRGBColorSpace;
		target.texture.wrapS = RepeatWrapping;
		target.texture.anisotropy = 4;
		const uniforms = this.#uniforms;
		uniforms.a.value = a;
		uniforms.b.value = b;
		uniforms.c0.value.set(c0);
		uniforms.c1.value.set(c1);
		uniforms.c2.value.set(c2);
		uniforms.offset.value.set(x, y, z);
		this.#mesh.material = this.#materialOf(archetype);
		this.#renderer.setRenderTarget(target);
		this.#renderer.render(this.#scene, this.#camera);
		this.#renderer.setRenderTarget(null);
		return target;
	}

	/** The materials and the bake sphere, never the targets it handed out. */
	dispose() {
		for (const material of this.#materials.values()) material.dispose();
		this.#materials.clear();
		this.#geometry.dispose();
	}

	#materialOf(archetype: WorldArchetype) {
		let material = this.#materials.get(archetype);
		if (!material) {
			material = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, side: DoubleSide });
			material.vertexNode = vec4(uv().mul(2).sub(1), 0, 1);
			material.colorNode = RECIPES[archetype](this.#uniforms);
			this.#materials.set(archetype, material);
		}
		return material;
	}
}
