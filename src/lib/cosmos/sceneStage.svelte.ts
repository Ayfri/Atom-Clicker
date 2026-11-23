import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { pass } from 'three/tsl';
import { Line, type Material, Mesh, NeutralToneMapping, type Node, NodeUpdateType, PerspectiveCamera, RenderPipeline, Scene, Sprite, WebGPURenderer } from 'three/webgpu';
import { stopLoop } from './renderLoop.js';
import type { Sun } from './sun.js';

export type CosmosQuality = 'high' | 'low';

export const BLOOM_STRENGTH = 0.65;
export const MAX_PIXEL_RATIO = 1.5;
/** OrbitControls' damping keeps the view moving for about this long after the last input. */
const INPUT_SETTLE = 1500;
const IDLE_FRAME = 1000 / 30;

interface StageInput {
	down: (event: PointerEvent) => void;
	frame: (now: number) => void;
	move: (event: PointerEvent) => void;
	up: (event: PointerEvent) => void;
	visibility: () => void;
	wheel: (event: WheelEvent) => void;
}

/** Not initialized yet: the caller awaits `renderer.init()` before building a `SceneStage` on it. */
export function createRenderer(canvas: HTMLCanvasElement, { forceWebGL, trackTimestamp }: { forceWebGL?: boolean; trackTimestamp?: boolean }) {
	/** Reversed float depth keeps its precision out to ~50 000 units (Pluto's orbit), the default one flickered the Sun's glow sprites through its disc. */
	const renderer = new WebGPURenderer({ antialias: true, canvas, forceWebGL, reversedDepthBuffer: true, trackTimestamp });
	/** Neutral keeps the flat cartoon colors as picked, ACES shifted them toward brown and desaturated the highlights. */
	renderer.toneMapping = NeutralToneMapping;
	/** Opaque black space, cleared transparent the page's blue-black showed through wherever the Milky Way dome is off. */
	renderer.setClearColor(0x000000, 1);
	renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
	return renderer;
}

/**
 * What the two scenes of the Cosmos share around their content: the camera, the scene graph, the render pipeline with its bloom, the
 * animation loop with its idle cap, the FPS readout and the slow-start quality probe, and the listeners on the canvas.
 */
export class SceneStage {
	readonly backend: string;
	readonly bloom: ReturnType<typeof bloom>;
	readonly camera = new PerspectiveCamera(50, 1, 0.05, 8000);
	readonly renderer: WebGPURenderer;
	readonly scene = new Scene();
	fps = $state(0);

	readonly #canvas: HTMLCanvasElement;
	readonly #listeners = new AbortController();
	readonly #pipeline: RenderPipeline;
	readonly #resize: ResizeObserver;
	readonly #withBloom: Node;
	readonly #withoutBloom: Node;

	#fpsFrames = 0;
	#fpsTime = 0;
	#frame: ((now: number) => void) | null = null;
	/** The last tick came with a settled view and no recent input, the frames it lets through are not a measure of the device. */
	#idle = false;
	#lastInput = 0;
	#lastRender = 0;
	#lastTime = 0;
	#probe = { frames: 0, time: 0 };
	#renders = 0;

	constructor(canvas: HTMLCanvasElement, renderer: WebGPURenderer, onResize: () => void) {
		this.#canvas = canvas;
		this.renderer = renderer;
		this.backend = 'isWebGPUBackend' in renderer.backend ? 'WebGPU' : 'WebGL 2';
		const sceneColor = pass(this.scene, this.camera).getTextureNode('output');
		this.bloom = bloom(sceneColor, BLOOM_STRENGTH, 0.3, 1);
		this.#withoutBloom = sceneColor;
		this.#withBloom = sceneColor.add(this.bloom);
		this.#pipeline = new RenderPipeline(renderer, this.#withBloom);
		this.#resize = new ResizeObserver(onResize);
	}

	get bloomOn() {
		return this.#pipeline.outputNode === this.#withBloom;
	}

	dispose() {
		stopLoop(this.renderer);
		this.#resize.disconnect();
		this.#listeners.abort();
		this.scene.traverse(object => {
			if (!(object instanceof Mesh || object instanceof Sprite || object instanceof Line)) return;
			object.geometry.dispose();
			(object.material as Material).dispose();
		});
		this.#pipeline.dispose();
		this.renderer.dispose();
	}

