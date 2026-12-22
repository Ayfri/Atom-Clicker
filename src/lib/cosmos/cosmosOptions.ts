import type { EyepieceHud } from './eyepiece.js';
import type { CosmosQuality } from './sceneStage.svelte.js';
import type { ShipParts } from './starship.js';

/** What `CosmosScene.create` takes: the player's state at startup and the callbacks the scene reports back through. */
export interface CosmosOptions {
	/** Ids of the objects already in the sky. */
	discovered: readonly string[];
	/** Skips the intro, so a reload lands back where the player was. */
	focus?: string;
	hud: EyepieceHud;
	limit: number;
	/** Surfaces drawn from their shaders, to see edits without baking. */
	live?: readonly string[];
	onChart: (starId: string) => void;
	/** A tap on the object the camera already orbits, once its panel is open. */
	onClick: (id: string, x: number, y: number) => void;
	onDiscover: (id: string) => void;
	onGuestStar: (x: number, y: number) => void;
	onShip: () => void;
	/** The player keeps zooming out past the widest view, see `OrbitRig`. */
	onZoomOut: () => void;
	orbits: boolean;
	/** Without one the scene starts high and drops to low if its first seconds run slow. */
	quality?: CosmosQuality;
	realistic: boolean;
	/** Set when the ship is already built at startup, so its shaders compile with the first frame. */
	ship?: ShipParts;
	/** Aborted once the canvas is gone: a scene built late would write the uniforms the one on screen shares. */
	signal: AbortSignal;
	/** GPU time of every render pass, for the benchmark. */
	timestamps?: boolean;
}
