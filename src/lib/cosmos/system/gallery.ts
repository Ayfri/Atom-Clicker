import { texture, uniform } from 'three/tsl';
import { Mesh, NeutralToneMapping, type Object3D, PerspectiveCamera, type RenderTarget, Scene, Sprite, type Texture, WebGPURenderer } from 'three/webgpu';
import { STARS_BY_ID } from '#data/stars.js';
import { generateSystem, type WorldArchetype } from '#data/systems.js';
import { globe } from '../bodies.js';
import type { CosmosScene } from '../CosmosScene.svelte.js';
import { loadSurface } from '../maps.js';
import type { CosmosQuality } from '../sceneStage.svelte.js';
import { Sun } from '../sun.js';
import { finishOf, starLook } from './looks.js';
import { PALETTES, type WorldParams, worldParams } from './palettes.js';
import { WORLD_WIDTH, WorldBaker } from './worlds.js';

interface WorldReport {
	backend: 'WebGPU' | 'WebGL 2';
	/** `cpuMs` is what `bake` takes to return, `gpuMs` runs until the GPU has finished the bake. */
	bakes: { archetype: WorldArchetype; cpuMs: number; gpuMs: number; id: string }[];
	/** The compile bake of each archetype, shader compilation included. */
	compileMs: Partial<Record<WorldArchetype, number>>;
	/** Texture memory of the bakes, mipmaps included. */
	systemBytes: number;
	/** Textures the renderer holds once everything is baked. */
	textures: number;
	width: number;
}

export interface WorldOptions {
	/** The palette of every archetype when no star is given, the seed is the palette's index. */
	palette?: number;
	quality?: CosmosQuality;
	/** The id of a star: its generated bodies are baked instead of one per archetype. */
	star?: string;
	/** Forces the WebGL 2 backend, to compare the two. */
	webgl?: boolean;
}

/** Mercury's baked map is `rockySurface('#a39a90', '#7b736b', 7, 13)`: the same colors, craters and offset, no highland province and none of the optional features. */
const MERCURY: WorldParams = { colors: PALETTES.rocky[0], knobs: [7, 0, 0, 0], offset: [13, 13, 13] };
const BODY_RADIUS = 6;
const BODY_STEP = 14;
const FOV = 40;
/** Margin around the row on the screen's width. */
const FRAME_MARGIN = 1.1;

/**
 * Dev tool behind `cosmosWorlds()`: bakes the generated worlds in a renderer of its own, so the Cosmos scene's GPU state stays as it is,
 * and shows them in a row: a disc tinted like the star, the worlds, then Mercury's baked map next to a bake of the same constants to
 * compare. The light comes from a star at the origin, 45 degrees to the side of the row's center. It draws on demand only, a drag turns
 * the bodies. `close()` (or Escape) frees everything and returns the texture count before and after.
 */
