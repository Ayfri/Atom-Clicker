import { abs, color, max, mix, mx_noise_float, mx_worley_noise_float, oneMinus, pow, sin, smoothstep, uniform, uv, vec3, vec4 } from 'three/tsl';
import {
	Color,
	DoubleSide,
	LinearMipmapLinearFilter,
	MathUtils,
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
import { MAP_WIDTH } from '#components/cosmos/skyGlobe.js';
import { perfTracker } from '#helpers/perf/perfTracker.js';
import { edge, surfacePoint } from '../shading.js';
import { bandedSurface, rockySurface } from '../surfaces.js';
import { cyclone, fbm, grainStrength, impact, jets, rift, storms } from './features.js';
import { type WorldParams, worldParams } from './palettes.js';

/** A thumbnail's surface in sRGB bytes, `MAP_WIDTH` wide and half as tall. */
export type WorldMap = Uint8ClampedArray<ArrayBuffer>;
/** Baked pixels averaged into one of a `WorldMap`, on each side. */
const MAP_SAMPLES = 4;

export const WORLD_WIDTH = { high: 1024, low: 512 } as const;

/** Texture width of the body the camera orbits: a world filling the screen shows half its texture across, so the normal width pixelates. About 45 MB of GPU memory each at high, 11 MB at low. */
export const SHARP_WIDTH = { high: 4096, low: 2048 } as const;

const edgeAt = (at: Node<'float'>, value: Node<'float'>, width: number) => smoothstep(at.sub(width), at.add(width), value);

/** The numbers every archetype reads, shared by the six shaders so each compiles once and a bake only writes values. */
interface Uniforms {
	a: Node<'float'>;
	b: Node<'float'>;
	c: Node<'float'>;
	c0: Node<'color'>;
	c1: Node<'color'>;
	c2: Node<'color'>;
	d: Node<'float'>;
	offset: Node<'vec3'>;
}

/**
 * Linear albedo per archetype from `surfacePoint`: `o` offset, `a`/`b` knobs, `c`/`d` feature strengths (see `KNOBS`).
 * Features always pay their noise.
 */
const RECIPES: Record<WorldArchetype, (uniforms: Uniforms) => Node<'vec3'>> = {
	desert: ({ a: dunesFrequency, b: bleach, c: basins, c0, c1, c2, d: ravines, offset: o }) => {
		const p = surfacePoint;
		const height = fbm(p.mul(2.4).add(o), 4).add(fbm(p.mul(9).add(o.zxy), 2).mul(0.12));
		const high = edge(0.22, height, 0.1);
		const ground = mix(mix(c0, c1, edge(-0.12, height, 0.15)), c2, high);
		const dunes = sin(p.y.mul(dunesFrequency).add(fbm(p.mul(3).add(o.yzx), 2).mul(4)))
			.mul(0.5)
			.add(0.5);
		const dunedGround = mix(ground, ground.mul(dunes.mul(0.08).add(0.92)), oneMinus(high));
		/** Ravines run along one contour of the height, so they wind down the slopes like dry riverbeds without a noise call of their own. */
		const ravine = oneMinus(smoothstep(0.01, 0.035, abs(height.add(0.04))));
		const grain = mx_noise_float(p.mul(48).add(o)).mul(grainStrength.mul(0.05)).add(1);
		const surface = mix(dunedGround, c2, smoothstep(0.55, 0.95, abs(p.y)).mul(bleach)).mul(oneMinus(ravine.mul(ravines).mul(0.25))).mul(grain);
		return impact(surface, o, 1.7, 0.14, basins);
	},
	gas: ({ a: bands, b: turbulence, c: storminess, c0, c1, c2, d: jetting, offset }) =>
		jets(storms(bandedSurface([c0, c1, c2], bands, turbulence, offset), c1.rgb, c2.rgb, offset, storminess), offset, jetting),
	ice: ({ a: crackScale, b: crackStrength, c: craters, c0, c1, c2, d: chaos, offset: o }) => {
		const p = surfacePoint;
		const base = mix(c0, c1, edge(0, fbm(p.mul(2).add(o), 4), 0.25));
		const frosted = mix(base, c1, smoothstep(0.6, 0.95, abs(p.y)).mul(0.5));
		const stained = mix(frosted, c2, edge(0.3, fbm(p.mul(3.4).add(o.yzx), 2), 0.1).mul(chaos).mul(0.5));
		const crack = oneMinus(smoothstep(0.015, 0.045, abs(fbm(p.mul(crackScale).add(o.zxy), 3))));
		const fine = oneMinus(smoothstep(0.01, 0.03, abs(mx_noise_float(p.mul(crackScale.mul(2.3)).add(o.yzx)))));
		return impact(vec3(mix(stained, c2, max(crack, fine.mul(0.6)).mul(crackStrength)).mul(0.88)), o, 3.1, 0.1, craters, 0.06);
	},
	lava: ({ a: crackWidth, b: lakeShare, c: plains, c0, c1, c2, d: calderas, offset: o }) => {
		const p = surfacePoint;
		const crack = abs(fbm(p.mul(3.2).add(o), 4));
		const basalt = edge(0.1, fbm(p.mul(0.9).add(o.zyx), 2), 0.12).mul(plains);
		const glow = pow(oneMinus(smoothstep(0, crackWidth, crack)), 2).mul(oneMinus(basalt.mul(0.75)));
		const grain = mx_noise_float(p.mul(40).add(o)).mul(grainStrength.mul(0.08)).add(1);
		const crust = mix(mix(c0, c1, edge(0, fbm(p.mul(7).add(o.zxy), 2), 0.3)), c0, basalt.mul(0.6)).mul(grain);
		const vent = mx_worley_noise_float(p.mul(5).add(o.yzx));
		const active = edgeAt(lakeShare.mul(-0.6).add(0.3), mx_noise_float(p.mul(3).add(o.yzx)), 0.1);
		const lakes = oneMinus(edge(0.07, vent, 0.02)).mul(active);
		const rim = oneMinus(smoothstep(0.015, 0.045, abs(vent.sub(0.15)))).mul(active).mul(calderas).mul(0.8);
		return mix(crust, c2, max(max(glow, lakes), rim));
	},
	ocean: ({ a: seaLevel, b: cloudThreshold, c: archipelago, c0, c1, c2, d: storm, offset: o }) => {
		const p = surfacePoint;
		const height = fbm(p.mul(archipelago.mul(1.8).add(1.7)).add(o), 6);
		const water = mix(c0, c0.mul(1.7), edgeAt(seaLevel.sub(0.08), height, 0.06));
		const land = mix(c1, c2, edgeAt(seaLevel.add(0.22), height, 0.08));
		const surface = mix(water, land, edgeAt(seaLevel, height, 0.015));
		const caps = edge(0.84, abs(p.y).add(fbm(p.mul(4).add(o.yzx), 2).mul(0.1)), 0.03);
		const warp = fbm(p.mul(1.2).add(o), 2).mul(0.8);
		const clouds = smoothstep(cloudThreshold, cloudThreshold.add(0.25), fbm(p.mul(vec3(3, 7, 3)).add(o.zxy).add(warp), 4));
		const cover = max(clouds, cyclone(o).mul(storm));
		return mix(mix(surface, color('#eef3f8'), caps), color('#f4f7fb'), cover.mul(0.75));
	},
	rocky: ({ a: craters, b: provinces, c: rays, c0, c1, c2, d: rifts, offset: o }) => {
		const province = edge(0.15, fbm(surfacePoint.mul(0.9).add(o.zxy), 2), 0.12);
		return rift(impact(mix(rockySurface(c0, c1, craters, o), c2, province.mul(provinces)), o, 2.3, 0.08, rays), o, rifts);
	},
};

/** Bakes the generated worlds into equirectangular textures on the GPU, like `bakeSurfaces` for the Solar System: each sphere vertex moves to where its UV points in the map. No readback, no file. */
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
		c: uniform(0),
		c0: uniform(new Color()),
		c1: uniform(new Color()),
		c2: uniform(new Color()),
		d: uniform(0),
		offset: uniform(new Vector3()),
	};

	constructor(renderer: WebGPURenderer) {
		this.#renderer = renderer;
		this.#mesh = new Mesh(this.#geometry);
		this.#mesh.frustumCulled = false;
		this.#scene.add(this.#mesh);
	}

	/** Compiles each archetype's bake asynchronously so no frame blocks. Only the first synchronous step reads the render target. */
	async compile(archetypes: Iterable<WorldArchetype>) {
		for (const archetype of archetypes) {
			const target = this.#prepare(archetype, worldParams(archetype, 0), 16);
			this.#renderer.setRenderTarget(target);
			const compiled = this.#renderer.compileAsync(this.#scene, this.#camera);
			this.#renderer.setRenderTarget(null);
			await compiled;
			target.dispose();
		}
	}

	/** The caller owns the target. Mipmaps keep a noisy map from shimmering on a spinning small planet, for a third more memory. */
	bake(archetype: WorldArchetype, params: WorldParams, width: number) {
		const start = performance.now();
		const target = this.#prepare(archetype, params, width);
		this.#renderer.setRenderTarget(target);
		this.#renderer.render(this.#scene, this.#camera);
		this.#renderer.setRenderTarget(null);
		perfTracker.track('cosmos:system-bake', start);
		return target;
	}

	/** A thumbnail's map in sRGB bytes. Averaged down from a wider bake, one drawn this small would only keep the noise's sparkle. */
	async read(archetype: WorldArchetype, params: WorldParams): Promise<WorldMap> {
		const width = MAP_WIDTH * MAP_SAMPLES;
		const target = this.bake(archetype, params, width);
		try {
			const pixels = await this.#renderer.readRenderTargetPixelsAsync(target, 0, 0, width, width / 2);
			const map = new Uint8ClampedArray((MAP_WIDTH * MAP_WIDTH) / 2 * 4);
			for (let i = 0; i < map.length; i++) {
				const [column, row] = [(i >> 2) % MAP_WIDTH, Math.floor((i >> 2) / MAP_WIDTH)];
				let sum = 0;
				for (let y = 0; y < MAP_SAMPLES; y++)
					for (let x = 0; x < MAP_SAMPLES; x++) sum += pixels[((row * MAP_SAMPLES + y) * width + column * MAP_SAMPLES + x) * 4 + (i & 3)];
				map[i] = sum / MAP_SAMPLES ** 2;
			}
			return map;
		} finally {
			target.dispose();
		}
	}

	/** A target for the bake, with the archetype's material and uniforms set. */
	#prepare(archetype: WorldArchetype, { colors: [c0, c1, c2], knobs: [a, b, c, d], offset: [x, y, z] }: WorldParams, width: number) {
		const target = new RenderTarget(width, width / 2, { depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
		target.texture.colorSpace = SRGBColorSpace;
		target.texture.wrapS = RepeatWrapping;
		target.texture.anisotropy = 4;
		const uniforms = this.#uniforms;
		uniforms.a.value = a;
		uniforms.b.value = b;
		uniforms.c.value = c;
		uniforms.c0.value.set(c0);
		uniforms.c1.value.set(c1);
		uniforms.c2.value.set(c2);
		uniforms.d.value = d;
		uniforms.offset.value.set(x, y, z);
		grainStrength.value = MathUtils.clamp(width / WORLD_WIDTH.low - 1, 0, 1);
		this.#mesh.material = this.#materialOf(archetype);
		return target;
	}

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
