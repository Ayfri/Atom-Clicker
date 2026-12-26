import { bodyStudyCost, STUDY_MS } from '#data/cosmos.js';
import { CurrenciesTypes } from '#data/currencies.js';
import type { GeneratorType } from '#data/generators.js';
import { NEARBY_STARS, starDistance, STARS_BY_ID } from '#data/stars.js';
import {
	bestDrive,
	chartPrice,
	CHARTS_NEEDED,
	CHARTS_PART,
	COLONY_COLONISTS,
	COLONY_PIECE_MS,
	COLONY_PIECES,
	colonyPiecePrice,
	colonyWeight,
	crossingOf,
	deepScanReadyAt,
	DRIVE_IDS,
	type DriveId,
	DRIVES,
	firstCrossing,
	firstPassSurveyed,
	flightMs,
	frontier,
	hasGasGiant,
	HOP_MS,
	isBuilt,
	isDriveId,
	isPiece,
	isShieldId,
	isTime,
	measurableFrom,
	nextCrossing,
	PAID_PART_IDS,
	PAID_PARTS,
	type PaidPartId,
	PART_IDS,
	type PartId,
	passStart,
	SHIELD_HOLD_MS,
	SHIELD_IDS,
	type ShieldId,
	SHIELDS,
	SHIPYARD_ELEMENTS,
	STAR_CHART_TARGETS,
	survivableKinds,
	tripMs,
} from '#data/starship.js';
import { type GeneratedBody, type GeneratedSystem, generateSystem, passOf } from '#data/systems.js';
import { worldGenerator } from '#data/worldGenerators.js';
import { mul } from '#helpers/effects.js';
import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { periodicManager } from '#helpers/managers/PeriodicManager.svelte.js';
import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
import type { EffectSource, EffectStat, GalaxyColony, GalaxyColonyPiece, GalaxyFlight, GalaxyScan, GalaxyState, GalaxyTrip, Price } from '#lib/types/game.js';

/** Whether the sweep that hears the body has started: a load has no clock. */
const isOpen = ({ bodies }: GeneratedSystem, index: number, colony: GalaxyColony) =>
	Number.isInteger(index) && bodies[index] !== undefined && passStart(colony, passOf(bodies[index])) !== null;

/** A clock corrected backwards would freeze the countdown of a flight or trip at its whole duration, so it restarts at `now`. */
const restarted = <T extends { arrivesAt: number; departedAt: number }>(leg: T, now: number): T =>
	now < leg.departedAt ? { ...leg, arrivesAt: now + leg.arrivesAt - leg.departedAt, departedAt: now } : leg;

/** The validators below drop what a forged or future save can't hold. Flights and trips keep saved times, early surveys stay for the audit. */
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const knownShields = (ids: unknown): ShieldId[] => [...new Set(list(ids))].filter(isShieldId);
const knownDrives = (ids: unknown): DriveId[] => [...new Set(list(ids))].filter((id): id is DriveId => isDriveId(id) && DRIVES[id].price !== null);

const hasTimes = (leg: { arrivesAt: number; departedAt: number } | null | undefined): leg is { arrivesAt: number; departedAt: number } =>
	!!leg && isTime(leg.arrivesAt) && isTime(leg.departedAt) && leg.arrivesAt >= leg.departedAt;

const loadPieces = (pieces: unknown): GalaxyColonyPiece[] => {
	const kept: GalaxyColonyPiece[] = [];
	for (const piece of list(pieces) as (GalaxyColonyPiece | undefined)[]) {
		if (!isPiece(piece) || kept.length === COLONY_PIECES.length) break;
		kept.push({ at: piece.at, ms: piece.ms });
	}
	return kept;
};

