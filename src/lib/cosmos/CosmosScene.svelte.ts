import { prefersReducedMotion } from 'svelte/motion';
import { texture } from 'three/tsl';
import { MathUtils, type Texture, Vector3, type WebGPURenderer } from 'three/webgpu';
import { CLICKABLE_OBJECTS } from '#data/cosmos.js';
import { guestStarSpot } from '#data/guestStars.js';
import { STARS_BY_ID } from '#data/stars.js';
import { STAR_CHART_TARGETS } from '#data/starship.js';
import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
import { perfTracker } from '#helpers/perf/perfTracker.js';
import { BENCH_TIME, frameBenchView, saveCamera } from './benchViews.js';
import { BODY_LOOKS } from './bodies.js';
import { CameraFlight, type FlightPivot } from './cameraFlight.js';
import { CHART_LABEL_SECONDS, CHART_PICK_RADIUS, ChartLabels } from './chartLabels.svelte.js';
import { ChartStar, chartStarField } from './chartStar.js';
import type { BenchOptions, BenchScenario, CosmosTuning } from './CosmosBench.js';
import type { CosmosOptions } from './cosmosOptions.js';
import { GlareMeter } from './glareMeter.js';
import { GUEST_MARGIN, GuestStarFlare } from './guestStar.js';
import { LookAround } from './lookAround.js';
import { bakeSurfaces, liveSurface, loadSurfaces } from './maps.js';
import { Observation, type Target } from './observation.js';
import { OrbitRig } from './orbitRig.js';
import { DAY_MS, J2000, orbitFade } from './orbits.js';
import { BLOOM_STRENGTH, type CosmosQuality, createRenderer, MAX_PIXEL_RATIO, SceneStage } from './sceneStage.svelte.js';
import { ScreenTrack } from './screenTrack.js';
import { detail, realism, scenePace } from './shading.js';
import { SharpMaps } from './sharpMaps.js';
import { ShipDock } from './shipDock.js';
import { Nebula, Sky } from './sky.js';
import { SolarSystem, toward } from './solarSystem.js';
import { EARTH_RADIUS, SKY_DISTANCE, UP } from './space.js';
import type { ShipParts } from './starship.js';

type CosmosMode = 'discovery' | 'intro' | 'observe' | 'overview';

const DEFAULT_TUNING: CosmosTuning = { bloom: 0.5, bloomEvery: 2, idleCap: true, pixelRatio: MAX_PIXEL_RATIO };
/** At the eyepiece the bloom stays a soft halo, the Sun would dazzle the player hunting a faint signal. */
const OBSERVE_BLOOM_STRENGTH = 0.25;
/** Observation zoom range, a wider view stretches the sky like a fisheye. */
const FOV_RANGE = [12, 55] as const;
/** Looking at a nebula zooms further, the Crab is a third of a degree wide. */
const GAZE_FOV_RANGE = [2, 55] as const;
const ORBIT_FADE = 0.2;
const CLICKABLE = new Set(CLICKABLE_OBJECTS.map(object => object.id));
/** A flight that starts and ends this close to the Earth (the home view is 16 away) turns around it: a straight line between two sides of the globe cuts through it. */
const EARTH_NEIGHBOURHOOD = 24;

/** The Cosmos sky around the Earth: the player keeps a signal inside the reticle and the discovered object condenses out of it. */
export class CosmosScene {
	/** The signal is in the reticle but needs a narrower view to resolve. */
	faint = $state(false);
	focused = $state('earth');
	guestStar = $state(false);
	hovered = $state<string | null>(null);
	shipHovered = $state(false);
	mode = $state<CosmosMode>('intro');
	orbits = $state(true);
	quality = $state<CosmosQuality>('high');
	realistic = $state(false);
	revealed = $state<string | null>(null);
	/** Object whose info panel is open. */
	selected = $state<string | null>(null);

	readonly charts: ChartLabels;
	readonly stage: SceneStage;
	/** The object the desktop HUD pins its panel to. */
	readonly track = new ScreenTrack<number | string>();

