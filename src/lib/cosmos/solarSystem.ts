import { vec3 } from 'three/tsl';
import { type Node, type PerspectiveCamera, type Scene, type Texture, Vector3 } from 'three/webgpu';
import { COSMOS_OBJECTS } from '#data/cosmos.js';
import { Body, BODY_LOOKS, simClock } from './bodies.js';
import { Earth } from './earth.js';
import { OrbitLine } from './orbits.js';
import { hitSize, litSideView, PICK_RADIUS, type Rect, screenPoint } from './picking.js';
import type { Nebula } from './sky.js';
import { DEEP_SKY_DISTANCE, EARTH_ORBIT, EARTH_RADIUS, ORIGIN, SUN_RADIUS, UP } from './space.js';
import { PlanetMarkers } from './sprites.js';
import { Sun } from './sun.js';

interface SolarSystemOptions {
	albedo: (id: string) => Node<'vec3'>;
	camera: PerspectiveCamera;
	discovered: readonly string[];
	maps: ReadonlyMap<string, Texture>;
	/** The deep-sky objects of the sky, which sit in the same discovery list as the bodies. */
	nebulae: ReadonlyMap<string, Nebula>;
	scene: Scene;
	sinceJ2000: number;
}

/** Unit direction from `from` to a target (a nebula or a star lies the same way from anywhere), written into `out`. */
export function toward(target: Body | { readonly direction: Vector3 }, from: Vector3, out = new Vector3()) {
	return target instanceof Body ? out.copy(target.group.position).sub(from).normalize() : out.copy(target.direction);
}

/** The Sun, the Earth and every body of the discovery list around them, placed on the sky clock, with the picking and the views that need them. */
export class SolarSystem {
	readonly bodies = new Map<string, Body>();
	readonly earth: Earth;
	readonly markers: PlanetMarkers;
	readonly sun: Sun;

	readonly #camera: PerspectiveCamera;
	readonly #nebulae: ReadonlyMap<string, Nebula>;
	/** Screen projection of the object `objectAt` and `onScreen` are testing. */
	readonly #projected = new Vector3();
	/** Scratch of `viewpoint`, whose result only lives until the flight has read it. */
	readonly #sunward = new Vector3();
	readonly #view = new Vector3();

	constructor({ albedo, camera, discovered, maps, nebulae, scene, sinceJ2000 }: SolarSystemOptions) {
		this.#camera = camera;
		this.#nebulae = nebulae;
		this.earth = new Earth(albedo('earth'), albedo('earth_masks'), maps.get('clouds'), sinceJ2000);
		this.sun = new Sun(maps.get('sun') ?? null);
		scene.add(this.sun.group, this.earth.orbit, this.earth.group);
		/** In discovery order, so every parent is placed before the moons orbiting it. */
		for (const object of COSMOS_OBJECTS) {
			const look = BODY_LOOKS[object.id];
			if (!look) continue;
			const known = discovered.includes(object.id);
			const shown = known || (look.shownWith !== undefined && discovered.includes(look.shownWith));
			const body = new Body(object, look, BODY_LOOKS[object.orbits ?? 'sun'], known, shown, look.surface ? albedo(object.id) : vec3(0), sinceJ2000);
			this.bodies.set(object.id, body);
			scene.add(body.group);
			if (body.orbit) scene.add(body.orbit);
		}
		this.markers = new PlanetMarkers([...this.bodies.values()].filter(body => body.around === 'sun' && body.orbit instanceof OrbitLine));
	}

	/** The bodies a discovery grows in alongside the object, which stay undiscovered. */
	companionsOf(id: string) {
		return [...this.bodies.values()].filter(other => other.look.shownWith === id && !other.group.visible);
	}

