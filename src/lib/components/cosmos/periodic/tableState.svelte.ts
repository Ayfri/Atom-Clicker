import { REVEAL_LINE_STEP, REVEAL_LINES_AT } from '#components/cosmos/periodic/spectrum.js';
import type { CellLook } from '#components/cosmos/periodic/TableAtoms.js';
import type { Point, TableParticles } from '#components/cosmos/periodic/TableParticles.js';
import { bonusText } from '#components/cosmos/periodic/tableText.js';
import { CURRENCIES, CurrenciesTypes, type CurrencyName } from '#data/currencies.js';
import { decayCost, ELEMENTS, FAMILIES, type Element, type LightColor, SET_BONUS, wavelengthColor, wavelengthHex } from '#data/elements.js';
import { FORGED_BY, SITE_IDS, SITES, type SiteId } from '#data/sites.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { periodicManager, type SiteStatus } from '#helpers/managers/PeriodicManager.svelte.js';
import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
import { mobile } from '#stores/ui.svelte.js';
import { untrack } from 'svelte';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';

export type Reveal = { element: Element; id: number };
type Selection ={ kind: 'element'; z: number } | { id: SiteId; kind: 'site' };

export const LIGHTS = [
	['red', CurrenciesTypes.RED_LIGHT],
	['green', CurrenciesTypes.GREEN_LIGHT],
	['blue', CurrenciesTypes.BLUE_LIGHT],
] as const satisfies [LightColor, CurrencyName][];
export const LIGHT_HEX: Record<LightColor, string> = { blue: '#4d8dff', green: '#2ee6a0', red: '#ff4d5e' };

const BOUNCE: Keyframe[] = [{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }];
/** Open sources keep their place whether they hold a forge or not, so assigning one never makes it jump. */
const RANK: Record<SiteStatus['kind'], number> = { done: 1, forging: 0, full: 0, idle: 0, locked: 2, waiting: 0 };

export function centerOf(selector: string): Point | null {
	const rect = document.querySelector(selector)?.getBoundingClientRect();
	return rect && rect.width ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
}

/** Whether `z` has a cell, the rule of `looks` below, usable before it exists. */
const onGrid = (z: number) => periodicManager.forged.has(z) || Object.values(periodicManager.statuses).some(status => 'z' in status && status.z === z);

/** The state and the effects of one visit to the Periodic Table: what is selected, the reading reveal, the toasts and the particles they fire. */
export class TableState {
	decayEvents = $derived(currenciesManager.getAmount(CurrenciesTypes.DECAY_EVENTS));
	found = $derived(periodicManager.identified.length > 0);
	hasForged = $derived(periodicManager.forged.size > 0);
	lights = $derived(Object.fromEntries(LIGHTS.map(([color, name]) => [color, currenciesManager.getAmount(name)])) as Record<LightColor, number>);
	particles: TableParticles | null = null;
	pops = new SvelteMap<number, string>();
	/** Elements whose spectrum reveal still plays: identified only once its comets land. */
	reading = new SvelteSet<number>();
	reveal = $state.raw<Reveal | null>(null);
	/** Only tells what can be paid, the header shows the live balance. */
	starlight = $derived(realmManager.slow(() => currenciesManager.getAmount(CurrenciesTypes.STARLIGHT)));
	toasts = $state.raw<{ color: string; id: number; text: string }[]>([]);

