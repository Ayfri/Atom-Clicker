import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { attribute, fract, mix, sin, step, time, uniform } from 'three/tsl';
import { type BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshBasicNodeMaterial, OctahedronGeometry, Vector3 } from 'three/webgpu';

export interface Lamp {
	at: Vector3;
	/** Flashes instead of staying on. */
	blink?: true;
	color: string;
	/** The piece of the colony (0 to 2) whose completion lights it. */
	owner: number;
	/** Shines, pulsing, only while `Lamps.scanning` is on. */
	scan?: true;
	size: number;
}

/** Linear light of a lamp, over 1 so the bloom picks it up. */
const GLOW = 4;

/** The nav lights, beacons and pad lights of an outpost: one draw call of small octahedra, lit piece by piece on the GPU. */
export class Lamps {
	readonly lit = uniform(new Vector3());
	/** 1 while a scanner pass turns: the `scan` lamps are on. */
	readonly scanning = uniform(0);
	readonly mesh: Mesh<BufferGeometry, MeshBasicNodeMaterial>;

	constructor(lamps: readonly Lamp[]) {
		const octahedra = lamps.map(({ at, blink, color, owner, scan, size }) => {
			const geometry = new OctahedronGeometry(size).translate(at.x, at.y, at.z);
			const count = geometry.attributes.position.count;
			const glow = new Color(color).multiplyScalar(GLOW);
			const one = new Vector3().setComponent(owner, 1);
			return geometry
				.setAttribute('blink', new Float32BufferAttribute(new Float32Array(count).fill(blink ? 1 : 0), 1))
				.setAttribute('scan', new Float32BufferAttribute(new Float32Array(count).fill(scan ? 1 : 0), 1))
				.setAttribute('glow', new Float32BufferAttribute(Array.from({ length: count }, () => glow.toArray()).flat(), 3))
				.setAttribute('owner', new Float32BufferAttribute(Array.from({ length: count }, () => one.toArray()).flat(), 3));
		});
		const material = new MeshBasicNodeMaterial();
		/** The strobe is on for a tenth of every 1.25 s. */
		const scan = attribute('scan', 'float');
		material.colorNode = attribute('glow', 'vec3')
			.mul(mix(1, step(0.9, fract(time.mul(0.8))), attribute('blink', 'float')))
			.mul(mix(1, sin(time.mul(3)).mul(0.3).add(0.7), scan));
		material.maskNode = attribute('owner', 'vec3').dot(this.lit).greaterThan(0.5).and(mix(1, this.scanning, scan).greaterThan(0.5));
		this.mesh = new Mesh(mergeGeometries(octahedra), material);
		this.mesh.visible = false;
	}

	set(owner: number, on: boolean) {
		this.lit.value.setComponent(owner, on ? 1 : 0);
		this.mesh.visible = this.lit.value.lengthSq() > 0;
	}
}
