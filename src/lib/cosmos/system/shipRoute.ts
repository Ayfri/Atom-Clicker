import { uniform } from 'three/tsl';
import { BufferGeometry, Float32BufferAttribute, Line, LineDashedNodeMaterial, MathUtils, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { WORKSHOP } from '#helpers/cosmosFx.js';
import type { GalaxyTrip } from '#lib/types/game.js';
import type { BodyLook } from '../bodies.js';
import { ORIGIN, UP } from '../space.js';
import { previewSprite } from '../sprites.js';
import { SHIP_LENGTH, type Starship } from '../starship.js';
import { PATH_POINTS, ShipPath } from './shipPath.js';

/** A dash and a gap are a sixtieth of the trip's arc when the ship leaves. */
const DASHES = 60;
/** The game stamps a trip with its 1 s tick: a trip first seen less than this old left just now, wherever the clock says. */
const TICK_MS = 1000;
const TO_STAR = new Vector3();
const TURN_SECONDS = 0.5;

export interface RouteWorld {
	/** The body a trip circles: the planet two bodies share, null for the star. */
	centerOf: (from: number, to: number) => number | null;
	looks: readonly Pick<BodyLook, 'pole' | 'radius'>[];
	positionAt: (index: number, time: number, out: Vector3) => Vector3;
	positionOf: (index: number | null) => Vector3;
}

/** The wall clock trips run on (ms), the seconds since the last frame (0 outside a frame), the scene clock (s) the bodies orbit on, and the scene seconds per real second. */
export interface RouteClock {
	dt: number;
	now: number;
	rate: number;
	scene: number;
}

/** Where the ship waits by a body: toward the star, two radii out and a little above. */
export function parkingSpot(position: Vector3, radius: number, out: Vector3) {
	const reach = Math.max(radius * 2, SHIP_LENGTH * 1.5);
	return out.copy(position).addScaledVector(TO_STAR.copy(position).negate().normalize(), reach).addScaledVector(UP, reach * 0.35);
}

/**
 * The ship parked by a body or flying a trip, with the dashed line of what is left of the trip. A trip is a transfer arc around the star
 * (the planet, between two bodies of the same one): it leaves where the departure body's parking spot was at departure and meets the
 * destination where its parking spot will be at arrival, the bodies keep orbiting meanwhile. Around a planet the arc rides with it.
 */
export class ShipRoute {
	/** Follows the Orbits view setting: the dashed route is an orbit-like guide. */
	dashed = true;
	readonly line: Line<BufferGeometry, LineDashedNodeMaterial>;
	readonly preview = previewSprite(WORKSHOP);

	readonly #dash = uniform(1);
	readonly #frame = { arrival: new Vector3(), back: new Vector3(), basis: new Matrix4(), center: new Vector3(), nose: new Vector3(), start: new Vector3(), target: new Quaternion(), up: new Vector3() };
	/**
	 * The trip being flown, by its `departedAt`, with the wall time and the scene time its arc leaves at. Frozen when the route first sees
	 * the trip, so a change of the scene's pace (a warp, the realistic lighting) only moves the arrival.
	 */
	readonly #leg = { at: -1, scene: 0, wall: 0 };
	readonly #path = new ShipPath();
	#placed = false;
	#spin = 0;

	constructor() {
		/** Rewritten each frame: `computeLineDistances` would allocate a new attribute every time. */
		const route = new BufferGeometry()
			.setAttribute('position', new Float32BufferAttribute(new Float32Array(PATH_POINTS * 3 + 3), 3))
			.setAttribute('lineDistance', new Float32BufferAttribute(new Float32Array(PATH_POINTS + 1), 1));
		const dashed = new LineDashedNodeMaterial({ color: WORKSHOP, depthWrite: false, opacity: 0.8, transparent: true });
		dashed.dashSizeNode = dashed.gapSizeNode = this.#dash;
		this.line = new Line(route, dashed);
		this.line.frustumCulled = false;
		this.line.visible = false;
	}

	/**
	 * Parks the ship by its body on the side facing the star, or flies it along the trip. The trip's time runs on the wall clock and its
	 * length is the game's, the arc only decides where the ship is (see `ShipPath`). A trip past its `arrivesAt` (the game lands it on its
	 * next tick) follows the spot the destination has now.
	 */
	place(ship: Pick<Starship, 'group'>, world: RouteWorld, shipBody: number, trip: GalaxyTrip | null, clock: RouteClock) {
		const { arrival, back, basis, center, nose, start, target, up } = this.#frame;
		const { now, rate, scene } = clock;
		const { position, quaternion } = ship.group;
		if (trip) {
			const around = world.centerOf(trip.from, trip.to);
			const first = this.#leg.at !== trip.departedAt;
			if (first) this.#anchor(trip, clock);
			const { scene: left, wall } = this.#leg;
			const arrives = scene + (Math.max(0, trip.arrivesAt - now) / 1000) * rate;
			this.#spotAt(world, trip.from, left, start);
			this.#spotAt(world, trip.to, arrives, arrival);
			if (around !== null) {
				start.sub(world.positionAt(around, left, center));
				arrival.sub(world.positionAt(around, arrives, center));
			}
			this.#path.lay(start, arrival, around === null ? UP : (world.looks[around].pole ?? UP), around === null ? ORIGIN : world.positionOf(around));
			this.#path.at(PATH_POINTS - 1, this.preview.position);
			if (first) this.#dash.value = this.#path.length() / DASHES;
			const progress = MathUtils.clamp((now - wall) / Math.max(1, trip.arrivesAt - wall), 0, 1);
			const index = this.#path.indexAt(progress);
			this.#path.at(index, position);
			this.#path.tangentAt(index, nose);
			this.#draw(position, index);
		} else {
			parkingSpot(world.positionOf(shipBody), world.looks[shipBody].radius, position);
			nose.crossVectors(UP, position).normalize();
		}
		this.preview.visible = trip !== null;
		this.line.visible = trip !== null && this.dashed;
		back.crossVectors(nose, UP).normalize();
		target.setFromRotationMatrix(basis.makeBasis(nose, up.crossVectors(back, nose), back));
		if (this.#placed) this.#turn(quaternion, target, clock.dt);
		else quaternion.copy(target);
		this.#placed = true;
	}

	/** Freezes where a trip leaves from: the moment the game stamped, or now for a trip that is just starting. */
	#anchor({ departedAt }: GalaxyTrip, { now, rate, scene }: RouteClock) {
		const leg = this.#leg;
		leg.at = departedAt;
		leg.wall = now - departedAt < TICK_MS ? now : departedAt;
		leg.scene = scene - ((now - leg.wall) / 1000) * rate;
	}

	/** Writes the path from the ship to the destination. The dash pattern counts from the destination, so the dashes stay put and the ship eats them. */
	#draw(ship: Vector3, index: number) {
		const { points } = this.#path;
		const geometry = this.line.geometry;
		const positions = geometry.getAttribute('position');
		const distances = geometry.getAttribute('lineDistance');
		const first = Math.min(Math.floor(index) + 1, PATH_POINTS - 1);
		const count = PATH_POINTS - first + 1;
		positions.setXYZ(0, ship.x, ship.y, ship.z);
		for (let i = 1; i < count; i++) positions.setXYZ(i, points[first + i - 1].x, points[first + i - 1].y, points[first + i - 1].z);
		let left = 0;
		distances.setX(count - 1, 0);
		for (let i = count - 2; i >= 1; i--) distances.setX(i, (left += points[first + i - 1].distanceTo(points[first + i])));
		distances.setX(0, left + ship.distanceTo(points[first]));
		positions.needsUpdate = distances.needsUpdate = true;
		geometry.setDrawRange(0, count);
	}

	#spotAt(world: RouteWorld, index: number, time: number, out: Vector3) {
		return parkingSpot(world.positionAt(index, time, out), world.looks[index].radius, out);
	}

	/** A critically damped spring on the angle left (Unity's `SmoothDamp`): unlike an exponential ease, which starts at top speed and read as a jerk, it also eases in where the heading jumps. */
	#turn(quaternion: Quaternion, target: Quaternion, dt: number) {
		const left = quaternion.angleTo(target);
		if (dt <= 0 || left < 1e-6) return;
		const omega = 2 / TURN_SECONDS;
		const x = omega * dt;
		const decay = 1 / (1 + x + 0.48 * x ** 2 + 0.235 * x ** 3);
		const push = (this.#spin + omega * left) * dt;
		this.#spin = (this.#spin - omega * push) * decay;
		quaternion.slerp(target, MathUtils.clamp(1 - ((left + push) * decay) / left, 0, 1));
	}
}
