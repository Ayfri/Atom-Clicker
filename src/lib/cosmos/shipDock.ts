import { Matrix4, type Object3D, type PerspectiveCamera, type Scene, Vector3 } from 'three/webgpu';
import { PART_IDS } from '#data/starship.js';
import type { OrbitRig } from './orbitRig.js';
import { hitSize, type Rect, SHIP_PICK_RADIUS } from './picking.js';
import { EARTH_RADIUS, UP } from './space.js';
import { type ShipParts, Starship } from './starship.js';

/** Where the starship parks from the Earth's center: toward the Sun, along the Earth's orbit and above the ecliptic. */
const SPOT = { above: 2.05, side: -1.1, sunward: 1.2 };
/** Opening camera of the ship view from the ship's center, same axes. The player's orbit starts from there. */
const VIEW = { above: 0.17, side: 0.25, sunward: 2.85 };
/** The ship view orbits no closer than this many radii of the ship's bounding sphere, so the camera never ends up inside a part. */
const CLOSEST = 1.15;
/** The ship view zooms out to this many times its opening distance. */
const ZOOM_OUT = 1.3;
/** The camera stays this many Earth radii from the Earth's center in the ship view, atmosphere included. */
const EARTH_CLEARANCE = 1.12;
/**
 * What the shipyard sheet leaves free, in the same units as the screen: on a phone (under `breakpoint` px) the sheet fills the bottom
 * `phone` of the height and the HUD the top `hud`, on a wider screen it is a `column` px column on the left.
 */
const SHEET = { breakpoint: 768, column: 400, hud: 0.15, phone: 0.5 };
/** Where the nose points, same axes: across that view, a little up and toward the camera, so the ship is seen three-quarter. */
const HEADING = { above: 0.35, side: -0.8, sunward: 0.35 };

/** The starship parked by the Earth: its placement against the Sun, the ship view's camera rules and the shift clear of the shipyard sheet. */
export class ShipDock {
	/** The shipyard sheet is open, which on a wide screen is what moves the ship out of the screen's center. */
	sheet = false;

	/** Scratch of `keepAboveEarth`. */
	readonly #above = new Vector3();
	/**
	 * The ship's frame against the Sun, written by `place`. The ship view's flight and orbit aim at `centre`, the middle of the ship's
	 * bounding box, and keep their own viewpoint in `view`. `height` is the distance of `centre` from the Earth's center along `zenith`.
	 */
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
	/** Screen projection of the ship `at` is testing. */
	readonly #projected = new Vector3();
	readonly #scene: Scene;

	/** Built on the first `set`, hidden rather than dropped so its shaders stay compiled. */
	#ship: Starship | null = null;
	/** How far the picture is shifted clear of the shipyard sheet, 0 outside the ship view to 1 settled in it. */
	#shift = 0;

	constructor(scene: Scene) {
		this.#scene = scene;
	}

	/** The middle of the ship's bounding box, which the ship view's flight and orbit aim at. */
	get centre() {
		return this.#frame.centre;
	}

	get visible() {
		return this.#ship?.group.visible ?? false;
	}

	/** Whether a screen point is on the ship: within its bounding sphere as drawn, or within `SHIP_PICK_RADIUS` px of its center when it is tiny. */
	at(camera: PerspectiveCamera, rect: Rect, x: number, y: number) {
		const ship = this.#ship;
		if (!ship?.group.visible) return false;
		return hitSize(this.#frame.centre, ship.radius, SHIP_PICK_RADIUS, camera, rect, x, y, this.#projected) >= 0;
	}

	/**
	 * Shows every part of the ship for one frame of compiling: a part drawn as wireframe only has its metal hidden, which would otherwise
	 * compile on its first build. Culling is off for this frame alone, so the ship compiles wherever the camera looks. Returns what puts
	 * it all back.
	 */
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

	/**
	 * Shifts the picture with the projection, not the aim, so the camera keeps orbiting the middle of the ship while the ship sits in the
	 * part of the screen the shipyard sheet leaves free (see `SHEET`). Picking and the HUD projections read the same matrix.
	 */
	fit(camera: PerspectiveCamera, width: number, height: number) {
		const phone = innerWidth < SHEET.breakpoint;
		const x = phone ? 0 : -SHEET.column / 2;
		const y = phone ? height * (0.5 - (SHEET.hud + SHEET.phone) / 2) : 0;
		if (this.#shift) camera.setViewOffset(width, height, x * this.#shift, y * this.#shift, width, height);
		else camera.clearViewOffset();
		camera.updateProjectionMatrix();
	}

	/**
	 * Hands the camera to the orbit controls around the middle of the ship, the scene's overview update then moves it along with the ship and
	 * keeps it out of the Earth. The zoom goes from just outside the ship to a little past the opening distance, the Earth's orbit restores its range.
	 */
	hold(rig: OrbitRig, camera: PerspectiveCamera) {
		const { centre } = this.#frame;
		rig.hold(centre, this.#ship!.radius * CLOSEST, camera.position.distanceTo(centre) * ZOOM_OUT);
	}

	/**
	 * Keeps the ship view's camera over the horizon plane at `EARTH_CLEARANCE` Earth radii, tangent to the Earth under the ship: the
	 * camera never ends up inside the Earth, nor on its far side with the globe hiding the ship. A camera below the plane slides along it at
	 * the same distance from the ship.
	 */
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

	/** Relative to the Sun's direction, not fixed in world space: the Earth goes around the Sun, so the ship keeps to its lit side. */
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

	/** Shows only the first `share` of the ship's parts in build order, `set` shows them all again. */
	reveal(share: number) {
		this.#ship?.reveal(share);
	}

	/** Shows the ship with the progress of each part, or hides it with `null`. A shown ship still needs `place`. */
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

	/**
	 * Eases the picture toward the free area of the screen in the ship view and back to the center once it is left. On a phone the free
	 * area is the upper part whatever covers the bottom (the sheet or the introduction's card), on a wide screen only the open sheet takes space.
	 * `width` and `height` are the canvas's size.
	 */
	shift(dt: number, shipView: boolean, camera: PerspectiveCamera, width: number, height: number) {
		const goal = shipView && (innerWidth < SHEET.breakpoint || this.sheet) ? 1 : 0;
		if (this.#shift === goal) return;
		this.#shift += (goal - this.#shift) * (1 - Math.exp(-dt * 3));
		if (Math.abs(goal - this.#shift) < 1e-3) this.#shift = goal;
		this.fit(camera, width, height);
	}

	/** The opening camera of the ship view, only valid until the flight has read it. */
	viewpoint() {
		const { centre, fromSun, side, view } = this.#frame;
		return view.copy(centre).addScaledVector(fromSun, -VIEW.sunward).addScaledVector(side, VIEW.side).addScaledVector(UP, VIEW.above);
	}
}