	/** Renders the pipeline as it stands, with nothing placed first. */
	draw() {
		this.#pipeline.render();
	}

	/** Any set quality ends the slow-start probe, so it never overrides the player's pick. */
	endProbe() {
		this.#probe.frames = -1;
	}

	input(time: number) {
		this.#lastInput = time;
	}

	/** Attached once the scene is built, so a build that throws leaves nothing registered for `dispose` to miss. */
	listen({ down, frame, move, up, visibility, wheel }: StageInput) {
		const { signal } = this.#listeners;
		this.#frame = frame;
		this.#resize.observe(this.#canvas);
		this.#canvas.addEventListener('pointerdown', down, { signal });
		this.#canvas.addEventListener('wheel', wheel, { capture: true, passive: false, signal });
		window.addEventListener('pointermove', move, { signal });
		window.addEventListener('pointerup', up, { signal });
		window.addEventListener('pointercancel', up, { signal });
		document.addEventListener('visibilitychange', visibility, { signal });
	}

	/**
	 * Counts a rendered frame for the FPS readout, and returns true once if the first seconds after the intro ran slow, where the scene drops
	 * to low quality. Idle frames (capped at 30 Hz on purpose) never feed the probe. It reads the frame interval, not the CPU time of a frame:
	 * WebGPU queues the GPU work without waiting for it, so a GPU-bound phone would look fast. An iPhone in Low Power Mode (30 Hz rAF)
	 * drops to low too, which suits it. `probing` is false while the intro plays.
	 */
	measure(dt: number, probing: boolean) {
		this.#fpsFrames++;
		this.#fpsTime += dt;
		if (this.#fpsTime >= 1) {
			this.fps = Math.round(this.#fpsFrames / this.#fpsTime);
			this.#fpsFrames = 0;
			this.#fpsTime = 0;
		}
		const probe = this.#probe;
		if (this.#idle || !probing || probe.frames < 0) return false;
		probe.frames++;
		probe.time += dt;
		if (probe.frames < 90) return false;
		const slow = probe.time / probe.frames > 1 / 40;
		probe.frames = -1;
		return slow;
	}

	/** Places the Sun's glow, then draws: the bloom is redrawn every `every` frames, or at once when the Sun's glow was resized. */
	render(sun: Sun, height: number, every: number) {
		const resized = sun.fit(this.camera, height, this.bloomOn);
		this.bloom.updateBeforeType = ++this.#renders % every && !resized ? NodeUpdateType.NONE : NodeUpdateType.FRAME;
		this.#pipeline.render();
	}

	/** False for a zero size, an unmounted canvas. Each scene sets its view offset next, then updates the projection. */
	resize(width: number, height: number) {
		if (!width || !height) return false;
		this.renderer.setSize(width, height, false);
		this.camera.aspect = width / height;
		return true;
	}

	/** Starts the loop on the `frame` of `listen` with its clock over, or stops it: while nothing is seen, no frame is requested at all. */
	run(on: boolean) {
		if (!on) return stopLoop(this.renderer);
		this.#lastTime = 0;
		void this.renderer.setAnimationLoop(this.#frame);
	}

	setBloom(on: boolean, strength: number) {
		this.bloom.strength.value = strength;
		const output = on ? this.#withBloom : this.#withoutBloom;
		if (this.#pipeline.outputNode === output) return;
		this.#pipeline.outputNode = output;
		this.#pipeline.needsUpdate = true;
		/** The rebuild registers the bloom for frame updates only if its next render has it on, built on a skipped frame it froze on a stale glare. */
		this.#renders = -1;
	}

	/**
	 * Seconds since the last frame (at most 0.1) for a frame that goes ahead, null for one skipped. `settled` is a view that only waits for
	 * input: it renders at 30 Hz once the damping of the last input has died down.
	 */
	tick(now: number, settled: boolean) {
		this.#idle = settled && now - this.#lastInput > INPUT_SETTLE;
		/**
		 * Skipped before any scene work, and `#lastTime` stays put so the next frame's dt covers the skipped time. A few ms of slack so a
		 * 60 Hz display renders every other frame instead of drifting between one and two.
		 */
		if (this.#idle && now - this.#lastRender < IDLE_FRAME - 4) return null;
		const dt = this.#lastTime ? Math.min((now - this.#lastTime) / 1000, 0.1) : 0;
		this.#lastTime = now;
		this.#lastRender = now;
		return dt;
	}
}