	readonly #callbacks: Pick<CosmosOptions, 'onChart' | 'onClick' | 'onDiscover' | 'onGuestStar' | 'onShip' | 'onZoomOut'>;
	readonly #canvas: HTMLCanvasElement;
	readonly #dock: ShipDock;
	readonly #flare = new GuestStarFlare();
	readonly #flight = new CameraFlight();
	readonly #look = new LookAround(55);
	readonly #maps = new SharpMaps();
	readonly #meter: GlareMeter;
	readonly #observation: Observation;
	/** What `#observerPosition` returns, so a caller uses it before asking again. */
	readonly #observer = new Vector3();
	readonly #pivot: FlightPivot;
	readonly #rig: OrbitRig;
	readonly #sky: Sky;
	readonly #solar: SolarSystem;

	/** Nebula looked at from beside the Earth, the camera can't orbit something that far. Also the chart star just measured, while its card is up. */
	#gaze: ChartStar | Nebula | null = null;
	/** What the flight in progress was asked to reach by `focus`. */
	#heading: string | null = null;
	/** The benchmark or a freeze owns the loop, a tab coming back to the foreground must not restart it. */
	#held = false;
	#paused = false;
	/** A dev viewer draws over the scene, apart from `#paused` which the Cosmos view owns. */
	#covered = false;
	#press: { x: number; y: number } | null = null;
	#reach = 0;
	#realismGoal = 0;
	/** The camera follows the ship while `focused` stays `earth`: the ship is no sky object, so no panel, label or id look-up sees it. */
	#shipView = $state(false);
	#simTime = 0;
	#tuning: CosmosTuning = { ...DEFAULT_TUNING, pixelRatio: Math.min(devicePixelRatio, DEFAULT_TUNING.pixelRatio) };

