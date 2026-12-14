import { Matrix4, type Object3D, type PerspectiveCamera, type Scene, Vector3 } from 'three/webgpu';
import { PART_IDS } from '#data/starship.js';
import type { OrbitRig } from './orbitRig.js';
import { hitSize, type Rect, SHIP_PICK_RADIUS } from './picking.js';
import { EARTH_RADIUS, UP } from './space.js';
import { type ShipParts, Starship } from './starship.js';

/** Where the starship parks from the Earth's center: toward the Sun, along the Earth's orbit and above the ecliptic. */
const SPOT = { above: 2.05, side: -1.1, sunward: 1.2 };
/** Opening camera of the ship view from the ship's center, same axes. */
const VIEW = { above: 0.17, side: 0.25, sunward: 2.85 };
/** Closest the ship view orbits, in radii of the ship's bounding sphere, so the camera never ends up inside a part. */
const CLOSEST = 1.15;
/** Farthest zoom of the ship view, in opening distances. */
const ZOOM_OUT = 1.3;
/** Earth radii the ship view's camera keeps from the Earth's center, atmosphere included. */
const EARTH_CLEARANCE = 1.12;
/** Screen the shipyard sheet takes: on a phone (under `breakpoint` px) the bottom `phone` of the height (the HUD the top `hud`), else a `column` px column on the left. */
const SHEET = { breakpoint: 768, column: 400, hud: 0.15, phone: 0.5 };
/** Where the nose points, same axes, so the ship is seen three-quarter. */
const HEADING = { above: 0.35, side: -0.8, sunward: 0.35 };

/** The starship parked by the Earth: its placement, the ship view's camera rules and the shift clear of the shipyard sheet. */
export class ShipDock {
	/** The shipyard sheet is open: on a wide screen the ship moves out of the screen's center. */
	sheet = false;

