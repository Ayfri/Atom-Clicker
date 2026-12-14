import { attribute, color, min, oneMinus, smoothstep } from 'three/tsl';
import {
	AdditiveBlending,
	BufferGeometry,
	DoubleSide,
	Float32BufferAttribute,
	MathUtils,
	Mesh,
	MeshBasicNodeMaterial,
	type PerspectiveCamera,
	Vector3,
} from 'three/webgpu';

const SIGNAL = '#4a90e2';
/** Width on the screen, opacity and share of its length over which each end fades out. */
const PIXELS = 2.4;
const STRENGTH = 0.22;
const SOFTNESS = 0.35;
/** Where a bearing starts at the beginning of a turn, in shares of the beam's radius: the whole range a body can be at. */
export const NEAREST = 0.12;
const CORNERS = [
	[0, 0],
	[0, 1],
	[1, 0],
	[1, 1],
] as const;

export interface Extent {
	from: number;
	to: number;
}

/**
 * The stretch of a bearing that may hold a body, in scene units from the scan origin, `progress` (0 to 1) of the way from its detection to
 * its location: the whole range at first, then both ends ease in on `target` (the body's range when it is located) until the line is the
 * body.
 */
export function extentAt(out: Extent, progress: number, radius: number, target: number) {
	const closing = MathUtils.smoothstep(progress, 0, 1);
	out.from = MathUtils.lerp(NEAREST * radius, target, closing);
	out.to = MathUtils.lerp(radius, target, closing);
	return out;
}

/**
 * The bearings of the detected bodies as soft ribbons from the scan origin that keep a constant width on the screen, rewritten each frame
 * between `begin` and `end`.
 */
export class ScanTracks {
	readonly mesh: Mesh;

	#camera: PerspectiveCamera | null = null;
	#count = 0;
	readonly #geometry = new BufferGeometry();
	readonly #positions: Float32BufferAttribute;
	#scale = 0;
	readonly #side = new Vector3();
	readonly #view = new Vector3();

	constructor(capacity: number) {
		const tracks = [...Array(capacity).keys()];
		const indices = tracks.flatMap(track => [0, 1, 2, 1, 3, 2].map(corner => 4 * track + corner));
		const looks = tracks.flatMap(() => CORNERS.flat());
		this.#positions = new Float32BufferAttribute(new Float32Array(capacity * 12), 3);
		this.#geometry.setAttribute('position', this.#positions);
		this.#geometry.setAttribute('ribbon', new Float32BufferAttribute(looks, 2));
		this.#geometry.setIndex(indices);
		this.#geometry.setDrawRange(0, 0);
		const material = new MeshBasicNodeMaterial({ blending: AdditiveBlending, depthWrite: false, side: DoubleSide, transparent: true });
		const ribbon = attribute('ribbon', 'vec2');
		const ends = smoothstep(0, SOFTNESS, min(ribbon.x, oneMinus(ribbon.x)));
		const across = oneMinus(smoothstep(0, 1, ribbon.y.mul(2).sub(1).abs()));
		material.colorNode = color(SIGNAL).mul(2);
		material.opacityNode = ends.mul(across.mul(across)).mul(STRENGTH);
		this.mesh = new Mesh(this.#geometry, material);
		this.mesh.frustumCulled = false;
	}

	begin(camera: PerspectiveCamera, height: number) {
		this.#camera = camera;
		this.#count = 0;
		this.#scale = (2 * Math.tan(MathUtils.degToRad(camera.fov) / 2)) / height;
	}

	/** A track along the unit `direction` from `origin`, between the distances `from` and `to`. */
	add(origin: Vector3, direction: Vector3, { from, to }: Extent) {
		const [side, view] = [this.#side, this.#view];
		view.copy(origin).addScaledVector(direction, (from + to) / 2).sub(this.#camera!.position);
		side.crossVectors(direction, view).normalize().multiplyScalar((PIXELS * this.#scale * view.length()) / 2);
		for (const [corner, [along, across]] of CORNERS.entries()) {
			const reach = along === 0 ? from : to;
			const sign = across === 0 ? -1 : 1;
			this.#positions.setXYZ(4 * this.#count + corner, origin.x + direction.x * reach + side.x * sign, origin.y + direction.y * reach + side.y * sign, origin.z + direction.z * reach + side.z * sign);
		}
		this.#count++;
	}

	end() {
		this.#positions.needsUpdate = true;
		this.#geometry.setDrawRange(0, this.#count * 6);
	}
}
