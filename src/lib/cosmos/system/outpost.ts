import { BoxGeometry, CylinderGeometry, Group, MathUtils, SphereGeometry, TorusGeometry, Vector3 } from 'three/webgpu';
import { createRandom } from '#helpers/random.js';
import { accented, Buildable } from '../buildable.js';
import { TURN, UP } from '../space.js';

const QUARTER_TURN = Math.PI / 2;
/** The base stands within this many degrees of a body's equator, so it is never in the polar glare of the star. */
const SITE_LATITUDE = 35;

/**
 * Where the base of a colony stands on its world, as a unit vector out of the world's center. It comes from a stream of the body's seed
 * apart from the surface's and the orbit's, so the same colony always stands in the same place.
 */
export const siteOf = (seed: number) => {
	const random = createRandom(seed + 2);
	const latitude = MathUtils.degToRad((random() * 2 - 1) * SITE_LATITUDE);
	const longitude = random() * TURN;
	return new Vector3(Math.cos(latitude) * Math.cos(longitude), Math.sin(latitude), Math.cos(latitude) * Math.sin(longitude));
};

/** The look of the paint: outposts are another model than the ship, so none of them reads the ship's occlusion volume. */
const paint = (base: string, accent: string) => ({ accent, base, gloss: 0.3, occlusion: false }) as const;

/**
 * The orbital station of a colony, about as long as the ship: a hub with a ring around it and two solar panels. It builds along its axis
 * like the ship's parts, from a cyan wireframe to metal.
 */
export class Station {
	readonly group = new Group();
	readonly part: Buildable;

	constructor() {
		const spokes = [0, 1, 2, 3].map(i => new BoxGeometry(0.012, 0.16, 0.012).translate(0, 0.14, 0).rotateX(i * QUARTER_TURN));
		this.part = new Buildable(
			[
				new CylinderGeometry(0.06, 0.06, 0.5, 16).rotateZ(-QUARTER_TURN),
				new TorusGeometry(0.22, 0.02, 8, 32).rotateY(QUARTER_TURN),
				...spokes,
				new CylinderGeometry(0.008, 0.008, 0.78, 6).rotateX(QUARTER_TURN).translate(0.18, 0, 0),
				...[1, -1].map(side => accented(new BoxGeometry(0.1, 0.008, 0.26).translate(0.18, 0, side * 0.26))),
			],
			'x',
			paint('#e8ebef', '#3d4860'),
		);
		this.group.add(this.part.group);
	}

	set(fraction: number) {
		this.part.set(fraction);
	}
}

/**
 * The surface base of a colony, in units of its world's radius: a landing pad, a habitat dome with a module and a comms mast. It is a
 * child of the world's mesh, so it turns with the surface.
 */
export class Base {
	readonly group = new Group();
	readonly parts: Record<'habitat' | 'mast' | 'pad', Buildable>;

	constructor() {
		this.parts = {
			habitat: new Buildable(
				[new SphereGeometry(0.009, 16, 6, 0, Math.PI * 2, 0, QUARTER_TURN).translate(-0.004, 0.002, 0), accented(new BoxGeometry(0.014, 0.005, 0.007).translate(0.012, 0.0045, 0))],
				'x',
				paint('#eceff2', '#8c95a4'),
			),
			mast: new Buildable(
				[
					new CylinderGeometry(0.0007, 0.0007, 0.022, 6).translate(-0.013, 0.013, 0.01),
					accented(new SphereGeometry(0.0045, 8, 4, 0, Math.PI * 2, 0, QUARTER_TURN).rotateZ(0.5).translate(-0.013, 0.025, 0.01)),
				],
				'y',
				paint('#b6bcc5', '#f1f3f5'),
			),
			/** A disc a few thousandths thick: it fills across its diameter, a sweep along its height would show nothing until the end. */
			pad: new Buildable([new CylinderGeometry(0.02, 0.02, 0.002, 24).translate(0, 0.001, 0)], 'x', paint('#9aa1ab', '#5d6470')),
		};
		this.group.add(this.parts.pad.group, this.parts.habitat.group, this.parts.mast.group);
	}

	/** Stands the base on the surface at `normal` of a world of `radius`, pointing away from its center. */
	place(normal: Vector3, radius: number) {
		this.group.position.copy(normal).multiplyScalar(radius);
		this.group.quaternion.setFromUnitVectors(UP, normal);
		this.group.scale.setScalar(radius);
	}

	/** Build share of the pad, the habitat and the mast, in that order. */
	set([pad, habitat, mast]: readonly [number, number, number]) {
		this.parts.pad.set(pad);
		this.parts.habitat.set(habitat);
		this.parts.mast.set(mast);
	}
}