	sites = $derived(SITE_IDS.map(id => ({ id, site: SITES[id], status: periodicManager.statuses[id] })).toSorted((a, b) => RANK[a.status.kind] - RANK[b.status.kind]));
	selection = $state.raw<Selection>(untrack(() => this.#opening()));
	selected = $derived(this.selection.kind === 'element' ? this.selection.z : null);
	ready = $derived(periodicManager.ready.filter(z => !this.reading.has(z)));
	identifiedCount = $derived(periodicManager.identified.length - this.reading.size);

	looks = $derived.by(() => {
		const map = new Map<number, CellLook>();
		for (const { site, status } of this.sites) {
			if (status.kind === 'forging') map.set(status.z, { color: site.color, kind: 'forging', progress: status.progress / ELEMENTS[status.z - 1].need });
			else if (status.kind === 'full' || status.kind === 'idle' || status.kind === 'waiting') map.set(status.z, { kind: 'waiting' });
		}
		for (const z of periodicManager.forged) {
			const kind = this.reading.has(z) ? 'reading' : periodicManager.identifiedSet.has(z) ? 'identified' : 'ready';
			const { family, lines } = ELEMENTS[z - 1];
			map.set(z, { color: FAMILIES[family].color, ...(kind === 'identified' && lines.length > 0 && { glow: wavelengthHex(lines[0]) }), kind });
		}
		return map;
	});

	readonly #onClose: () => void;
	#revealId = 0;
	#timers = new Set<ReturnType<typeof setTimeout>>();
	#toastId = 0;

	constructor(onClose: () => void) {
		this.#onClose = onClose;
	}

	/** A focus asked by the opener, else a ready element, else with no forge placed the first source that can start, else the forging element closest to done. */
	#opening(): Selection {
		const asked = realmManager.tableFocus ?? periodicManager.ready[0];
		if (asked !== undefined) return onGrid(asked) ? { kind: 'element', z: asked } : { id: FORGED_BY[asked], kind: 'site' };
		const idle = this.sites.filter(({ status }) => status.kind === 'idle');
		const first = idle.find(({ status }) => status.kind === 'idle' && !status.missing.length && !status.object) ?? idle[0];
		if (!periodicManager.active.length && first) return { id: first.id, kind: 'site' };
		const next = this.sites.filter(({ status }) => status.kind === 'forging').toSorted((a, b) => periodicManager.etaOf(a.id) - periodicManager.etaOf(b.id))[0];
		return next && 'z' in next.status ? { kind: 'element', z: next.status.z } : { id: this.sites.find(({ status }) => status.kind !== 'locked')?.id ?? 'bigbang', kind: 'site' };
	}

	select(z: number) {
		this.selection = { kind: 'element', z };
	}

	/** An element outside the grid (not forged yet) has no card, its source does. */
	pick(z: number) {
		if (this.looks.has(z)) this.select(z);
		else this.showSite(FORGED_BY[z]);
	}

	showSite(id: SiteId) {
		this.selection = { id, kind: 'site' };
	}

	/** A timeout of the reveal and the toasts, cleared with the Table so none fires on a destroyed canvas. */
	schedule(run: () => void, ms: number) {
		const timer = setTimeout(() => {
			this.#timers.delete(timer);
			run();
		}, ms);
		this.#timers.add(timer);
	}

	toast(text: string, color: string) {
		const id = ++this.#toastId;
		this.toasts = [...this.toasts.slice(-2), { color, id, text }];
		this.schedule(() => (this.toasts = this.toasts.filter(other => other.id !== id)), 2800);
	}

	bounce(id: SiteId, delay = 0) {
		document.querySelector(`[data-forge="${id}"]`)?.animate(BOUNCE, { delay, duration: 400, easing: 'ease-out' });
	}

	locate(id: SiteId) {
		const source = document.querySelector(`[data-forge="${id}"]`);
		source?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
		this.bounce(id, 300);
	}

	assign(id: SiteId) {
		if (!periodicManager.assign(id)) return;
		const source = centerOf(`[data-forge="${id}"]`);
		if (source) this.particles?.burst(source, [SITES[id].color, '#ffffff'], 18, { speed: 120 });
		this.bounce(id);
	}

	study(id: SiteId) {
		if (!periodicManager.study(id)) return;
		const source = centerOf(`[data-forge="${id}"]`);
		if (source) this.particles?.burst(source, [SITES[id].color, '#cfe8ff'], 24, { rise: true, speed: 140 });
		this.bounce(id);
	}

	feed(target: Element, to: Point) {
		if (decayCost(target) > 0) {
			const from = centerOf('[data-light="decay"]');
			if (from) this.particles?.comet(from, to, CURRENCIES[CurrenciesTypes.DECAY_EVENTS].color, -40);
			return;
		}
		const cost = periodicManager.costOf(target.z).light;
		let pick = Math.random() * (cost.red + cost.green + cost.blue);
		const [color] = LIGHTS.find(([candidate]) => (pick -= cost[candidate]) < 0) ?? LIGHTS[0];
		const from = centerOf(`[data-light="${color}"]`);
		if (from) this.particles?.comet(from, to, LIGHT_HEX[color], -40);
	}

	/** Pays up to `fraction` more of the reading cost and starts the reveal once the element is fully paid. Returns the share paid. */
	pour(target: Element, fraction: number): number {
		const share = periodicManager.pour(target.z, fraction);
		if (share > 0 && periodicManager.identifiedSet.has(target.z)) this.read(target);
		return share;
	}

	read(target: Element) {
		this.reading.add(target.z);
		const id = ++this.#revealId;
		this.reveal = { element: target, id };
		const lines = target.lines.toSorted((a, b) => a - b);
		const launch = (i: number) => REVEAL_LINES_AT + i * REVEAL_LINE_STEP + 250;
		lines.forEach((nm, i) =>
			this.schedule(() => {
				const from = centerOf(`[data-reveal="${id}"] [data-line="${nm}"]`);
				const to = centerOf(`[data-cell="${target.z}"]`);
				if (from && to) this.particles?.comet(from, to, wavelengthColor(nm));
			}, launch(i)),
		);
		const landing = launch(lines.length - 1) + 900;
		this.schedule(() => this.#lightUp(target, lines), landing);
		this.schedule(() => {
			if (this.reveal?.id === id) this.reveal = null;
		}, landing + 500);
	}

	#lightUp(target: Element, lines: number[]) {
		this.reading.delete(target.z);
		this.pops.set(target.z, bonusText(target));
		this.schedule(() => this.pops.delete(target.z), 1400);
		document
			.querySelector(`[data-cell="${target.z}"] [data-sweep]`)
			?.animate(
				[
					{ opacity: 1, transform: 'translateX(-100%)' },
					{ opacity: 1, offset: 0.6, transform: 'translateX(0)' },
					{ opacity: 0, transform: 'scaleY(0.1)' },
				],
				{ duration: 700, easing: 'ease-out' },
			);
		const at = centerOf(`[data-cell="${target.z}"]`);
		if (at) {
			/** An element without spectral lines (read with Decay events) bursts in its family color, an empty list gives sparks no color. */
			this.particles?.burst(at, lines.length ? lines.map(wavelengthColor) : [FAMILIES[target.family].color], 36, { speed: 220 });
			this.schedule(() => this.particles?.burst(at, [FAMILIES[target.family].color, '#ffffff'], 16, { speed: 90 }), 350);
		}

		const family = ELEMENTS.filter(other => other.family === target.family);
		if (family.every(other => periodicManager.identifiedSet.has(other.z))) {
			const info = FAMILIES[target.family];
			this.toast(`★ Set complete! ${info.name} ×${SET_BONUS}`, info.color);
			for (const other of family) {
				const delay = Math.hypot(other.row - target.row, other.column - target.column) * 70;
				document.querySelector(`[data-cell="${other.z}"] [data-wave]`)?.animate([{ opacity: 0 }, { opacity: 0.9 }, { opacity: 0 }], { delay, duration: 600 });
				this.schedule(() => {
					const point = centerOf(`[data-cell="${other.z}"]`);
					if (point) this.particles?.burst(point, [info.color, '#ffffff'], 10, { speed: 110 });
				}, delay);
			}
		}
		const next = this.ready.find(other => other !== target.z);
		if (next && !mobile.current && this.selected === target.z) this.schedule(() => this.selected === target.z && this.select(next), 1600);
	}

	openCosmos(objectId?: string) {
		this.#onClose();
		realmManager.openCosmos(objectId);
	}

	dispose() {
		for (const timer of this.#timers) clearTimeout(timer);
		this.#timers.clear();
	}
}
