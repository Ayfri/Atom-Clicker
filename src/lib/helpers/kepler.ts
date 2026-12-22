/** Orbit math of the Cosmos scenes without Three.js, so the Worker and the audit place a body where the scene does (`bearingAt`). */

/** Seconds per turn, compressed so the system visibly moves without turning days into a blur. */
export const EARTH_YEAR = 720;
export const TURN = Math.PI * 2;
/** Scene seconds per real second. The scanner reads the same clock (`bearingAt`), so its beam meets the worlds where they are drawn. */
export const SCENE_PACE = 0.75;

/** The scenes' scale, here so the layout of a generated system (`systemLayout.ts`) is computed without Three.js. */
export const EARTH_RADIUS = 1.6;
export const EARTH_ORBIT = 260;
export const SUN_RADIUS = 18.5;
/** Factor on the real distances of the Galilean moons, in Jupiter radii. */
export const JOVIAN_SPREAD = 0.41;

/** Recent on purpose: the seconds since it stay small enough for the orbits' angles to keep their precision. */
const SCENE_EPOCH = Date.UTC(2026, 0, 1);

/** Keplerian elements, angles in radians, against the ecliptic around the Sun and the Earth and against the planet's equator around the other planets. */
export interface Orbit {
	/** Real sidereal period in days, which carries `phase` from J2000 to today. Without it the scene starts on `phase`. */
	days?: number;
	/** Semi-major axis. */
	distance: number;
	eccentricity?: number;
	inclination?: number;
	/** Longitude of the ascending node. */
	node?: number;
	/** Seconds per orbit. */
	period: number;
	/** Longitude of the closest point, counted along the reference plane to the node, then along the orbit. */
	perihelion?: number;
	/** Mean longitude at J2000. */
	phase: number;
}

interface Settable<T> {
	set(x: number, y: number, z: number): T;
}

/** Scene clock at wall time `now` (ms) for a scene running at `rate` scene seconds per real one. */
export const sceneTime = (now: number, rate: number) => ((now - SCENE_EPOCH) / 1000) * rate;

export function orbitPoint<T>({ distance, eccentricity = 0, inclination = 0, node = 0, perihelion = 0 }: Orbit, anomaly: number, out: Settable<T>): T {
	const reach = (distance * (1 - eccentricity ** 2)) / (1 + eccentricity * Math.cos(anomaly));
	const fromNode = anomaly + perihelion - node;
	const [x, y] = [Math.cos(fromNode) * reach, Math.sin(fromNode) * reach * Math.cos(inclination)];
	return out.set(Math.cos(node) * x - Math.sin(node) * y, Math.sin(fromNode) * reach * Math.sin(inclination), -(Math.sin(node) * x + Math.cos(node) * y));
}

export const eccentricToTrue = (eccentricity: number, eccentric: number) =>
	2 * Math.atan2(Math.sqrt(1 + eccentricity) * Math.sin(eccentric / 2), Math.sqrt(1 - eccentricity) * Math.cos(eccentric / 2));

export const wrap = (value: number, modulus: number) => ((value % modulus) + modulus) % modulus;

/** True anomaly at a mean longitude, Kepler's equation by Newton's method from Danby's starting guess, which converges where the mean anomaly stalls (Halley, 0.97). */
export function trueAnomaly({ eccentricity = 0, perihelion = 0 }: Orbit, meanLongitude: number) {
	const mean = wrap(meanLongitude - perihelion + Math.PI, TURN) - Math.PI;
	if (!eccentricity) return mean;
	let eccentric = mean + 0.85 * eccentricity * Math.sign(Math.sin(mean));
	for (let i = 0; i < 8; i++) {
		const step = (eccentric - eccentricity * Math.sin(eccentric) - mean) / (1 - eccentricity * Math.cos(eccentric));
		eccentric -= step;
		if (Math.abs(step) < 1e-10) break;
	}
	return eccentricToTrue(eccentricity, eccentric);
}