const loadColonies = (colonies: unknown, stars: readonly string[]): GalaxyColony[] => {
	const kept: GalaxyColony[] = [];
	for (const colony of list(colonies) as GalaxyColony[]) {
		if (!isTime(colony?.at) || !stars.includes(colony.star) || kept.some(({ star }) => star === colony.star)) continue;
		const pieces = loadPieces(colony.pieces);
		const built = pieces.length === COLONY_PIECES.length;
		kept.push({
			at: colony.at,
			...(built && isTime(colony.deepScanAt) ? { deepScanAt: colony.deepScanAt } : {}),
			pieces,
			settled: colony.settled === true && built,
			star: colony.star,
		});
	}
	return kept;
};

const loadSurveyed = (surveyed: GalaxyState['surveyed'] | undefined, colonies: readonly GalaxyColony[]) =>
	Object.fromEntries(
		colonies.map(({ star }) => {
			const { bodies, colony } = generateSystem(STARS_BY_ID[star]);
			const indices = [...new Set(list(surveyed?.[star]))].filter((index): index is number => typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < bodies.length);
			return [star, indices.includes(colony) ? indices : [colony, ...indices]];
		}),
	);

const loadStudies = (studies: GalaxyState['studies'] | undefined, bodies: readonly GeneratedBody[]) => {
	const ids = new Set(bodies.map(({ id }) => id));
	return Object.fromEntries(Object.entries(studies ?? {}).filter(([id, level]) => ids.has(id) && Number.isSafeInteger(level) && level > 0));
};

const loadParts = (parts: GalaxyState['parts'] | undefined) =>
	Object.fromEntries(
		PAID_PART_IDS.flatMap(id => {
			const paid = parts?.[id];
			return isTime(paid) && paid > 0 ? [[id, Math.min(paid, PAID_PARTS[id].price.amount)]] : [];
		}),
	);

/** Everything here is kept through every prestige. */
class GalaxyManager {
	/** The body the ship is at, or left while a trip is under way. Null is the colony world, Sol, or a flight. */
	body = $state<number | null>(null);
	/** The ship's own chart targets, then the stars measured from the map. */
	charts = $state.raw<string[]>([]);
	/** In founding order, one per star. A piece keeps its bought duration. `settled` flips with the Colonist payment, so it is paid once. */
	colonies = $state.raw<GalaxyColony[]>([]);
	/** Drives bought in the shipyard, Orion comes with the ship. */
	drives = $state.raw<DriveId[]>([]);
	flight = $state.raw<GalaxyFlight | null>(null);
	introSeen = $state(false);
	/** Never saved: the arrival toast and animation react to it, a load clears it. */
	landed = $state.raw<{ at: number; star: string } | null>(null);
	/** The star the ship is at, or the one it left while a flight is under way. */
	location = $state('sol');
	/** Amount of each paid part's price already poured, in the currency of that price. */
	parts = $state.raw<Partial<Record<PaidPartId, number>>>({});
	shields = $state.raw<ShieldId[]>([]);
	studies = $state.raw<Record<string, number>>({});
	/** The one body study being run, started at clock time `at`. Never saved: `getState` writes it as done, like the Cosmos does. */
	studying = $state.raw<{ at: number; id: string } | null>(null);
	sunFound = $state.raw<string[]>([]);
	/** Body indices surveyed at each colony star, in survey order, the colony world included. */
	surveyed = $state.raw<Record<string, number[]>>({});
	tested = $state.raw<ShieldId[]>([]);
	/** Share of the base time the speed-up upgrades leave, set by `GameManager.svelte.ts`. A running flight or piece keeps the time it started with. */
	timeFactor = $state.raw<(stat: 'colony_build_time' | 'flight_time') => number>(() => 1);
	trip = $state.raw<GalaxyTrip | null>(null);

	/** Counted in tick time like `radiationManager.ionizeHold`: offline progress never ticks, so time away adds nothing. Not saved. */
	#heldMs = $state(0);
	#testing = $state<ShieldId | undefined>(undefined);

	unlocked = $derived(SHIPYARD_ELEMENTS.every(z => periodicManager.identifiedSet.has(z)));

	progress = $derived.by(
		(): Record<PartId, number> =>
			Object.fromEntries(PART_IDS.map(id => [id, id === 'charts' ? this.shipCharts / CHARTS_NEEDED : (this.parts[id] ?? 0) / PAID_PARTS[id].price.amount])) as Record<PartId, number>,
	);