export async function showWorlds(scene: CosmosScene, { palette = 0, quality = 'high', star, webgl = false }: WorldOptions = {}) {
	const system = star ? generateSystem(STARS_BY_ID[star]) : null;
	/** A palette index is a seed that picks palette `seed % PALETTES[archetype].length`, so it stays a non-negative integer. */
	const paletteSeed = Math.abs(Math.trunc(palette));
	const worlds = system
		? system.bodies.map(({ archetype, id, seed }) => ({ archetype, id, params: worldParams(archetype, seed) }))
		: (Object.keys(PALETTES) as WorldArchetype[]).map(archetype => ({ archetype, id: archetype, params: worldParams(archetype, paletteSeed) }));
	const width = WORLD_WIDTH[quality];
	/** The star's disc, every world and the two Mercury maps. */
	const slots = worlds.length + 3;
	const rowLength = slots * BODY_STEP;
	/** At 45 degrees to the star for the row's center. */
	const rowDistance = 2 * rowLength;

	scene.hold(true);
	const canvas = document.createElement('canvas');
	Object.assign(canvas.style, { height: '100%', left: '0', pointerEvents: 'auto', position: 'fixed', top: '0', width: '100%', zIndex: '2147483647' });
	document.body.append(canvas);
	const renderer = new WebGPURenderer({ antialias: true, canvas, forceWebGL: webgl });
	renderer.toneMapping = NeutralToneMapping;
	renderer.setClearColor(0x000000, 1);
	renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
	const baker = new WorldBaker(renderer);
	const bodies: Mesh[] = [];
	const maps: Texture[] = [];
	const targets: RenderTarget[] = [];
	const view = new Scene();
	const camera = new PerspectiveCamera(FOV, 1, 1, 5000);
	let light: Sun | null = null;

	const draw = () => {
		camera.updateMatrixWorld();
		light?.fit(camera, canvas.clientHeight, false);
		renderer.render(view, camera);
	};
	/** Fills the width with the row, or the height with a body on a tall screen. */
	const resize = () => {
		renderer.setSize(window.innerWidth, window.innerHeight);
		camera.aspect = window.innerWidth / window.innerHeight;
		camera.updateProjectionMatrix();
		const tan = Math.tan((FOV / 2) * (Math.PI / 180));
		const distance = Math.max((rowLength / 2 / (tan * camera.aspect)) * FRAME_MARGIN, (BODY_RADIUS * 2) / tan);
		camera.position.set(rowDistance, 0, -rowDistance + distance);
		camera.lookAt(rowDistance, 0, -rowDistance);
		draw();
	};
	let dragging = false;
	const onDown = () => (dragging = true);
	const onUp = () => (dragging = false);
	const onMove = ({ movementX }: PointerEvent) => {
		if (!dragging) return;
		for (const body of bodies) body.rotation.y += movementX * 0.01;
		draw();
	};
	/** In the capture phase, so the map or a modal under the viewer don't take the same key. */
	const onKey = (event: KeyboardEvent) => {
		if (event.key !== 'Escape') return;
		event.stopImmediatePropagation();
		close();
	};
	/** Attached once the renderer is ready, so a resize or a key before that does nothing. */
	const listeners = new AbortController();
	const listen = () => {
		const { signal } = listeners;
		canvas.addEventListener('pointerdown', onDown, { signal });
		window.addEventListener('blur', onUp, { signal });
		window.addEventListener('pointercancel', onUp, { signal });
		window.addEventListener('pointermove', onMove, { signal });
		window.addEventListener('pointerup', onUp, { signal });
		window.addEventListener('resize', resize, { signal });
		window.addEventListener('keydown', onKey, { capture: true, signal });
	};

	let texturesBefore = 0;
	let freed: { texturesAfter: number; texturesBefore: number } | null = null;
	const closed = () => freed !== null;
	const close = () => {
		if (freed) return freed;
		listeners.abort();
		view.traverse(object => {
			if (object instanceof Mesh) object.geometry.dispose();
			if (object instanceof Mesh || object instanceof Sprite) for (const material of [object.material].flat()) material.dispose();
		});
		for (const target of targets) target.dispose();
		for (const map of maps) map.dispose();
		baker.dispose();
		freed = { texturesAfter: renderer.info.memory.textures, texturesBefore };
		/** A renderer that never initialized has nothing to dispose and rejects. */
		renderer.dispose().catch(() => {});
		canvas.remove();
		scene.hold(false);
		return freed;
	};

	const report: WorldReport = { backend: 'WebGL 2', bakes: [], compileMs: {}, systemBytes: 0, textures: 0, width };
	try {
		await renderer.init();
		if (closed()) return { close, report };
		report.backend = 'isWebGPUBackend' in renderer.backend ? 'WebGPU' : 'WebGL 2';
		listen();
		/** The first draw creates the renderer's own output textures, which stay after the bodies are gone: they count on both sides. */
		resize();
		texturesBefore = renderer.info.memory.textures;

		/** The compile bake of an archetype is what its first real bake would otherwise wait for. The Mercury reference is a rocky bake too. */
		for (const archetype of new Set([...worlds.map(world => world.archetype), 'rocky' as const])) {
			const start = performance.now();
			await baker.compile([archetype]);
			if (closed()) return { close, report };
			report.compileMs[archetype] = performance.now() - start;
		}

		const bake = async (archetype: WorldArchetype, params: WorldParams, id: string) => {
			const start = performance.now();
			const target = baker.bake(archetype, params, width);
			const cpuMs = performance.now() - start;
			targets.push(target);
			/** Reading one pixel back waits for the whole bake. */
			await renderer.readRenderTargetPixelsAsync(target, 0, 0, 1, 1);
			report.bakes.push({ archetype, cpuMs, gpuMs: performance.now() - start, id });
			report.systemBytes += (width * (width / 2) * 4 * 4) / 3;
			return texture(target.texture).rgb;
		};
		const reveal = uniform(1);
		let slot = 0;
		const place = (object: Object3D) => {
			object.position.set(rowDistance + (slot++ - (slots - 1) / 2) * BODY_STEP, 0, -rowDistance);
			view.add(object);
		};
		const placeBody = (mesh: Mesh) => {
			bodies.push(mesh);
			place(mesh);
		};

		const masks = await loadSurface('sun').catch(() => null);
		if (masks) maps.push(masks);
		if (closed()) return { close, report };
		/** Only a swatch of the star's color, its corona and glow would wash the row out. The light comes from the origin whatever sits here. */
		light = new Sun(masks, { radius: BODY_RADIUS, tint: system ? starLook(system.star).tint : 0xffffff });
		light.corona = false;
		place(light.group);
		for (const { archetype, id, params } of worlds) {
			const albedo = await bake(archetype, params, id);
			if (closed()) return { close, report };
			placeBody(globe(finishOf(archetype, params.colors))(reveal, albedo, BODY_RADIUS));
		}
		const mercury = await loadSurface('mercury');
		maps.push(mercury);
		if (closed()) return { close, report };
		placeBody(globe()(reveal, texture(mercury).rgb, BODY_RADIUS));
		const reference = await bake('rocky', MERCURY, 'mercury');
		if (closed()) return { close, report };
		placeBody(globe()(reveal, reference, BODY_RADIUS));

		report.textures = renderer.info.memory.textures;
		draw();
		console.table(report.bakes);
	} catch (error) {
		/** Closing during a bake leaves the GPU call without its target, which is no error to report. */
		const wasClosed = closed();
		close();
		if (!wasClosed) throw error;
	}
	return { close, report };
}