	/** Visible object under the pointer, the smallest one wins where they overlap so a planet stays clickable over its rings. */
	objectAt(rect: Rect, clientX: number, clientY: number): string | null {
		let best: { id: string; size: number } | null = null;
		for (const id of this.pickable()) {
			const size = hitSize(this.positionOf(id)!, this.radiusOf(id), PICK_RADIUS, this.#camera, rect, clientX, clientY, this.#projected);
			if (size >= 0 && (!best || size < best.size)) best = { id, size };
		}
		return best?.id ?? null;
	}

	/** The pickable objects inside the view, with their canvas position. */
	onScreen(width: number, height: number): { id: string; x: number; y: number }[] {
		return this.pickable().flatMap(id => {
			const point = screenPoint(this.positionOf(id)!, this.#camera, width, height, this.#projected);
			return point ? [{ id, ...point }] : [];
		});
	}

	overviewPosition() {
		const earth = this.earth.position;
		const away = earth.clone().normalize();
		const along = new Vector3().crossVectors(UP, away).normalize();
		/** Looks back toward the Sun, which sits ~25° off center behind a lit crescent Earth. */
		return along.multiplyScalar(7).addScaledVector(away, 14).addScaledVector(UP, 3.5).add(earth);
	}

	/** Discovered objects done condensing, undiscovered rings drawn with Saturn stay out of reach. */
	pickable() {
		const targets = [...this.bodies.values(), ...this.#nebulae.values()];
		return ['sun', 'earth', ...targets.filter(target => target.discovered && target.revealTime < 0).map(target => target.object.id)];
	}

	/** Places the Earth and every body at the sky clock `simTime`, which also drives the shaders' `simClock`. */
	place(simTime: number) {
		this.earth.place(simTime);
		for (const body of this.bodies.values()) {
			const { around } = body;
			const parent = around === 'sun' ? ORIGIN : around === 'earth' ? this.earth.position : this.bodies.get(around)!.group.position;
			body.place(parent, simTime);
		}
		simClock.value = simTime;
	}

	/** A nebula is where the sky draws it, centered on the camera. */
	positionOf(id: string): Vector3 | null {
		if (id === 'sun') return ORIGIN;
		if (id === 'earth') return this.earth.position;
		const nebula = this.#nebulae.get(id);
		if (nebula) return this.#camera.position.clone().addScaledVector(nebula.direction, DEEP_SKY_DISTANCE);
		return this.bodies.get(id)?.group.position ?? null;
	}

	radiusOf(id: string) {
		if (id === 'sun') return SUN_RADIUS;
		return (this.bodies.get(id)?.look ?? this.#nebulae.get(id))?.radius ?? EARTH_RADIUS;
	}

	/** The farthest the discovered bodies reach from the Sun. */
	reach() {
		return Math.max(
			EARTH_ORBIT,
			...[...this.bodies.values()].filter(body => body.discovered && body.around === 'sun').map(body => body.look.distance * (1 + (body.look.eccentricity ?? 0))),
		);
	}

	/** Shows every hidden body, orbit line and the Earth's beacon, and returns what hides them again. */
	showHidden() {
		const hidden = [...this.bodies.values()].filter(body => !body.group.visible);
		const orbits = [...this.bodies.values()].flatMap(body => (body.orbit && !body.orbit.visible ? [body.orbit] : []));
		const beacon = this.earth.beacon.visible;
		for (const object of [...hidden.map(body => body.group), ...orbits]) object.visible = true;
		this.earth.beacon.visible = true;
		return () => {
			for (const body of hidden) body.group.visible = false;
			for (const orbit of orbits) orbit.visible = false;
			this.earth.beacon.visible = beacon;
		};
	}

	/** Lines faded out are hidden too, so they cost no draw call. */
	showOrbits(lines: boolean) {
		this.earth.orbit.visible = lines;
		for (const body of this.bodies.values()) body.showOrbit(lines);
	}

	/** What `stageAll` changes, as a function that puts it all back. */
	snapshot() {
		const bodies = [...this.bodies.values()].map(body => ({ body, orbit: body.orbit?.visible ?? false, reveal: body.reveal.value, scale: body.mesh.scale.x, visible: body.group.visible }));
		const nebulae = [...this.#nebulae.values()].map(nebula => [nebula, nebula.reveal.value] as const);
		return () => {
			for (const { body, orbit, reveal, scale, visible } of bodies) {
				body.group.visible = visible;
				body.mesh.scale.setScalar(scale);
				body.reveal.value = reveal;
				if (body.orbit) body.orbit.visible = orbit;
			}
			for (const [nebula, reveal] of nebulae) nebula.reveal.value = reveal;
		};
	}

	/** Every body of the sky drawn, undiscovered ones included. */
	stageAll() {
		for (const body of this.bodies.values()) {
			body.group.visible = true;
			body.mesh.scale.setScalar(1);
			body.reveal.value = 1;
			if (body.orbit) body.orbit.visible = true;
		}
		for (const nebula of this.#nebulae.values()) nebula.reveal.value = 1;
	}

	/** Lit-side close-up, the Earth keeps its home view and the Sun is framed from the Earth's side. */
	viewpoint(id: string) {
		if (id === 'earth') return this.overviewPosition();
		const position = this.positionOf(id)!;
		const fromSun = this.#sunward.copy(id === 'sun' ? this.earth.position : position).normalize();
		return litSideView(position, id === 'sun' ? fromSun.negate() : fromSun, this.radiusOf(id), this.#view);
	}
}
