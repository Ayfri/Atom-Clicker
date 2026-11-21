import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { color, mix, oneMinus, positionLocal, smoothstep, uniform } from 'three/tsl';
import { type BufferGeometry, EdgesGeometry, Group, LineBasicNodeMaterial, LineSegments, MathUtils, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { diffuse, realism, sunFacing, sunlight, toon } from './shading.js';

const CYAN = '#8ff5ff';
const METAL = '#aab4c4';
/** Angle above which two faces make a drawn edge. Low enough to draw every facet of a round part: at 30 a cylinder is two loose rings, not a cage. Flat caps stay empty. */
const EDGE_ANGLE = 1;
/** Share of the part's length behind the build front that glows. */
const GLOW_SPAN = 0.08;
/** Keeps the front just outside the part at 0 and 1, where float rounding on a vertex exactly at the bound would cut it. */
const MARGIN = 1e-3;

const sunlit = mix(toon(sunFacing, 0).add(0.02), diffuse().mul(sunlight), realism);

/**
 * One part of a model with three states: a cyan wireframe (not built), solid metal (built), or metal up to a front moving along the
 * `axis` with the wireframe beyond it. The geometries are merged once, the build is a shader mask driven by `progress`.
 * @example const hull = new Buildable([cylinder, nose], 'x'); hull.set(0.5);
 */
export class Buildable {
	readonly edges: LineSegments<EdgesGeometry, LineBasicNodeMaterial>;
	readonly group = new Group();
	readonly mesh: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
	readonly progress = uniform(0);

	constructor(geometries: BufferGeometry[], axis: 'x' | 'y') {
		const merged = mergeGeometries(geometries);
		merged.computeBoundingBox();
		const { max, min } = merged.boundingBox!;
		const along = positionLocal[axis];
		const front = mix(min[axis] - MARGIN, max[axis] + MARGIN, this.progress);
		/** Zero at 0 and 1, where nothing is being built. */
		const building = smoothstep(0, 0.02, this.progress).mul(oneMinus(smoothstep(0.98, 1, this.progress)));
		const glow = oneMinus(smoothstep(0, (max[axis] - min[axis]) * GLOW_SPAN, front.sub(along))).mul(building);

		const metal = new MeshBasicNodeMaterial();
		metal.colorNode = mix(color(METAL).mul(sunlit), color(CYAN).mul(1.5), glow);
		metal.maskNode = along.lessThanEqual(front);
		const lines = new LineBasicNodeMaterial({ color: CYAN, depthWrite: false, opacity: 0.55, transparent: true });
		lines.maskNode = along.greaterThan(front);

		this.mesh = new Mesh(merged, metal);
		this.edges = new LineSegments(new EdgesGeometry(merged, EDGE_ANGLE), lines);
		this.group.add(this.mesh, this.edges);
		this.set(0);
	}

	set(fraction: number) {
		const built = MathUtils.clamp(fraction, 0, 1);
		this.progress.value = built;
		this.mesh.visible = built > 0;
		this.edges.visible = built < 1;
	}
}
