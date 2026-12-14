/** Orbit math of the Cosmos scenes without Three.js, so the Worker and the audit place a body where the scene does (`bearingAt`). */

/** Seconds per turn, compressed so the system visibly moves without turning days into a blur. */
export const EARTH_YEAR = 720;
export const TURN = Math.PI * 2;

/** Recent on purpose: the seconds since it stay small enough for the orbits' angles to keep their precision. */
const SCENE_EPOCH = Date.UTC(2026, 0, 1);

/**
 * Keplerian elements, angles in radians, against the ecliptic around the Sun and the Earth and against the planet's equator around
 * the other planets.
 */
export interface Orbit {
	/** Real sidereal period in days, which carries `phase` from J2000 to today. Without it the scene starts on `phase`. */
	days?: number;
	/** Semi-major axis. */
	distance: number;
	eccentricity?: number;
	inclination?: number;
	/** Longitude of the ascending node, where the orbit climbs through its reference plane. */
	node?: number;
	/** Seconds per orbit. */
	period: number;
	/** Longitude of the closest point, counted along the reference plane to the node, then along the orbit. */
	perihelion?: number;
	/** Mean longitude at J2000. */
	phase: number;
}

export interface Settable<T> {
	set(x: number, y: number, z: number): T;
}

/** Scene clock at wall time `now` (ms) for a scene running at `rate` scene seconds per real one, so a reload finds bodies further along their orbits. */
export const sceneTime = (now: number, rate: number) => ((now - SCENE_EPOCH) / 1000) * rate;

export function orbitPoint<T>({ distance, eccentricity = 0, inclination = 0, node = 0, perihelion = 0 }: Orbit, anomaly: number, out: Settable<T>): T {
	const reach = (distance * (1 - eccentricity ** 2)) / (1 + eccentricity * Math.cos(anomaly));
	const fromNode = anomaly + perihelion - node;
	const [x, y] = [Math.cos(fromNode) * reach, Math.sin(fromNode) * reach * Math.cos(inclination)];
	return out.set(Math.cos(node) * x - Math.sin(node) * y, Math.sin(fromNode) * reach * Math.sin(inclination), -(Math.sin(node) * x + Math.cos(node) * y));
}

export const eccentricToTrue = (eccentricity: number, eccentric: number) =>
	2 * Math.atan2(Math.sqrt(1 + eccentricity) * Math.sin(eccentric / 2), Math.sqrt(1 - eccentricity) * Math.cos(eccentric / 2));

/** `value` brought into [0, `modulus`). */
export const wrap = (value: number, modulus: number) => ((value % modulus) + modulus) % modulus;

/** True anomaly at a mean longitude, Kepler's equation by Newton's method. Danby's starting guess converges where the mean anomaly stalls (Halley, 0.97). */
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
