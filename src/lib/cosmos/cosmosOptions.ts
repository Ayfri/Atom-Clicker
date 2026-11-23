import type { EyepieceHud } from './eyepiece.js';
import type { CosmosQuality } from './sceneStage.svelte.js';
import type { ShipParts } from './starship.js';

/** What `CosmosScene.create` takes: the player's state at startup and the callbacks the scene reports back through. */
export interface CosmosOptions {
	/** Ids of the objects already in the sky, the others stay hidden until discovered. */
	discovered: readonly string[];
	/** Object to start on, skipping the intro, so a reload lands back where the player was. */
	focus?: string;
	hud: EyepieceHud;
	limit: number;
	/** Surfaces drawn from their shaders instead of their baked maps, to see edits without baking. */
	live?: readonly string[];
	/** Called once a chart star's signal is fully resolved, with its id. */
	onChart: (starId: string) => void;
	/** Called with the screen position of a tap on the object the camera already orbits, once its panel is open. */
	onClick: (id: string, x: number, y: number) => void;
	/** Called once the signal is fully resolved, as the object starts condensing. */
	onDiscover: (id: string) => void;
	/** Called with the screen position of a tap that caught the guest star. */
	onGuestStar: (x: number, y: number) => void;
	/** Called by a tap on the ship, near enough to its center or its outline, picked before the sky behind it. */
	onShip: () => void;
	/** Called when the player keeps zooming out past the widest view of the overview, see `OrbitRig`. */
	onZoomOut: () => void;
	orbits: boolean;
	/** The quality the player picked, without one the scene starts high and drops to low by itself if its first seconds run slow. */
	quality?: CosmosQuality;
	realistic: boolean;
	/** Progress of each part of the starship if it is already built at startup, so its shaders compile with the first frame. */
	ship?: ShipParts;
	/** Records the GPU time of every render pass, which the benchmark reads. */
	timestamps?: boolean;
}