	private constructor(
		canvas: HTMLCanvasElement,
		renderer: WebGPURenderer,
		{ discovered, focus, hud, limit, onChart, onClick, onDiscover, onGuestStar, onShip, onZoomOut, orbits, quality, realistic, ship }: CosmosOptions,
		maps: Map<string, Texture>,
	) {
		this.#canvas = canvas;
		this.#callbacks = { onChart, onClick, onDiscover, onGuestStar, onShip, onZoomOut };
		this.stage = new SceneStage(canvas, renderer, () => this.#fit());
		this.#dock = new ShipDock(this.stage.scene);
		const sinceJ2000 = (Date.now() - J2000) / DAY_MS;
		const albedo = (id: string) => {
			const map = maps.get(id);
			if (!map) return liveSurface(id);
			const node = texture(map);
			this.#maps.add(id, node);
			return node.rgb;
		};
		this.#sky = new Sky(albedo, limit, discovered);
		this.#solar = new SolarSystem({ albedo, camera: this.stage.camera, discovered, maps, nebulae: this.#sky.nebulae, scene: this.stage.scene, sinceJ2000 });
		this.#meter = new GlareMeter(this.stage.camera);
		this.#observation = new Observation({
			camera: this.stage.camera,
			canvas,
			fly: (to, look, onEnd) => this.#flyTo(to, look, 50, 2.4, onEnd),
			hud,
			look: this.#look,
			observer: () => this.#observerPosition(),
			observing: () => {
				this.mode = 'observe';
				this.#applyGlare();
			},
			place: () => this.#place(),
			solar: this.#solar,
		});
		this.#pivot = { around: this.#solar.earth.position, within: EARTH_NEIGHBOURHOOD };
		this.charts = new ChartLabels(STAR_CHART_TARGETS.map(id => new ChartStar(STARS_BY_ID[id])), this.stage.camera);
		this.#sky.group.add(chartStarField(this.charts.stars));
		this.orbits = orbits;
		orbitFade.value = orbits ? 1 : 0;
		this.#solar.showOrbits(orbits);
		this.realistic = realistic;
		realism.value = this.#realismGoal = realistic ? 1 : 0;
		/** The uniform is shared with the star systems' scene, which may have left it low. */
		detail.value = quality === 'low' ? 0 : 1;
		this.stage.scene.add(this.#sky.group, this.#solar.markers.sprite, this.#observation.signal, this.#flare.sprite);

		this.#rig = new OrbitRig(this.stage.camera, canvas);
		this.#rig.controls.minDistance = 3;
		this.#fitZoomRange();

		this.#place();
		if (ship) this.setShip(ship);
		this.#fit();

		const nebula = focus ? this.#sky.nebulae.get(focus) : undefined;
		if (nebula?.discovered) {
			this.#lookAt(nebula);
			this.stage.camera.fov = nebula.fov;
			this.mode = 'overview';
		} else if (focus && this.#solar.pickable().includes(focus)) {
			this.stage.camera.position.copy(this.#solar.viewpoint(focus));
			this.stage.camera.lookAt(this.#solar.positionOf(focus)!);
			this.#orbit(focus);
			this.mode = 'overview';
		} else this.#playIntro();
		this.#adapt(1);
		if (quality) this.setQuality(quality);
	}

	/** Startup phases land in the performance timeline as `cosmos:*` measures. A build that throws frees what it holds, so a retry starts clean. */
	static async create(canvas: HTMLCanvasElement, options: CosmosOptions) {
		const start = performance.now();
		const renderer = createRenderer(canvas, { trackTimestamp: options.timestamps });
		let scene: CosmosScene | undefined;
		try {
			const [maps] = await Promise.all([
				loadSurfaces(options.live ?? []).finally(() => performance.measure('cosmos:textures', { start })),
				renderer.init().finally(() => performance.measure('cosmos:device', { start })),
			]);
			options.signal.throwIfAborted();
			const building = performance.now();
			const built = new CosmosScene(canvas, renderer, options, maps);
			scene = built;
			const constructed = performance.now();
			/** Build and first render are two tasks (one task blocked 1.3 s at 4x throttle), the 1 ms delay queues the render behind the due timers, 0 runs before them. */
			await new Promise<void>(resolve => setTimeout(resolve, 1));
			options.signal.throwIfAborted();
			const compiling = performance.now();
			await built.#compileHidden();
			/** Only now: a tab shown again during the compile would start the loop, which draws into the pass target the compile holds. */
			built.stage.listen({
				down: built.#onPointerDown,
				frame: built.#frame,
				move: built.#onPointerMove,
				up: built.#onPointerUp,
				visibility: built.#onVisibility,
				wheel: built.#onWheel,
			});
			performance.measure('cosmos:build', { end: constructed, start: building });
			performance.measure('cosmos:compile', { start: compiling });
			performance.measure('cosmos:ready', { start });
			built.stage.run(true);
			return built;
		} catch (error) {
			/** A renderer that never initialized has nothing to dispose and rejects. */
			if (scene) scene.dispose();
			else renderer.dispose().catch(() => {});
			throw error;
		}
	}

	bakeSurfaces() {
		return bakeSurfaces(this.stage.renderer);
	}

	/** Dev only, needs `timestamps`. @see CosmosBench.ts */
	async bench(options?: Partial<BenchOptions>) {
		if (this.mode !== 'overview') throw new Error('The benchmark starts from the overview.');
		const { runBench } = await import('./CosmosBench.js');
		const restore = this.#snapshot();
		this.setQuality('high');
		this.stage.run(false);
		this.#held = true;
		try {
			return await runBench(
				{
					defaults: DEFAULT_TUNING,
					loop: on => this.stage.run(on),
					render: () => this.#render(),
					renderer: this.stage.renderer,
					restore,
					stage: scenario => this.#stage(scenario),
					tune: tuning => this.tune(tuning),
				},
				options,
			);
		} finally {
			this.#held = false;
			restore();
			this.#onVisibility();
		}
	}

	/** Catches the guest star like a tap on it, reporting its screen position (the view's center while behind the camera). False when none is up. */
	catchGuestStar(): boolean {
		if (!this.#flare.visible || this.mode !== 'overview') return false;
		const { height, left, top, width } = this.#canvas.getBoundingClientRect();
		const point = this.#flare.point(this.stage.camera, { height, left, top, width }) ?? { x: left + width / 2, y: top + height / 2 };
		this.#hideFlare();
		this.#callbacks.onGuestStar(point.x, point.y);
		return true;
	}

	/** Closes the discovery card and opens the object's panel. A measured star has no panel, the view goes home. */
	continue() {
		if (this.mode !== 'discovery') return;
		this.mode = 'overview';
		if (this.#gaze instanceof ChartStar) {
			this.#gaze = null;
			this.#flyHome();
		} else this.selected = this.revealed;
	}

	dispose() {
		/** Only a flare of its own: a scene disposed as it finishes building must not clear the flag of the one on screen. */
		if (this.guestStar) this.#hideFlare();
		this.#rig.dispose();
		this.#maps.dispose();
		this.stage.dispose();
	}

	/** A nebula is looked at from beside the Earth, `earth` goes to the home view. The object the camera is on, or flying to, is only selected. */
	focus(id: string) {
		if (this.mode !== 'overview') return;
		if (this.#flight.active ? this.#heading === id : this.focused === id && !this.#shipView) {
			this.selected = id;
			return;
		}
		const nebula = this.#sky.nebulae.get(id);
		if (nebula) {
			if (!nebula.discovered) return;
			this.#shipView = false;
			this.selected = id;
			this.#gazeAt(nebula);
			this.#heading = id;
			return;
		}
		if (!this.#solar.positionOf(id)) return;
		this.#gaze = null;
		this.#shipView = false;
		this.selected = id;
		this.#flyTo(() => this.#solar.viewpoint(id), () => this.#solar.positionOf(id)!, 50, 2.2, () => this.#orbit(id));
		this.#heading = id;
	}

	focusShip() {
		if (this.mode !== 'overview' || this.#shipView || !this.#dock.visible) return;
		perfTracker.action('cosmos:ship');
		const dock = this.#dock;
		this.#gaze = null;
		this.#shipView = true;
		this.focused = 'earth';
		this.selected = null;
		this.#sharpen();
		this.#flyTo(() => dock.viewpoint(), () => dock.centre, 50, 2.2, () => dock.hold(this.#rig, this.stage.camera));
	}

	/** Dev only: stops on a benchmark view so screenshots show the exact same frame, a reload resumes. */
	freeze(scenario: BenchScenario) {
		this.#held = true;
		this.#stage(scenario);
		this.#render();
		/** After the render, which restarts three's internal loop. */
		this.stage.run(false);
	}

	leaveShip() {
		if (!this.#shipView) return;
		this.focus('earth');
		this.selected = null;
	}

	/** Flies next to the Earth and hands the view to the player, `pay` runs once accepted and can still refuse. Intro mode keeps the overview HUD out. */
	observe(id: string, pay: () => boolean): boolean {
		const target = this.#solar.bodies.get(id) ?? this.#sky.nebulae.get(id) ?? this.charts.stars.find(({ star }) => star.id === id);
		if (!target || target.discovered || this.mode !== 'overview' || !pay()) return false;
		this.mode = 'intro';
		this.selected = null;
		this.#gaze = null;
		this.#shipView = false;
		this.#observation.start(target, this.#simTime);
		return true;
	}

	onScreen(): { id: string; x: number; y: number }[] {
		if (this.mode === 'observe' || this.mode === 'intro') return [];
		return this.#solar.onScreen(this.#canvas.clientWidth, this.#canvas.clientHeight);
	}

	setBuilding(building: boolean) {
		this.#solar.earth.beacon.visible = building;
	}

	setLimit(limit: number) {
		this.#sky.limit = limit;
	}

	setOrbits(orbits: boolean) {
		this.orbits = orbits;
		if (orbits) this.#solar.showOrbits(true);
	}

	setPaused(paused: boolean) {
		if (paused === this.#paused) return;
		this.#paused = paused;
		/** A view coming back from the star map is still at its widest: one more notch must not open the map again. */
		this.#rig.pull.reset();
		if (paused) this.charts.set(null);
		this.#onVisibility();
	}

	hold(on: boolean) {
		this.#covered = on;
		this.#onVisibility();
	}

	/** Low drops bloom, the Milky Way dome, clouds, atmosphere, hazes, corona, limb darkening, earthshine and sharp maps, and keeps 1/4 of the stars. */
	setQuality(quality: CosmosQuality) {
		const high = quality === 'high';
		this.stage.endProbe();
		this.quality = quality;
		detail.value = high ? 1 : 0;
		this.#solar.earth.setQuality(high);
		this.#sky.setQuality(high);
		this.stage.scene.traverse(object => {
			if (object.userData.highOnly) object.visible = high;
		});
		this.#sharpen();
		this.tune({ pixelRatio: high ? Math.min(devicePixelRatio, DEFAULT_TUNING.pixelRatio) : 1 });
	}

	/** Cross-fades to real sunlight, the clock slows with it (`scenePace`). */
	setRealistic(realistic: boolean) {
		this.realistic = realistic;
		this.#realismGoal = realistic ? 1 : 0;
	}

	/** `null` hides the ship, a ship view then goes back to the Earth. */
	setShip(parts: ShipParts | null) {
		this.#dock.set(parts);
		if (parts) this.#dock.place(this.#solar.earth.position);
		else this.leaveShip();
	}

	revealShip(share: number) {
		this.#dock.reveal(share);
	}

	setSiteRings(sites: readonly string[]) {
		this.#sky.rings.set(sites);
	}

	setShipSheet(open: boolean) {
		this.#dock.sheet = open;
	}

	get shipView() {
		return this.#shipView;
	}

	/** Flares a guest star on a canvas point the browser reports uncovered (panels differ per screen). False while one is up, mid-flight or when no point is free. */
	spawnGuestStar(): boolean {
		if (this.mode !== 'overview' || this.#flight.active || this.#flare.visible) return false;
		const { height, left, top, width } = this.#canvas.getBoundingClientRect();
		const spot = guestStarSpot(width, height, GUEST_MARGIN, (x, y) => document.elementFromPoint(left + x, top + y) === this.#canvas);
		if (!spot) return false;
		this.#flare.show(this.#flare.aim(spot.x, spot.y, width, height, this.stage.camera), prefersReducedMotion.current);
		this.guestStar = cosmosManager.guestStarShown = true;
		perfTracker.action('cosmos:guest-star');
		return true;
	}

	stopObserving() {
		if (this.mode !== 'observe') return;
		this.#hideSignal();
		this.mode = 'intro';
		this.#applyGlare();
		this.#flyHome();
	}

	tune(tuning: Partial<CosmosTuning>) {
		this.#tuning = { ...this.#tuning, ...tuning };
		if (this.#tuning.bloom) this.stage.bloom.setResolutionScale(this.#tuning.bloom);
		this.stage.renderer.setPixelRatio(this.#tuning.pixelRatio);
		this.#applyGlare();
		this.#fit();
	}

	#adapt(ease: number) {
		const { camera } = this.stage;
		const viewed = this.#flight.active || this.#gaze || this.mode === 'intro' || this.mode === 'observe' ? camera.position : this.#rig.controls.target;
		const followed = (this.mode === 'overview' || this.mode === 'discovery') && !this.#flight.active && !this.#gaze && this.focused !== 'sun';
		this.#meter.adapt(viewed, ease, followed ? this.#solar.positionOf(this.focused)! : null, followed ? this.#solar.radiusOf(this.focused) : 0);
	}

	#applyGlare() {
		const high = this.quality === 'high';
		const observing = this.mode === 'observe';
		this.#solar.sun.corona = high && !observing && realism.value < 1;
		this.stage.setBloom(high && this.#tuning.bloom > 0, observing ? OBSERVE_BLOOM_STRENGTH : BLOOM_STRENGTH);
	}

	/**
	 * Compiles the hidden bodies and sky depth so a discovery never stalls:
	 * the first hidden-scene frame compiles bloom and output, the rest compiles async.
	 */
	async #compileHidden() {
		const flare = this.#flare.visible;
		const restoreShip = this.#dock.compileAll();
		const restoreSolar = this.#solar.showHidden();
		this.#flare.sprite.visible = true;
		this.#sky.showDepth(true);
		const { scene } = this.stage;
		scene.visible = false;
		this.stage.draw();
		scene.visible = true;
		await this.stage.compile();
		this.#flare.sprite.visible = flare;
		restoreShip();
		restoreSolar();
		this.#sky.showDepth();
	}

	#enterOverview() {
		this.#gaze = null;
		this.#orbit('earth');
		this.mode = 'overview';
	}

	#fit() {
		const { clientHeight, clientWidth } = this.#canvas;
		if (this.stage.resize(clientWidth, clientHeight)) this.#dock.fit(this.stage.camera, clientWidth, clientHeight);
	}

	#fitZoomRange() {
		const reach = this.#solar.reach();
		this.#rig.controls.maxDistance = this.#reach = reach * 1.8;
		/** Zoomed out on the farthest body, the camera sits up to `2.8 × reach` from the Sun, and the other side of the widest orbit is `reach` past it. */
		this.stage.camera.far = reach * 4 + SKY_DISTANCE;
		this.stage.camera.updateProjectionMatrix();
	}

	#flyHome() {
		this.#flyTo(() => this.#solar.overviewPosition(), () => this.#solar.earth.position, 50, 2.4, () => this.#enterOverview());
	}

	#flyTo(to: () => Vector3, look: () => Vector3, fov: number, duration: number, onEnd = () => {}) {
		this.#heading = null;
		this.#rig.release();
		this.#flight.start(this.stage.camera, to, look, fov, duration, onEnd, this.#pivot);
	}

	#frame = (now: number) => {
		const dt = this.stage.tick(now, this.#tuning.idleCap && this.mode === 'overview' && !this.#flight.active);
		if (dt === null) return;
		const start = performance.now();
		this.#simTime += dt * scenePace();
		this.#place();
		this.#sky.update(dt);

		const fadeGoal = this.orbits ? 1 : 0;
		if (orbitFade.value !== fadeGoal) {
			orbitFade.value = MathUtils.clamp(orbitFade.value + Math.sign(fadeGoal - orbitFade.value) * (dt / ORBIT_FADE), 0, 1);
			if (orbitFade.value === 0) this.#solar.showOrbits(false);
		}
		if (realism.value !== this.#realismGoal) {
			realism.value = MathUtils.clamp(realism.value + Math.sign(this.#realismGoal - realism.value) * dt * 2, 0, 1);
			this.#applyGlare();
		}

		if (this.#flight.active) {
			const warped = this.#observation.warpAt(this.#flight.step(dt, this.stage.camera));
			if (warped !== null) this.#simTime = warped;
			this.#flight.finish();
		} else if (this.#gaze) this.#look.apply(this.stage.camera, this.#observerPosition(), dt);
		else if (this.mode === 'overview' || this.mode === 'discovery') this.#updateOverview(dt);
		else if (this.mode === 'observe') this.#updateObserve(dt);
		this.#dock.shift(dt, this.#shipView, this.stage.camera, this.#canvas.clientWidth, this.#canvas.clientHeight);
		this.#adapt(1 - Math.exp(-dt * 3));
		if (this.#flare.visible && (this.mode !== 'overview' || !this.#flare.update(dt))) this.#hideFlare();
		this.#observation.grow(dt);

		this.#render();
		/** After the render, which brings the camera's matrices up to date for the projection. */
		const tracked = this.track.id === null ? null : this.#solar.positionOf(String(this.track.id));
		if (tracked) this.track.update(tracked, this.#solar.radiusOf(String(this.track.id)), this.stage.camera, this.#canvas.clientWidth, this.#canvas.clientHeight);
		this.charts.follow(dt, this.mode === 'overview' && !this.#flight.active);
		if (this.stage.measure(dt, this.mode !== 'intro') && this.quality === 'high') this.setQuality('low');
		perfTracker.track('canvas:cosmos', start);
	};

	#gazeAt(nebula: Nebula) {
		/** Set before the flight, so `#observerPosition` already stands on the side of the Earth facing it. */
		this.#gaze = nebula;
		const look = () => this.#observerPosition().addScaledVector(nebula.direction, 10);
		this.#flyTo(() => this.#observerPosition(), look, nebula.fov, 2.4, () => this.#lookAt(nebula));
	}

	#hideFlare() {
		this.#flare.hide();
		this.guestStar = cosmosManager.guestStarShown = false;
	}

	#hideSignal() {
		this.#observation.hide();
		this.faint = false;
	}

	#lookAt(nebula: Nebula) {
		this.#gaze = nebula;
		this.focused = nebula.object.id;
		this.#look.yaw = Math.atan2(nebula.direction.x, nebula.direction.z);
		this.#look.pitch = Math.asin(nebula.direction.y);
		this.#look.fovGoal = nebula.fov;
		this.#sharpen();
	}

	/** Just above the Earth's side facing the target, so the globe never hides it. Never under the Earth: a southern target is seen from the equator, looking down. */
	#observerPosition() {
		const earth = this.#solar.earth.position;
		const aimed = this.#observation.target ?? this.#gaze;
		const facing = aimed ? toward(aimed, earth, this.#observer) : this.#observer.crossVectors(UP, earth).normalize();
		if (facing.y < 0) facing.setY(0).normalize();
		return facing.multiplyScalar(EARTH_RADIUS * 1.7).addScaledVector(UP, 0.4).add(earth);
	}

	#onPointerDown = (event: PointerEvent) => {
		/** A touch pinch goes through OrbitControls, a pending wheel goal would fight it. */
		this.#rig.stopZoom();
		this.stage.input(event.timeStamp);
		this.charts.set(null);
		if (this.mode !== 'observe') this.#press = { x: event.clientX, y: event.clientY };
		if (this.mode === 'observe' || this.#gaze) this.#look.press(event);
		else if (event.pointerType === 'touch') this.#rig.touch(event);
	};

	#onPointerMove = (event: PointerEvent) => {
		if (event.buttons) this.stage.input(event.timeStamp);
		if (event.pointerType === 'mouse' && !event.buttons) {
			const pointing = this.mode === 'overview' && !this.#flight.active && event.target === this.#canvas;
			const rect = this.#canvas.getBoundingClientRect();
			const onShip = pointing && this.#dock.at(this.stage.camera, rect, event.clientX, event.clientY);
			const hovered = pointing && !onShip ? this.#solar.objectAt(rect, event.clientX, event.clientY) : null;
			if (hovered !== this.hovered) this.hovered = hovered;
			if (onShip !== this.shipHovered) this.shipHovered = onShip;
			if (pointing && !onShip && !hovered) this.charts.show(event.clientX, event.clientY, CHART_PICK_RADIUS.mouse, Infinity, rect);
			else this.charts.set(null);
		}
		const pulled = this.#rig.pinch(event);
		if (pulled !== null) this.#pullOut(pulled, event.timeStamp);
		if (this.mode === 'observe' || this.#gaze) this.#look.drag(event, this.stage.camera, this.#canvas.clientHeight, this.#gaze ? GAZE_FOV_RANGE : FOV_RANGE);
	};

	#onPointerUp = (event: PointerEvent) => {
		this.#look.lift(event.pointerId);
		this.#rig.lift(event.pointerId);
		const press = this.#press;
		this.#press = null;
		if (!press || this.#flight.active || this.mode !== 'overview' || Math.hypot(event.clientX - press.x, event.clientY - press.y) >= 6) return;
		const start = performance.now();
		const rect = this.#canvas.getBoundingClientRect();
		if (this.#flare.visible && this.#flare.at(this.stage.camera, rect, event.clientX, event.clientY)) {
			this.#hideFlare();
			this.#callbacks.onGuestStar(event.clientX, event.clientY);
		} else if (this.#dock.at(this.stage.camera, rect, event.clientX, event.clientY)) this.#callbacks.onShip();
		else {
			const id = this.#solar.objectAt(rect, event.clientX, event.clientY);
			/** The first tap flies to an object and opens its panel, later taps are clicks. In the ship view `focused` is the Earth, so tapping it flies back. */
			if (id) {
				if (id !== this.focused || this.#shipView) this.focus(id);
				else if (this.selected !== id) this.selected = id;
				else if (CLICKABLE.has(id)) this.#callbacks.onClick(id, event.clientX, event.clientY);
			} else if (event.pointerType !== 'mouse') this.charts.show(event.clientX, event.clientY, CHART_PICK_RADIUS.touch, CHART_LABEL_SECONDS, rect);
		}
		perfTracker.track('input:cosmos-tap', start);
	};

	#onVisibility = () => {
		if (!this.#held) this.stage.run(!document.hidden && !this.#paused && !this.#covered);
	};

	/** Registered on the capture phase so it stops OrbitControls' own wheel handler, which jumps a whole step per notch. */
	#onWheel = (event: WheelEvent) => {
		event.preventDefault();
		event.stopImmediatePropagation();
		this.stage.input(event.timeStamp);
		const factor = Math.exp(event.deltaY * 0.0008);
		if (this.mode === 'observe' || this.#gaze) this.#look.zoom(factor, this.#gaze ? GAZE_FOV_RANGE : FOV_RANGE);
		if (this.mode !== 'overview' || this.#gaze) return;
		this.#pullOut(this.#rig.wheel(factor), event.timeStamp);
	};

	#pullOut(amount: number, time: number) {
		if (this.#paused || this.mode !== 'overview' || this.#gaze || this.#shipView || this.#flight.active) return;
		if (this.#rig.pull.add(amount, time)) this.#callbacks.onZoomOut();
	}

	#orbit(id: string) {
		const position = this.#solar.positionOf(id)!;
		this.focused = id;
		this.#shipView = false;
		this.#rig.hold(position, this.#solar.radiusOf(id) * 1.6, this.#reach);
		this.#sharpen();
	}

	#playIntro() {
		this.#gaze = null;
		const { earth } = this.#solar;
		const away = this.#solar.overviewPosition().sub(earth.position).normalize();
		this.stage.camera.position.copy(earth.position).addScaledVector(away, EARTH_RADIUS * 1.35);
		this.stage.camera.fov = 30;
		this.stage.camera.lookAt(earth.position);
		this.mode = 'intro';
		this.#flyTo(() => this.#solar.overviewPosition(), () => earth.position, 50, 4.5, () => this.#enterOverview());
	}

	#place() {
		this.#solar.place(this.#simTime);
		if (this.#dock.visible) this.#dock.place(this.#solar.earth.position);
	}

	#render() {
		/** After the camera moved, a frame behind they slid against the planets on every zoom step. */
		this.#sky.follow(this.stage.camera, this.#canvas.clientHeight, this.mode === 'observe');
		this.#solar.markers.update(this.stage.camera, this.#canvas.clientHeight, this.mode === 'observe');
		this.stage.camera.updateMatrixWorld();
		if (this.#flare.visible) this.#flare.fit(this.stage.camera, this.#canvas.clientHeight);
		this.stage.render(this.#solar.sun, this.#canvas.clientHeight, this.#tuning.bloomEvery);
	}

	#sharpen() {
		this.#maps.show(this.quality === 'high' && BODY_LOOKS[this.focused]?.surface ? this.focused : null);
	}

	#snapshot() {
		const restoreSolar = this.#solar.snapshot();
		const restoreCamera = saveCamera(this.stage.camera);
		const [quality, simTime, tuning] = [this.quality, this.#simTime, this.#tuning];
		return () => {
			restoreSolar();
			restoreCamera();
			this.#simTime = simTime;
			this.#place();
			this.setQuality(quality);
			this.tune(tuning);
		};
	}

	#stage(scenario: BenchScenario) {
		this.#solar.stageAll();
		this.#simTime = BENCH_TIME;
		this.#place();
		frameBenchView(scenario, this.stage.camera, this.#solar, () => this.#observerPosition());
	}

	#startDiscovery(target: Target) {
		this.#hideSignal();
		/** `#gaze` keeps the eyepiece on the star while its card is up, no flight and nothing condenses. */
		if (target instanceof ChartStar) {
			this.#gaze = target;
			this.revealed = target.star.id;
			this.mode = 'discovery';
			this.#applyGlare();
			this.#callbacks.onChart(target.star.id);
			return;
		}
		const { id } = target.object;
		this.#observation.condense(target);
		if (!(target instanceof Nebula)) this.#fitZoomRange();
		this.revealed = id;
		this.mode = 'discovery';
		this.#applyGlare();
		this.#callbacks.onDiscover(id);
		if (target instanceof Nebula) this.#gazeAt(target);
		else this.#flyTo(() => this.#solar.viewpoint(id), () => target.group.position, 50, 3.2, () => this.#orbit(id));
	}

	#updateObserve(dt: number) {
		const target = this.#observation.target;
		if (!target) return;
		const faint = this.#observation.update(target, dt);
		if (faint !== this.faint) this.faint = faint;
		if (this.#observation.done) this.#startDiscovery(target);
	}

	#updateOverview(dt: number) {
		const focus = this.#shipView ? this.#dock.centre : this.#solar.positionOf(this.focused)!;
		this.#rig.follow(focus, dt);
		if (this.#shipView) this.#dock.keepAboveEarth(this.stage.camera);
	}
}
