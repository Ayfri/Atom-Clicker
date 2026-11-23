import { uniform } from 'three/tsl';
import { BufferGeometry, Float32BufferAttribute, Line, LineDashedNodeMaterial, MathUtils, Matrix4, Vector3 } from 'three/webgpu';
import { WORKSHOP } from '#helpers/cosmosFx.js';
import type { GalaxyTrip } from '#lib/types/game.js';
import type { Body, BodyLook, BodyObject } from '../bodies.js';
import { UP } from '../space.js';
import { SHIP_LENGTH, type Starship } from '../starship.js';

/** The ship parked by a body or sliding along a trip, with the dashed line of the trip behind it. */
export class ShipRoute {
	readonly line: Line<BufferGeometry, LineDashedNodeMaterial>;

	/** Length of a dash and of a gap of the trip line, a sixtieth of it. */
	readonly #dash = uniform(1);
	/** Scratch of `place`. */
	readonly #frame = { back: new Vector3(), basis: new Matrix4(), from: new Vector3(), nose: new Vector3(), to: new Vector3(), toStar: new Vector3(), up: new Vector3() };

	constructor() {
		/** Two points and the distance along the line, rewritten each frame: `computeLineDistances` would allocate a new attribute every time. */
		const route = new BufferGeometry()
			.setAttribute('position', new Float32BufferAttribute(new Float32Array(6), 3))
			.setAttribute('lineDistance', new Float32BufferAttribute(new Float32Array(2), 1));
		const dashed = new LineDashedNodeMaterial({ color: WORKSHOP, depthWrite: false, opacity: 0.8, transparent: true });
		dashed.dashSizeNode = dashed.gapSizeNode = this.#dash;
		this.line = new Line(route, dashed);
		this.line.frustumCulled = false;
		this.line.visible = false;
	}

	/** Parks the ship by its body on the side facing the star, or slides it along the trip with the dashed line behind it. */
	place(ship: Starship, bodies: readonly Body<BodyObject>[], looks: readonly BodyLook[], shipBody: number, trip: GalaxyTrip | null, looking: boolean) {
		const { back, basis, from, nose, to, up } = this.#frame;
		const { position, quaternion } = ship.group;
		if (trip) {
			const t = MathUtils.clamp((Date.now() - trip.departedAt) / Math.max(1, trip.arrivesAt - trip.departedAt), 0, 1);
			this.#parkedAt(bodies, looks, trip.from, from);
			this.#parkedAt(bodies, looks, trip.to, to);
			nose.copy(to).sub(from).normalize();
			position.lerpVectors(from, to, t);
			const distance = from.distanceTo(to);
			const route = this.line.geometry;
			route.getAttribute('position').setXYZ(0, from.x, from.y, from.z).setXYZ(1, to.x, to.y, to.z).needsUpdate = true;
			route.getAttribute('lineDistance').setX(1, distance).needsUpdate = true;
			this.#dash.value = distance / 60;
		} else {
			this.#parkedAt(bodies, looks, shipBody, position);
			nose.crossVectors(UP, position).normalize();
		}
		/** The ship waits by the colony world, which the sky looks out from: it would hang in front of the camera. */
		ship.group.visible = !looking;
		this.line.visible = trip !== null && !looking;
		back.crossVectors(nose, UP).normalize();
		quaternion.setFromRotationMatrix(basis.makeBasis(nose, up.crossVectors(back, nose), back));
	}

	/** Where the ship waits by a body: toward the star, two radii out and a little above. */
	#parkedAt(bodies: readonly Body<BodyObject>[], looks: readonly BodyLook[], index: number, out: Vector3) {
		const position = bodies[index].group.position;
		const reach = Math.max(looks[index].radius * 2, SHIP_LENGTH * 1.5);
		return out.copy(position).addScaledVector(this.#frame.toStar.copy(position).negate().normalize(), reach).addScaledVector(UP, reach * 0.35);
	}
}