	shipReady = $derived(PART_IDS.every(id => this.progress[id] === 1));

	/** The ship's own chart targets measured, out of `CHARTS_NEEDED`. */
	shipCharts = $derived(STAR_CHART_TARGETS.filter(id => this.charts.includes(id)).length);

	nextChart = $derived(STAR_CHART_TARGETS.find(id => !this.charts.includes(id)) ?? null);

	drive = $derived(bestDrive(this.drives));

	/** Where stars are measured from: Sol and every settled colony. */
	observatories = $derived(['sol', ...this.colonies.flatMap(({ settled, star }) => (settled ? [star] : []))]);

	home = $derived(this.flight === null && this.location === 'sol');

	/** The body the ship is parked on without having surveyed it, null during a trip. Sending it away from there asks for a second press. */
	toSurvey = $derived(this.trip === null && this.body !== null && !this.surveyed[this.location]?.includes(this.body) ? this.body : null);

	/** The star whose system the Cosmos shows: the one the ship is parked at. During any flight the Cosmos shows the Solar System. */
	visiting = $derived(this.flight === null && this.location !== 'sol' ? this.location : null);

	supportedKinds = $derived(survivableKinds(this.shields));

	frontier = $derived(frontier(this.charts, this.supportedKinds, this.drive.reach));

	reachable = $derived(this.reachableFrom(this.location));

	/** Systems the ship knows the way to: a flight to one of them takes `HOP_MS` whatever the distance. */
	homes = $derived(['sol', ...this.colonies.map(({ star }) => star)]);

	/** Colonies that are finished and paid, never saved. */
	systems = $derived(this.colonies.filter(({ settled }) => settled).length);

	currentSystem = $derived(this.location === 'sol' ? null : generateSystem(STARS_BY_ID[this.location]));

	surveyedBodies = $derived(Object.entries(this.surveyed).flatMap(([star, indices]): GeneratedBody[] => indices.map(index => generateSystem(STARS_BY_ID[star]).bodies[index])));

	/** How much a surveyed world counts: its study levels plus one, times its colony's `colonyWeight`. */
	#yield = (id: string) => (1 + this.level(id)) * this.weightOf(id);

