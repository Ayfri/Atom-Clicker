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
import { edge, surfacePoint } from '../shading.js';
import { bandedSurface, rockySurface } from '../surfaces.js';
import { type WorldParams, worldParams } from './palettes.js';

/** Texture width by quality, the height is half. */
export const WORLD_WIDTH = { high: 1024, low: 512 } as const;

/**
 * Texture width of the body the camera orbits, one at a time. A world that fills the screen shows half its texture across the view, so the
 * normal width turns pixelated. A high one costs about 45 MB of GPU memory (4096x2048 RGBA8 with mipmaps), a low one about 11 MB.
 */
export const SHARP_WIDTH = { high: 4096, low: 2048 } as const;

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
