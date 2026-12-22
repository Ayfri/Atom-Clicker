import type { Texture, TextureNode } from 'three/webgpu';
import { loadSurface, SHARP } from './maps.js';

/** The sharp map of the body the camera follows, swapped into that body's albedo node while it is followed. */
export class SharpMaps {
	/** The baked map reads by surface id, whose texture `show` swaps. */
	readonly #albedo = new Map<string, TextureNode>();
	/** The body drawn with its sharp map, `map` stays null while it loads. */
	#current: { base: Texture; id: string; map: Texture | null } | null = null;

	add(id: string, node: TextureNode) {
		this.#albedo.set(id, node);
	}

	dispose() {
		this.#current?.map?.dispose();
		this.#current = null;
	}

	/** The body `id` gets its sharp map, the one shown before goes back to its base map, null shows none. */
	show(id: string | null) {
		const current = this.#current;
		if (current?.id === id) return;
		if (current) {
			this.#albedo.get(current.id)!.value = current.base;
			current.map?.dispose();
		}
		this.#current = null;
		const node = id && this.#albedo.get(id);
		if (!node) return;
		const next = { base: node.value, id, map: null as Texture | null };
		this.#current = next;
		/** A missing file (not baked yet) keeps the base map. */
		loadSurface(id + SHARP).then(
			map => {
				if (this.#current !== next) return map.dispose();
				next.map = node.value = map;
			},
			() => {},
		);
	}
}