	readonly #above = new Vector3();
	/** Written by `place`. `centre` is the middle of the ship's bounding box, which the ship view aims at, `height` its distance from the Earth's center along `zenith`. */
	readonly #frame = {
		back: new Vector3(),
		basis: new Matrix4(),
		centre: new Vector3(),
		fromSun: new Vector3(),
		height: 0,
		nose: new Vector3(),
		side: new Vector3(),
		up: new Vector3(),
		view: new Vector3(),
		zenith: new Vector3(),
	};
	readonly #projected = new Vector3();
	readonly #scene: Scene;

	/** Built on the first `set`, hidden rather than dropped so its shaders stay compiled. */
	#ship: Starship | null = null;
	/** 0 outside the ship view to 1 settled in it. */
	#shift = 0;

	constructor(scene: Scene) {
		this.#scene = scene;
	}

	get centre() {
		return this.#frame.centre;
	}

	get visible() {
		return this.#ship?.group.visible ?? false;
	}

	/** Whether a screen point is within the ship's bounding sphere as drawn, or `SHIP_PICK_RADIUS` px of its center when tiny. */
	at(camera: PerspectiveCamera, rect: Rect, x: number, y: number) {
		const ship = this.#ship;
		if (!ship?.group.visible) return false;
		return hitSize(this.#frame.centre, ship.radius, SHIP_PICK_RADIUS, camera, rect, x, y, this.#projected) >= 0;
	}

	/** Shows every part, culling off, for one frame of compiling (a wireframe part's metal would otherwise compile on its first build). Returns what puts it back. */
	compileAll() {
		const unseen: Object3D[] = [];
		this.#ship?.group.traverse(object => {
			if (!object.visible) unseen.push(object);
			object.visible = true;
			object.frustumCulled = false;
		});
		return () => {
			this.#ship?.group.traverse(object => (object.frustumCulled = true));
			for (const object of unseen) object.visible = false;
		};
	}

	/** Shifts the picture with the projection, not the aim, so the camera keeps orbiting the ship while it sits clear of the sheet (see `SHEET`). Picking reads the same matrix. */
	fit(camera: PerspectiveCamera, width: number, height: number) {
		const phone = innerWidth < SHEET.breakpoint;
		const x = phone ? 0 : -SHEET.column / 2;
		const y = phone ? height * (0.5 - (SHEET.hud + SHEET.phone) / 2) : 0;
		if (this.#shift) camera.setViewOffset(width, height, x * this.#shift, y * this.#shift, width, height);
		else camera.clearViewOffset();
		camera.updateProjectionMatrix();
	}

	/** Hands the camera to the orbit controls around the ship. */
	hold(rig: OrbitRig, camera: PerspectiveCamera) {
		const { centre } = this.#frame;
		rig.hold(centre, this.#ship!.radius * CLOSEST, camera.position.distanceTo(centre) * ZOOM_OUT);
	}

	/** Keeps the camera above the horizon plane tangent to the Earth under the ship, so it is never inside the globe or behind it. A camera below slides along the plane. */
	keepAboveEarth(camera: PerspectiveCamera) {
		const { centre, height, zenith } = this.#frame;
		const offset = this.#above.copy(camera.position).sub(centre);
		const floor = EARTH_RADIUS * EARTH_CLEARANCE - height;
		const along = offset.dot(zenith);
		const distance = offset.length();
		if (along >= floor || distance <= -floor) return;
		offset.addScaledVector(zenith, -along).setLength(Math.sqrt(distance * distance - floor * floor)).addScaledVector(zenith, floor);
		camera.position.copy(centre).add(offset);
		camera.lookAt(centre);
	}

	/** Relative to the Sun's direction, so the ship keeps to its lit side as the Earth goes around. */
	place(earth: Vector3) {
		const frame = this.#frame;
		const { back, basis, centre, fromSun, nose, side, up, zenith } = frame;
		const { position, quaternion } = this.#ship!.group;
		fromSun.copy(earth).normalize();
		side.crossVectors(UP, fromSun).normalize();
		position.copy(earth).addScaledVector(fromSun, -SPOT.sunward).addScaledVector(side, SPOT.side).addScaledVector(UP, SPOT.above);
		nose.copy(fromSun).multiplyScalar(-HEADING.sunward).addScaledVector(side, HEADING.side).addScaledVector(UP, HEADING.above).normalize();
		back.crossVectors(nose, UP).normalize();
		quaternion.setFromRotationMatrix(basis.makeBasis(nose, up.crossVectors(back, nose), back));
		centre.copy(this.#ship!.center).applyQuaternion(quaternion).add(position);
		zenith.copy(centre).sub(earth);
		frame.height = zenith.length();
		zenith.divideScalar(frame.height);
	}

	reveal(share: number) {
		this.#ship?.reveal(share);
	}

	/** `null` hides the ship. A shown ship still needs `place`. */
	set(parts: ShipParts | null) {
		if (!parts) {
			if (this.#ship) this.#ship.group.visible = false;
			return;
		}
		if (!this.#ship) {
			this.#ship = new Starship();
			this.#scene.add(this.#ship.group);
		}
		this.#ship.group.visible = true;
		this.#ship.reveal(1);
		for (const id of PART_IDS) this.#ship.parts[id].set(parts[id]);
	}

	/** Eases the picture toward the free screen area in the ship view: on a phone always the upper part (the sheet or intro card covers the bottom), on a wide screen only with the sheet open. */
	shift(dt: number, shipView: boolean, camera: PerspectiveCamera, width: number, height: number) {
		const goal = shipView && (innerWidth < SHEET.breakpoint || this.sheet) ? 1 : 0;
		if (this.#shift === goal) return;
		this.#shift += (goal - this.#shift) * (1 - Math.exp(-dt * 3));
		if (Math.abs(goal - this.#shift) < 1e-3) this.#shift = goal;
		this.fit(camera, width, height);
	}

	/** Only valid until the flight has read it. */
	viewpoint() {
		const { centre, fromSun, side, view } = this.#frame;
		return view.copy(centre).addScaledVector(fromSun, -VIEW.sunward).addScaledVector(side, VIEW.side).addScaledVector(UP, VIEW.above);
	}
}