	bodyStarlight = $derived(this.surveyedBodies.reduce((rate, body) => rate + body.starlight * this.#yield(body.id), 0));

	/** The boost each generator tier gets from the surveyed worlds that feed it. */
	generatorBoosts = $derived.by(() => {
		const sums = new Map<GeneratorType, number>();
		for (const body of this.surveyedBodies) {
			const feed = worldGenerator(body);
			if (feed) sums.set(feed.tier, (sums.get(feed.tier) ?? 0) + feed.amount * this.#yield(body.id));
		}
		return sums;
	});

	/** Worlds add up inside one `mul` per stat, because a hundred systems multiplied together would compound past any balance. */
	effectSources = $derived.by((): EffectSource[] => {
		const totals = new Map<EffectStat, number>();
		for (const { boost, id } of this.surveyedBodies) totals.set(boost.stat, (totals.get(boost.stat) ?? 0) + boost.amount * this.#yield(id));
		const tiers = [...this.generatorBoosts].map(([tier, sum]) => mul('generator', 1 + sum, tier));
		return [{ effects: [...[...totals].map(([stat, sum]) => mul(stat, 1 + sum)), ...tiers], id: 'galaxy_bodies', name: 'Surveyed worlds' }];
	});

	get heldMs() {
		return this.#heldMs;
	}

	get testing(): ShieldId | undefined {
		return this.#testing;
	}

	reachableFrom(star: string): string[] {
		return this.frontier.filter(id => this.homes.includes(id) || starDistance(star, id) <= this.drive.reach);
	}

	measurable(starId: string): boolean {
		return this.shipCharts === CHARTS_NEEDED && !this.charts.includes(starId) && measurableFrom(starId, this.observatories);
	}

	/** Whether a measure would open a new flight: a star of a kind the ship survives, measurable, within the drive's reach of a home. */
	get canWidenFrontier(): boolean {
		return NEARBY_STARS.some(({ id, kind }) => this.supportedKinds.includes(kind) && this.measurable(id) && this.homes.some(home => starDistance(home, id) <= this.drive.reach));
	}

	chartPrice(starId: string): number {
		return chartPrice(starId, this.observatories);
	}

	/** Measures a star from the nearest observatory, paid in Starlight. */
	measure(starId: string): boolean {
		const price = this.chartPrice(starId);
		if (!this.measurable(starId) || currenciesManager.getAmount(CurrenciesTypes.STARLIGHT) < price) return false;
		currenciesManager.remove(CurrenciesTypes.STARLIGHT, price);
		this.charts = [...this.charts, starId];
		return true;
	}

	/** Daedalus once a gas giant is surveyed. */
	canBuyDrive(id: DriveId): boolean {
		const { price } = DRIVES[id];
		return price !== null && !this.drives.includes(id) && hasGasGiant(this.surveyed) && currenciesManager.getAmount(CurrenciesTypes.COLONISTS) >= price;
	}

	buyDrive(id: DriveId): boolean {
		if (!this.canBuyDrive(id)) return false;
		currenciesManager.remove(CurrenciesTypes.COLONISTS, DRIVES[id].price!);
		this.drives = [...this.drives, id];
		return true;
	}

	level(bodyId: string): number {
		return this.studies[bodyId] ?? 0;
	}

	/** The `colonyWeight` of the colony a body (`star:index`) belongs to, by founding order. */
	weightOf(bodyId: string): number {
		const star = bodyId.slice(0, bodyId.lastIndexOf(':'));
		return colonyWeight(this.colonies.findIndex(colony => colony.star === star));
	}

	/** The price of the next piece of the colony at `star`, null when it has them all or there is none. */
	nextPiecePrice(star: string): Price | null {
		const index = this.colonies.findIndex(colony => colony.star === star);
		const built = this.colonies[index]?.pieces.length ?? COLONY_PIECES.length;
		return built < COLONY_PIECES.length ? colonyPiecePrice(index, built) : null;
	}

	study(bodyId: string, now: number): boolean {
		const body = this.surveyedBodies.find(({ id }) => id === bodyId);
		if (!body || this.studying !== null) return false;
		const cost = bodyStudyCost(body, this.level(bodyId));
		if (currenciesManager.getAmount(CurrenciesTypes.STARLIGHT) < cost) return false;
		currenciesManager.remove(CurrenciesTypes.STARLIGHT, cost);
		this.studying = { at: now, id: bodyId };
		return true;
	}

	/** Measures one of the ship's own chart targets, through the reticle. */
	chart(starId: string): boolean {
		if (this.progress[CHARTS_PART] < 1 || !STAR_CHART_TARGETS.includes(starId) || this.charts.includes(starId)) return false;
		this.charts = [...this.charts, starId];
		return true;
	}

	/** Pays up to `fraction` of the part's price, limited by what is left and by what is held. Returns the share of the price it paid. */
	pourPart(id: PaidPartId, fraction: number): number {
		const { elements, price } = PAID_PARTS[id];
		if (!this.unlocked || !elements.every(z => periodicManager.identifiedSet.has(z))) return 0;
		const paid = this.parts[id] ?? 0;
		const asked = fraction * price.amount;
		const left = price.amount - paid;
		const amount = Math.min(asked, left, currenciesManager.getAmount(price.currency));
		if (!(amount > 0)) return 0;
		currenciesManager.remove(price.currency, amount);
		/** A sum of floats can land an ulp off the price, so the paid total is pinned to it once the part is complete. */
		this.parts = { ...this.parts, [id]: amount === left ? price.amount : Math.min(price.amount, paid + amount) };
		/** `amount / price` can land an ulp under `fraction` and read as a short payment, so a fully paid ask returns `fraction` itself. */
		return amount === asked ? fraction : amount / price.amount;
	}

	/** The first shield of the test order not fitted. Prices grow along that order, so it is also the cheapest one left. */
	get nextShield(): ShieldId | undefined {
		return SHIELD_IDS.find(id => !this.shields.includes(id));
	}

	canBuyShield(id: ShieldId): boolean {
		const { colonists, element } = SHIELDS[id];
		return !this.shields.includes(id) && this.tested.includes(id) && periodicManager.identifiedSet.has(element) && currenciesManager.getAmount(CurrenciesTypes.COLONISTS) >= colonists;
	}

	buyShield(id: ShieldId): boolean {
		if (!this.canBuyShield(id)) return false;
		currenciesManager.remove(CurrenciesTypes.COLONISTS, SHIELDS[id].colonists);
		this.shields = [...this.shields, id];
		return true;
	}

	/** The drives and shields the player can buy right now, for the Starship button's dot and the toast that announces each. */
	get buyableUpgrades(): (DriveId | ShieldId)[] {
		return [...DRIVE_IDS.filter(id => this.canBuyDrive(id)), ...SHIELD_IDS.filter(id => this.canBuyShield(id))];
	}

	canLaunch(starId: string): boolean {
		return this.shipReady && this.flight === null && starId !== this.location && (starId === 'sol' || this.reachable.includes(starId));
	}

	flightTime(starId: string): number {
		return this.flightTimeFrom(this.location, starId);
	}

	flightTimeFrom(from: string, to: string): number {
		return flightMs(from, to, this.homes, this.timeFactor('flight_time'), this.drive);
	}

	/** What a piece bought now takes. */
	pieceTime(): number {
		return Math.round(COLONY_PIECE_MS * this.timeFactor('colony_build_time'));
	}

	/** The next stop toward the supported star without a colony the ship reaches first, directly or through a hop home. Null once every one has a colony. */
	nextLeg(): string | null {
		let best: { arrival: number; leg: string } | null = null;
		for (const star of this.frontier) {
			if (this.homes.includes(star)) continue;
			let arrival = this.reachable.includes(star) ? this.flightTime(star) : Infinity;
			let leg = star;
			for (const home of this.homes) {
				const viaHome = HOP_MS + this.flightTimeFrom(home, star);
				if (home !== this.location && viaHome < arrival && this.reachableFrom(home).includes(star)) {
					arrival = viaHome;
					leg = home;
				}
			}
			if (!best || arrival < best.arrival) best = { arrival, leg };
		}
		return best?.leg ?? null;
	}

	/** All pieces of the colony here are paid and every body is surveyed, the deep ones included: nothing is left to do in this system. */
	get systemDone(): boolean {
		const progress = this.systemProgress(this.location);
		return progress !== null && progress.pieces === COLONY_PIECES.length && progress.surveyed === progress.bodies;
	}

	/** What a launch would leave to do in this system, empty at Sol and once `systemDone`. Anything else asks for a second press. */
	get unfinished(): string {
		if (this.location === 'sol' || this.systemDone) return '';
		const progress = this.systemProgress(this.location);
		if (progress === null) return 'No colony founded here yet.';
		const left = progress.bodies - progress.surveyed;
		return left > 0 ? `${left} world${left > 1 ? 's' : ''} left to survey here.` : "The colony here isn't finished.";
	}

	launch(starId: string, now: number): boolean {
		if (!this.canLaunch(starId)) return false;
		this.flight = { arrivesAt: now + this.flightTime(starId), departedAt: now, from: this.location, to: starId };
		this.trip = null;
		this.body = null;
		return true;
	}

	foundColony(now: number): boolean {
		const system = this.currentSystem;
		if (system === null || this.flight !== null || this.colonyAt(this.location)) return false;
		this.colonies = [...this.colonies, { at: now, pieces: [], settled: false, star: this.location }];
		this.surveyed = { ...this.surveyed, [this.location]: [system.colony] };
		currenciesManager.add(CurrenciesTypes.COLONISTS, system.bodies[system.colony].colonists);
		return true;
	}

	buildPiece(now: number): boolean {
		const colony = this.colonyAt(this.location);
		if (!colony || this.flight !== null || colony.pieces.length === COLONY_PIECES.length) return false;
		const previous = colony.pieces.at(-1);
		if (previous && now < previous.at + previous.ms) return false;
		const price = this.nextPiecePrice(colony.star)!;
		if (currenciesManager.getAmount(price.currency) < price.amount) return false;
		currenciesManager.remove(price.currency, price.amount);
		this.colonies = this.colonies.map(entry => (entry === colony ? { ...entry, pieces: [...entry.pieces, { at: now, ms: this.pieceTime() }] } : entry));
		return true;
	}

	colonyBuilt(star: string, now: number): number {
		return this.colonyAt(star)?.pieces.filter(({ at, ms }) => at + ms <= now).length ?? 0;
	}

	/** Build share from 0 to 1 of every piece of the colony at `star`, in `COLONY_PIECES` order: 0 while unpaid. Clamped, a clock set back never leaves the range. */
	pieceFractions(star: string, now: number): number[] {
		const pieces = this.colonyAt(star)?.pieces ?? [];
		return COLONY_PIECES.map((_, index) => {
			const piece = pieces[index];
			return piece === undefined ? 0 : Math.min(Math.max((now - piece.at) / piece.ms, 0), 1);
		});
	}

	passStart(star: string, pass: 1 | 2): number | null {
		return passStart(this.colonyAt(star) ?? { pieces: [] }, pass);
	}

	/** The colony's Comms mast is ready, every body of the first pass is surveyed and the deep scan wasn't launched yet. */
	deepScanReady(star: string, now: number): boolean {
		const colony = this.colonyAt(star);
		if (!colony || colony.deepScanAt !== undefined) return false;
		const system = generateSystem(STARS_BY_ID[star]);
		const ready = deepScanReadyAt(system, colony.pieces);
		return ready !== null && now >= ready && firstPassSurveyed(system, this.surveyed[star] ?? []);
	}

	/** Launches the second pass at the colony the ship is parked at. */
	startDeepScan(now: number): boolean {
		const star = this.visiting;
		if (star === null || !this.deepScanReady(star, now)) return false;
		this.colonies = this.colonies.map(colony => (colony.star === star ? { ...colony, deepScanAt: now } : colony));
		return true;
	}

	detectedAt(star: string, index: number): number | null {
		return this.crossing(star, index, firstCrossing);
	}

	locatedAt(star: string, index: number): number | null {
		return this.crossing(star, index, nextCrossing);
	}

	/** Starts of the beams still turning: one stops once every body it hears is located. */
	beams(star: string, now: number): number[] {
		const { bodies, colony } = generateSystem(STARS_BY_ID[star]);
		return ([1, 2] as const).flatMap(pass => {
			const start = this.passStart(star, pass);
			if (start === null || now < start) return [];
			const last = Math.max(...bodies.flatMap(body => (body.index !== colony && passOf(body) === pass ? [this.locatedAt(star, body.index)!] : [])));
			return now < last ? [start] : [];
		});
	}

	/** Unsurveyed bodies the scanner found here: `detected` is a direction only, the ship can go once it is `located`. */
	signals(now: number): { detected: number[]; located: number[] } {
		const found: { detected: number[]; located: number[] } = { detected: [], located: [] };
		const system = this.currentSystem;
		if (system === null || this.flight !== null) return found;
		const done = this.surveyed[this.location] ?? [];
		for (const { index } of system.bodies) {
			const detected = this.detectedAt(this.location, index);
			if (done.includes(index) || detected === null || now < detected) continue;
			(now < this.locatedAt(this.location, index)! ? found.detected : found.located).push(index);
		}
		return found;
	}

	scan(now: number): GalaxyScan {
		const star = this.visiting;
		return {
			beams: star === null ? [] : this.beams(star, now),
			...this.signals(now),
			starts: star === null ? [null, null] : [this.passStart(star, 1), this.passStart(star, 2)],
		};
	}

	systemProgress(star: string) {
		const colony = this.colonyAt(star);
		if (!colony) return null;
		return { bodies: generateSystem(STARS_BY_ID[star]).bodies.length, pieces: colony.pieces.length, settled: colony.settled, surveyed: this.surveyed[star]?.length ?? 0 };
	}

	sendShip(bodyIndex: number, now: number): boolean {
		const system = this.currentSystem;
		if (system === null || this.trip !== null || this.flight !== null) return false;
		const from = this.body ?? system.colony;
		if (bodyIndex === from || !(this.surveyed[this.location]?.includes(bodyIndex) || this.signals(now).located.includes(bodyIndex))) return false;
		this.trip = { arrivesAt: now + tripMs(system, from, bodyIndex), departedAt: now, from, to: bodyIndex };
		return true;
	}

	/** The located signal with the shortest trip from the ship. */
	nearestSignal(now: number): number | null {
		const system = this.currentSystem;
		if (system === null) return null;
		const from = this.body ?? system.colony;
		return this.signals(now).located.sort((a, b) => tripMs(system, from, a) - tripMs(system, from, b))[0] ?? null;
	}

	findSun(star: string): boolean {
		if (this.visiting !== star || !this.colonyAt(star) || this.sunFound.includes(star)) return false;
		this.sunFound = [...this.sunFound, star];
		return true;
	}

	/** Surveys the body the ship stands on: pays its Colonists once and opens the bodies it reveals (a planet's moons, a belt's asteroids). */
	survey(bodyIndex: number): boolean {
		const body = this.currentSystem?.bodies[bodyIndex];
		const done = this.surveyed[this.location] ?? [];
		if (!body || this.trip !== null || this.body !== bodyIndex || done.includes(bodyIndex)) return false;
		this.surveyed = { ...this.surveyed, [this.location]: [...done, bodyIndex] };
		currenciesManager.add(CurrenciesTypes.COLONISTS, body.colonists);
		return true;
	}

	/** Lands the flight and trip once due (also after a closed game), then pays colonies. `deltaMs` is tick time, counted by the shield test. */
	tick(now: number, deltaMs = 0) {
		if (this.flight !== null) {
			const flight = restarted(this.flight, now);
			if (now < flight.arrivesAt) this.flight = flight;
			else {
				this.landed = { at: flight.arrivesAt, star: flight.to };
				this.location = flight.to;
				this.flight = null;
			}
		}
		if (this.trip !== null) {
			const trip = restarted(this.trip, now);
			if (now < trip.arrivesAt) this.trip = trip;
			else {
				this.body = trip.to === this.currentSystem?.colony ? null : trip.to;
				this.trip = null;
			}
		}
		if (this.studying !== null) {
			const { id } = this.studying;
			const at = Math.min(this.studying.at, now);
			if (now >= at + STUDY_MS) {
				this.studies = { ...this.studies, [id]: this.level(id) + 1 };
				this.studying = null;
			} else if (at !== this.studying.at) this.studying = { at, id };
		}
		this.testShield(deltaMs);
		if (this.colonies.some(({ at, deepScanAt, pieces }) => at > now || (deepScanAt ?? 0) > now || pieces.some(({ at }) => at > now))) {
			this.colonies = this.colonies.map(({ at, deepScanAt, pieces, ...colony }) => ({
				...colony,
				at: Math.min(at, now),
				...(deepScanAt === undefined ? {} : { deepScanAt: Math.min(deepScanAt, now) }),
				pieces: pieces.map(piece => (piece.at > now ? { ...piece, at: now } : piece)),
			}));
		}
		const finished = ({ pieces, settled }: GalaxyColony) => !settled && isBuilt(pieces, now);
		const count = this.colonies.filter(finished).length;
		if (count === 0) return;
		currenciesManager.add(CurrenciesTypes.COLONISTS, COLONY_COLONISTS * count);
		this.colonies = this.colonies.map(colony => (finished(colony) ? { ...colony, settled: true } : colony));
	}

	getState(): GalaxyState {
		const studies = this.studying ? { ...this.studies, [this.studying.id]: this.level(this.studying.id) + 1 } : this.studies;
		return {
			body: this.body,
			charts: this.charts,
			colonies: this.colonies,
			drives: this.drives,
			flight: this.flight,
			introSeen: this.introSeen,
			location: this.location,
			parts: this.parts,
			shields: this.shields,
			studies,
			sunFound: this.sunFound,
			surveyed: this.surveyed,
			tested: this.tested,
			trip: this.trip,
		};
	}

	/** Charts, shields and drives load first, the frontier depends on them. A load never lands or pays, and measured stars are kept for the audit. */
	loadState(state: GalaxyState) {
		this.charts = [...new Set(list(state.charts))].filter((id): id is string => typeof id === 'string' && id !== 'sol' && Object.hasOwn(STARS_BY_ID, id));
		this.drives = knownDrives(state.drives);
		this.shields = knownShields(state.shields);
		this.tested = knownShields([...this.shields, ...list(state.tested)]);
		this.#heldMs = 0;
		this.#testing = undefined;
		this.colonies = loadColonies(state.colonies, this.frontier);
		this.sunFound = [...new Set(list(state.sunFound))].filter((star): star is string => this.colonyAt(star as string) !== undefined);
		this.location = state.location === 'sol' || this.frontier.includes(state.location) ? state.location : 'sol';
		const flight = state.flight;
		this.flight =
			hasTimes(flight) && flight.from === this.location && flight.to !== flight.from && (flight.to === 'sol' || this.frontier.includes(flight.to))
				? { arrivesAt: flight.arrivesAt, departedAt: flight.departedAt, from: flight.from, to: flight.to }
				: null;
		this.surveyed = loadSurveyed(state.surveyed, this.colonies);
		this.studies = loadStudies(state.studies, this.surveyedBodies);
		this.studying = null;
		this.loadVoyage(state);
		this.landed = null;
		this.introSeen = state.introSeen === true;
		this.parts = loadParts(state.parts);
	}

	/** Body and trip are kept only at a colony without a flight, and only where the sweep that hears the body has started. */
	private loadVoyage({ body, trip }: GalaxyState) {
		const colony = this.colonyAt(this.location);
		const here = this.flight === null && colony ? this.currentSystem : null;
		if (here === null || !colony) {
			this.body = null;
			this.trip = null;
			return;
		}
		this.body = body !== null && body !== here.colony && isOpen(here, body, colony) ? body : null;
		const done = this.surveyed[this.location] ?? [];
		this.trip =
			hasTimes(trip) && trip.from === (this.body ?? here.colony) && trip.to !== trip.from && (done.includes(trip.to) || isOpen(here, trip.to, colony))
				? { arrivesAt: trip.arrivesAt, departedAt: trip.departedAt, from: trip.from, to: trip.to }
				: null;
	}

	private colonyAt(star: string) {
		return this.colonies.find(colony => colony.star === star);
	}

	private crossing(star: string, index: number, at: typeof firstCrossing) {
		return crossingOf(generateSystem(STARS_BY_ID[star]), index, this.colonyAt(star) ?? { pieces: [] }, at);
	}

	/** Holds at the first untested shield with its element identified. A locked shield never blocks a later one, a new target restarts the hold. */
	private testShield(deltaMs: number) {
		const id = SHIELD_IDS.find(shield => !this.tested.includes(shield) && periodicManager.identifiedSet.has(SHIELDS[shield].element));
		if (id !== this.#testing) {
			this.#testing = id;
			this.#heldMs = 0;
		}
		if (id === undefined) return;
		this.#heldMs = radiationManager.currentCpm >= SHIELDS[id].cpm ? this.#heldMs + deltaMs : 0;
		if (this.#heldMs < SHIELD_HOLD_MS) return;
		this.tested = [...this.tested, id];
		this.#heldMs = 0;
	}
}

export const galaxyManager = new GalaxyManager();

cosmosManager.extraStarlight = () => galaxyManager.bodyStarlight;
