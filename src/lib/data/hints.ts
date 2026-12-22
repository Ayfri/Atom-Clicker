import { CHROMATIC, CHROMATIC_COLORS } from '#data/chromatic.js';
import { SPECTROSCOPE_ID } from '#data/cosmos.js';
import { CurrenciesTypes } from '#data/currencies.js';
import { ELEMENT_GENERATOR_PERCENT, ELEMENTS, FAMILY_IDS, GENERATOR_ELEMENTS, SET_BONUS } from '#data/elements.js';
import { FeatureTypes } from '#data/features.js';
import { GENERATOR_TYPES, GENERATORS } from '#data/generators.js';
import { APP_REWARD_QUARKS } from '#data/quarks.js';
import { RealmTypes, type RealmType } from '#data/realms.js';
import { MAX_UNREAD } from '#data/sites.js';
import { SKILL_UPGRADES, SYSTEM_SKILLS } from '#data/skillTree.js';
import { STARS_BY_ID } from '#data/stars.js';
import { CHARTS_PART, COLONY_PIECES, DRIVES, hasGasGiant, SHIELDS, STAR_CHART_TARGETS } from '#data/starship.js';
import { generateSystem, passOf } from '#data/systems.js';
import { UPGRADES } from '#data/upgrades.js';
import { chromaticManager } from '#helpers/managers/ChromaticManager.svelte.js';
import { cosmosManager } from '#helpers/managers/CosmosManager.svelte.js';
import { currenciesManager } from '#helpers/managers/CurrenciesManager.svelte.js';
import { galaxyManager } from '#helpers/managers/GalaxyManager.svelte.js';
import { gameManager } from '#helpers/managers/GameManager.svelte.js';
import { periodicManager, TUNING_DEFAULT } from '#helpers/managers/PeriodicManager.svelte.js';
import { radiationManager } from '#helpers/managers/RadiationManager.svelte.js';
import { realmManager } from '#helpers/managers/RealmManager.svelte.js';
import { reveals } from '#helpers/reveals.svelte.js';
import { APP_PRODUCTION_PERCENT, ELECTRONS_PROTONS_REQUIRED, PROTONS_ATOMS_REQUIRED } from '#lib/constants.js';
import { formatDuration } from '#lib/utils.js';
import { installStore } from '#stores/install.svelte.js';
import { neutrino } from '#stores/neutrino.svelte.js';
import type { TooltipPosition } from '#stores/tooltip.svelte.js';
import { ui } from '#stores/ui.svelte.js';

type HintScope = RealmType | 'cosmos' | 'map' | 'ship' | 'system' | 'table';

export interface Hint {
	/** A button that runs `run` and replaces "Got it", the hint is done by `done` as usual. */
	action?: { label: string; run: () => void };
	/** Where a hint without targets docks: under the top bar instead of the bottom, for views whose main action sits at the bottom. */
	dock?: 'top';
	/** The action that teaches the hint, it is marked seen as soon as this holds, even if it was never displayed. Without it the hint shows a "Got it" button. */
	done?: () => boolean;
	/** `realm:name`, the realm prefix also scopes the replay buttons. */
	id: string;
	placement?: TooltipPosition;
	/** Only shown while this realm, the Cosmos above them (`system` for the one of a star system the ship is parked at), the star map or the shipyard sheet over the Cosmos or the Periodic Table fills the screen. */
	realm: HintScope;
	/** Draws a circular halo instead of a rounded rectangle around the target. */
	round?: boolean;
	/** When the hint becomes relevant. */
	show?: () => boolean;
	/** Candidate targets, the first one currently visible wins. Without targets the hint is a card docked at the bottom, see `dock`. */
	targets?: string[];
	text: string;
	title: string;
}

/** In-game time before the install hint shows up, an hour in means the player came to stay. */
const INSTALL_HINT_PLAY_MS = 3_600_000;
const SKILL_TREE_ROOTS = Object.values(SKILL_UPGRADES).filter(skill => !skill.requires || skill.requires.length === 0);
const AUTOMATIONS = [
	[FeatureTypes.AUTO_PROTONIZE, 'protonize', '#nav-protonise'],
	[FeatureTypes.AUTO_ELECTRONIZE, 'electronize', '#nav-electronize'],
	[FeatureTypes.REACTOR_AUTOPILOT, 'reactor', '#nav-ionize'],
] as const;
const SHIP_AUTOMATIONS = [
	[FeatureTypes.SYSTEM_AUTOPILOT, 'system'],
	[FeatureTypes.SHIP_AUTOPILOT, 'ship'],
] as const;
const idleAutomation = () => AUTOMATIONS.find(([feature, toggle]) => gameManager.features[feature] && !gameManager.settings.automation[toggle]);
const AFFINITY_ELEMENTS = [...new Set(Object.values(GENERATOR_ELEMENTS).flat())];
const FAMILY_MEMBERS = FAMILY_IDS.map(family => ELEMENTS.filter(element => element.family === family).map(element => element.z));

/** Identified members of each family. */
export const familyProgress = () =>
	FAMILY_MEMBERS.map((members, i) => ({ family: FAMILY_IDS[i], lit: members.filter(z => periodicManager.identifiedSet.has(z)).length, size: members.length }));

const STARSHIP_UPGRADES = Object.values(UPGRADES).filter(({ category }) => category === 'Starship');
const affordableStarship = () => STARSHIP_UPGRADES.find(upgrade => upgrade.condition?.(gameManager) !== false && !gameManager.upgrades.includes(upgrade.id) && gameManager.canAfford(upgrade.cost));

const colonyHere = () => galaxyManager.colonies.find(({ star }) => star === galaxyManager.visiting);

/** Whether the first sweep has located a body at the visited star. */
const planetLocated = () => {
	const star = galaxyManager.visiting;
	if (star === null) return false;
	const { bodies, colony } = generateSystem(STARS_BY_ID[star]);
	return bodies.some(body => body.index !== colony && passOf(body) === 1 && (galaxyManager.locatedAt(star, body.index) ?? Infinity) <= gameManager.tickTime);
};

const realmHint = (realm: RealmType, title: string): Hint => ({
	done: () => realmManager.selectedRealmId === realm,
	id: `atoms:realm-${realm}`,
	placement: 'left',
	realm: RealmTypes.ATOMS,
	show: () => gameManager.realms[realm]?.unlocked === true,
	targets: [`#realm-${realm}`],
	text: 'A new realm just opened. Switch between realms here at any time.',
	title,
});

/** Shown one at a time in this order, the first pending one stays until it completes. */
export const HINTS: Hint[] = [
	{
		done: () => gameManager.totalClicksAllTime >= 10 || gameManager.totalGeneratorsPurchasedAllTime > 0,
		id: 'atoms:click',
		placement: 'bottom',
		realm: RealmTypes.ATOMS,
		round: true,
		targets: ['[data-hint="atom"]'],
		text: 'Click the atom to create your first Atoms.',
		title: 'Welcome to Atom Clicker!',
	},
	{
		done: () => gameManager.totalGeneratorsPurchasedAllTime > 0,
		id: 'atoms:generator',
		placement: 'left',
		realm: RealmTypes.ATOMS,
		show: () => gameManager.canAfford(GENERATORS[GENERATOR_TYPES[0]].cost),
		targets: ['#generators-list > button:not([hidden])', '[data-hint="generators-tab"]'],
		text: 'Generators create Atoms on their own, every second. Buy your first one!',
		title: 'Automate it',
	},
	{
		done: () => gameManager.totalUpgradesPurchasedAllTime > 0,
		id: 'atoms:upgrade',
		placement: 'right',
		realm: RealmTypes.ATOMS,
		show: () => reveals.upgrades,
		targets: ['#upgrades-list [data-hint="upgrade"]', '[data-hint="upgrades-tab"]'],
		text: 'Upgrades boost your clicks and generators. Grab one whenever you can afford it.',
		title: 'Upgrades',
	},
	{
		id: 'atoms:goal',
		/** Under the line it would cover the atom counter. */
		placement: 'right',
		realm: RealmTypes.ATOMS,
		show: () => gameManager.settings.gameplay.goalLine && gameManager.totalUpgradesPurchasedAllTime > 0,
		targets: ['#goal-line'],
		text: 'This line always names what comes next and how close you are. Tap it to jump there.',
		title: 'Your next goal',
	},
	{
		done: () => gameManager.overdriveActive.length > 0,
		id: 'atoms:overdrive',
		placement: 'left',
		realm: RealmTypes.ATOMS,
		show: () => gameManager.features[FeatureTypes.OVERDRIVE],
		targets: ['[data-hint="overdrive"]', '[data-hint="generators-tab"]'],
		text: "Overdrive doubles a generator's output for 1 Higgs Boson every 5 minutes. It stays on while your Higgs Bosons last.",
		title: 'Overdrive',
	},
	{
		done: () => ui.activeModalId === 'protonise' || gameManager.totalProtonisesAllTime > 0,
		id: 'atoms:protonise',
		placement: 'right',
		realm: RealmTypes.ATOMS,
		show: () => gameManager.atoms >= PROTONS_ATOMS_REQUIRED,
		targets: ['#nav-protonise'],
		text: 'Reset this run in exchange for Protons, a permanent boost to every future run.',
		title: 'Time to Protonize',
	},
	{
		done: () => ui.activeModalId === 'skill-tree' || gameManager.skillUpgrades.length > 0,
		id: 'atoms:skill-tree',
		placement: 'right',
		realm: RealmTypes.ATOMS,
		show: () => SKILL_TREE_ROOTS.some(root => gameManager.canAfford(root.cost)),
		targets: ['#nav-skill-tree'],
		text: 'The Skill Tree unlocks new mechanics like levels, automation and new realms, and you keep them forever.',
		title: 'Skill Tree',
	},
	{
		done: () => ui.activeModalId === 'boosts',
		id: 'atoms:boosts',
		placement: 'right',
		realm: RealmTypes.ATOMS,
		show: () => gameManager.boostPointsAvailable > 0,
		targets: ['#nav-boosts'],
		text: 'Every generator level earns a boost point, spend them here to boost a currency until your next reset.',
		title: 'Boosts',
	},
	{
		done: () => ui.activeModalId === 'collider',
		id: 'atoms:collider',
		placement: 'right',
		realm: RealmTypes.ATOMS,
		show: () => gameManager.features[FeatureTypes.COLLIDER],
		targets: ['#nav-collider'],
		text: 'Every player feeds this ring. Inject a particle once a minute to raise the production of everyone, you included.',
		title: 'The Collider',
	},
	{
		done: () => ui.activeModalId === 'electronize' || gameManager.totalElectronizesAllTime > 0,
		id: 'atoms:electronize',
		placement: 'right',
		realm: RealmTypes.ATOMS,
		show: () => gameManager.protons >= ELECTRONS_PROTONS_REQUIRED,
		targets: ['#nav-electronize'],
		text: 'A deeper reset: trade your Protons for Electrons and their own upgrades.',
		title: 'Electronize',
	},
	{
		done: () => realmManager.tableOpen,
		id: 'atoms:table',
		placement: 'right',
		realm: RealmTypes.ATOMS,
		show: () => periodicManager.introSeen && periodicManager.ready.length > 0,
		targets: ['#nav-periodic-table'],
		text: 'An element is ready in the Periodic Table. Open it from here, whatever realm you are in.',
		title: 'An element is ready',
	},
	{
		id: 'atoms:affinity',
		placement: 'left',
		realm: RealmTypes.ATOMS,
		show: () => periodicManager.unlocked && AFFINITY_ELEMENTS.some(z => periodicManager.identifiedSet.has(z)),
		targets: ['[data-hint="generator-elements"]'],
		text: `Every element you identify boosts the generators made of it, +${ELEMENT_GENERATOR_PERCENT}% each.`,
		title: 'Element affinities',
	},
	{
		id: 'atoms:world-boost',
		placement: 'left',
		realm: RealmTypes.ATOMS,
		show: () => galaxyManager.generatorBoosts.size > 0,
		targets: ['[data-hint="generator-worlds"]'],
		text: 'Every planet or moon you survey boosts one of your six smallest generators, by the kind of world it is.',
		title: 'World boosts',
	},
	{
		done: () => STARSHIP_UPGRADES.some(({ id }) => gameManager.upgrades.includes(id)),
		id: 'atoms:ship-speed',
		placement: 'right',
		realm: RealmTypes.ATOMS,
		show: () => affordableStarship() !== undefined,
		/** The section lives under the Protons and Electrons tabs, so the tab of the level to buy stands in while the Atoms tab is open. */
		get targets() {
			return ['[data-hint="starship-upgrades"]', `[data-hint="upgrades-${affordableStarship()?.cost.currency}"]`, '[data-hint="upgrades-tab"]'];
		},
		text: 'Protons and Electrons now shorten flights and colony builds.',
		title: 'Faster ship',
	},
	{
		done: () => SYSTEM_SKILLS.every(({ id }) => gameManager.skillUpgrades.includes(id)),
		id: 'atoms:colony-automation',
		placement: 'right',
		realm: RealmTypes.ATOMS,
		show: () => SYSTEM_SKILLS.some(({ id, systems }) => systems <= galaxyManager.systems && !gameManager.skillUpgrades.includes(id)),
		targets: ['#nav-skill-tree'],
		text: 'Your colonies unlock automation in the Skill Tree.',
		title: 'Colony automation',
	},
	{
		done: () => AUTOMATIONS.every(([, toggle]) => gameManager.settings.automation[toggle]),
		id: 'atoms:auto-toggle',
		placement: 'left',
		realm: RealmTypes.ATOMS,
		show: () => idleAutomation() !== undefined,
		get targets() {
			const button = idleAutomation()?.[2];
			return ['[data-hint="auto-toggle"]', ...(button ? [button] : [])];
		},
		text: 'Turn on the automation you bought.',
		title: 'Automation',
	},
	{
		action: { label: 'Show me', run: () => ui.openSettings('install') },
		done: () => gameManager.installedApp || installStore.installed || (ui.activeModalId === 'settings' && ui.activeTab === 'install'),
		id: 'atoms:install',
		placement: 'right',
		realm: RealmTypes.ATOMS,
		show: () => gameManager.inGameTime >= INSTALL_HINT_PLAY_MS && installStore.available,
		targets: ['#nav-settings'],
		text: `Install Atom Clicker as an app: playing from it gives +${APP_PRODUCTION_PERCENT}% production, and ${APP_REWARD_QUARKS} Quarks to your account.`,
		title: 'Play from the app',
	},
	realmHint(RealmTypes.PHOTONS, 'The Photon Realm'),
	realmHint(RealmTypes.RADIATION, 'The Radiation Realm'),
	{
		done: () => gameManager.currencies[CurrenciesTypes.PHOTONS].earnedAllTime > 0,
		id: 'photons:intro',
		placement: 'bottom',
		realm: RealmTypes.PHOTONS,
		targets: ['[data-photon-realm]'],
		text: 'Click the floating circles to collect Photons, and keep an eye out, not everything that falls is quite so ordinary.',
		title: 'The Photon Realm',
	},
	{
		done: () => ui.photonTab === CurrenciesTypes.EXCITED_PHOTONS,
		id: 'photons:excited-photons',
		placement: 'bottom',
		realm: RealmTypes.PHOTONS,
		show: () => gameManager.currencies[CurrenciesTypes.EXCITED_PHOTONS].earnedAllTime > 0,
		targets: ['[data-hint="excited-photons-tab"]'],
		text: 'That glow was no accident. Excited Photons have their own tab full of stronger upgrades.',
		title: 'Excited Photons',
	},
	{
		done: () => CHROMATIC_COLORS.some(color => chromaticManager.kills[color] > 0),
		id: 'photons:chromatic',
		placement: 'bottom',
		realm: RealmTypes.PHOTONS,
		show: () => gameManager.totalIonizesAllTime > 0,
		targets: ['[data-photon-realm]'],
		text: 'The Prism splits light into Red, Green and Blue photons. They are tougher, tap them several times to break them.',
		title: 'Colored Photons',
	},
	{
		done: () => Object.keys(chromaticManager.upgradeLevels).length > 0,
		id: 'photons:prism',
		placement: 'bottom',
		realm: RealmTypes.PHOTONS,
		show: () => CHROMATIC_COLORS.some(color => currenciesManager.getAmount(CHROMATIC[color].currency) >= 10),
		targets: ['[data-hint="prism-tab"]'],
		text: 'Each color pays its own Light. Spend it in the Prism tab to break them faster.',
		title: 'The Prism',
	},
	{
		done: () => currenciesManager.getEarnedAllTime(CurrenciesTypes.WHITE_LIGHT) > 0,
		id: 'photons:white-light',
		placement: 'bottom',
		realm: RealmTypes.PHOTONS,
		show: () => chromaticManager.recombinable > 0,
		targets: ['[data-hint="prism-recombine"]', '[data-hint="prism-tab"]'],
		text: 'Red, Green and Blue add up to White. Recombine them into White Light, which buys the strongest boosts.',
		title: 'White Light',
	},
	{
		done: () => radiationManager.mass > 0,
		id: 'radiation:intro',
		placement: 'top',
		realm: RealmTypes.RADIATION,
		targets: ['[data-hint="radiation-fuel"]'],
		text: 'A dormant reactor, waiting for fuel. Turn Electrons into core mass here and see what wakes up.',
		title: 'The Radiation Realm',
	},
	{
		id: 'radiation:fuel',
		placement: 'bottom',
		realm: RealmTypes.RADIATION,
		show: () => radiationManager.controlRodLevel > 0,
		targets: ['[data-hint="radiation-mass"]'],
		text: 'Fuel burns while the power is up, and nothing refills it until the Breeder Reactor upgrade. Watch the burn rate so the core never runs dry.',
		title: 'Core Fuel',
	},
	{
		id: 'radiation:stability',
		placement: 'top',
		realm: RealmTypes.RADIATION,
		show: () => radiationManager.stableControlLevel > 0,
		targets: ['[data-hint="radiation-lever"]'],
		text: 'The ∞ mark is the power your regen keeps up with. The core burns a share of its fuel, so more fuel lowers the mark. Above it, the core shrinks until burn and regen meet.',
		title: 'Steady Power',
	},
	{
		done: () => Object.keys(radiationManager.upgradeLevels).length > 0,
		id: 'radiation:upgrades',
		placement: 'top',
		realm: RealmTypes.RADIATION,
		show: () => radiationManager.currentCpm >= 10,
		targets: ['[data-hint="radiation-upgrades"]'],
		text: 'The reactor has room to grow. What exactly improves is best discovered by browsing.',
		title: 'Reactor Upgrades',
	},
	{
		done: () => ui.activeModalId === 'ionize' || gameManager.totalIonizesAllTime > 0,
		id: 'radiation:ionize',
		placement: 'right',
		realm: RealmTypes.RADIATION,
		show: () => radiationManager.currentCpm >= radiationManager.ionizeCpm || radiationManager.ionizeReady,
		targets: ['#nav-ionize'],
		text: 'The core is past the ionization line. Hold it there for a full minute, then Ionize here.',
		title: 'Ionize',
	},
	{
		done: () => realmManager.cosmosOpen,
		id: 'radiation:cosmos',
		placement: 'left',
		realm: RealmTypes.RADIATION,
		show: () => cosmosManager.unlocked,
		targets: ['#cosmos-entry'],
		text: 'Your first Ionize lit up the sky above the realms. Look up into the Cosmos from here, whatever realm you are in.',
		title: 'The Cosmos',
	},
	{
		id: 'radiation:cherenkov',
		placement: 'top',
		realm: RealmTypes.RADIATION,
		show: () => gameManager.cherenkovLight > 0,
		targets: ['[data-hint="radiation-cherenkov"]'],
		text: 'A running reactor glows blue and makes Blue Light, more the harder it runs, up to the cap of its first rods.',
		title: 'Cherenkov Light',
	},
	{
		done: () => radiationManager.rods > 0,
		id: 'radiation:rods',
		placement: 'top',
		realm: RealmTypes.RADIATION,
		show: () => !!periodicManager.nextRods?.elements.every(z => periodicManager.identifiedSet.has(z)),
		targets: ['[data-hint="rods"]'],
		text: 'New control rods raise the output cap of the reactor for good. Each better material waits for its own elements.',
		title: 'Control Rods',
	},
	{
		done: () => cosmosManager.discovered.length > 0,
		id: 'cosmos:observe',
		placement: 'top',
		realm: 'cosmos',
		round: true,
		targets: ['[data-hint="cosmos-reticle"]'],
		text: 'Drag the sky to keep the signal inside the reticle until its ring fills.',
		title: 'Observe',
	},
	{
		done: () => Object.keys(cosmosManager.studies).length > 0,
		id: 'cosmos:study',
		placement: 'top',
		realm: 'cosmos',
		show: () => cosmosManager.discovered.length > 0,
		targets: ['[data-hint="cosmos-study"]', '[data-hint="cosmos-rail"]', '[data-hint="cosmos-sky"]'],
		text: 'Every object in your sky radiates Starlight. Study one to raise its Starlight and its boost to the realms.',
		title: 'Study',
	},
	{
		done: () => cosmosManager.instruments.length > 0,
		id: 'cosmos:instrument',
		placement: 'top',
		realm: 'cosmos',
		show: () =>
			cosmosManager.apertureMaxed && cosmosManager.nextInstrument !== null && currenciesManager.getAmount(CurrenciesTypes.STARLIGHT) >= cosmosManager.nextInstrument.cost,
		targets: ['[data-hint="cosmos-instrument"]', '[data-hint="cosmos-sky"]'],
		text: 'A better instrument reveals a new batch of the sky, and a new way to observe it.',
		title: 'Instruments',
	},
	{
		done: () => periodicManager.unlocked,
		id: 'cosmos:spectroscope',
		placement: 'top',
		realm: 'cosmos',
		show: () =>
			cosmosManager.apertureMaxed &&
			cosmosManager.nextInstrument?.id === SPECTROSCOPE_ID &&
			currenciesManager.getAmount(CurrenciesTypes.STARLIGHT) >= cosmosManager.nextInstrument.cost,
		targets: ['[data-hint="cosmos-instrument"]', '[data-hint="cosmos-sky"]'],
		text: 'Starlight carries the fingerprint of what made it. A spectroscope can read it.',
		title: 'Spectroscope',
	},
	{
		done: () => realmManager.tableOpen || periodicManager.identified.length > 0,
		id: 'cosmos:table',
		placement: 'bottom',
		realm: 'cosmos',
		show: () => periodicManager.introSeen,
		targets: ['[data-hint="cosmos-table"]'],
		text: 'The Periodic Table lives here and in the menu. Open it whenever an element is ready.',
		title: 'The Periodic Table',
	},
	{
		done: () => realmManager.cosmosPanel === 'ship' || Object.keys(galaxyManager.parts).length > 0,
		id: 'cosmos:ship',
		placement: 'bottom',
		realm: 'cosmos',
		show: () => galaxyManager.unlocked && galaxyManager.introSeen,
		targets: ['[data-hint="cosmos-ship"]'],
		text: 'Every element you identify unlocks a part of your starship. Build the ones you can here.',
		title: 'The Starship',
	},
	{
		done: () => realmManager.cosmosPanel === 'map' || galaxyManager.flight !== null || galaxyManager.location !== 'sol',
		id: 'cosmos:map',
		placement: 'bottom',
		realm: 'cosmos',
		show: () => galaxyManager.charts.length > 0,
		targets: ['[data-hint="cosmos-map"]'],
		text: 'Every star you measure shows up on the map. Open it to see where a ship can go.',
		title: 'The star map',
	},
	{
		done: () => galaxyManager.charts.length > 0,
		id: 'ship:charts',
		placement: 'top',
		realm: 'ship',
		show: () => galaxyManager.progress[CHARTS_PART] === 1,
		targets: ['[data-hint="ship-charts"]'],
		text: 'Measure the nearby stars to know which ones a ship can survive.',
		title: 'Star charts',
	},
	{
		done: () => galaxyManager.flight !== null || galaxyManager.location !== 'sol',
		id: 'map:launch',
		placement: 'top',
		realm: 'map',
		show: () => galaxyManager.shipReady,
		targets: ['[data-hint="map-launch"]'],
		text: 'The flight takes hours in real time. The game keeps running, even closed.',
		title: 'Launch',
	},
	{
		done: () =>
			galaxyManager.colonies.some(({ star }) => {
				const progress = galaxyManager.systemProgress(star);
				return progress !== null && progress.settled && progress.surveyed === progress.bodies;
			}),
		id: 'map:progress',
		placement: 'top',
		realm: 'map',
		show: () => galaxyManager.colonies.length > 0,
		targets: ['[data-hint="map-progress"]'],
		text: 'The ring around a star fills as you survey its system.',
		title: 'Progress',
	},
	{
		done: () => galaxyManager.colonies.length > 0,
		id: 'system:colony',
		placement: 'top',
		realm: 'system',
		show: () => galaxyManager.visiting !== null && colonyHere() === undefined,
		targets: ['[data-hint="system-colony"]'],
		text: 'Settle here first. Founding is free, and everything else in this system is reached from your colony.',
		title: 'Colony',
	},
	{
		done: () => galaxyManager.colonies.some(({ pieces }) => pieces.length > 0),
		id: 'system:build',
		placement: 'top',
		realm: 'system',
		show: () => colonyHere()?.pieces.length === 0,
		targets: ['[data-hint="system-build"]'],
		get text() {
			return `Each piece of the colony takes ${formatDuration(galaxyManager.pieceTime())} to build. The ${COLONY_PIECES[0].name} comes first: it scans the system for worlds to survey.`;
		},
		title: COLONY_PIECES[0].name,
	},
	{
		done: () => planetLocated(),
		id: 'system:scan',
		placement: 'top',
		realm: 'system',
		show: () => {
			const start = galaxyManager.visiting === null ? null : galaxyManager.passStart(galaxyManager.visiting, 1);
			return start !== null && gameManager.tickTime >= start;
		},
		/** The camera starts on the colony world, often with every signal out of frame: the Bodies list stands in, or on desktop the colony on the rail. */
		targets: ['[data-hint="system-signal"]', '[data-hint="system-bodies"]'],
		text: 'The station sweeps the sky. Each pass finds a signal, the next one locates it.',
		title: 'Scanner',
	},
	{
		done: () => galaxyManager.surveyedBodies.length > galaxyManager.colonies.length,
		id: 'system:survey',
		placement: 'top',
		realm: 'system',
		show: () => planetLocated(),
		targets: ['[data-hint="system-survey"]', '[data-hint="system-signal"]', '[data-hint="system-bodies"]'],
		text: 'Tap a signal to send the ship, then hold to survey it. Every body brings Colonists.',
		title: 'Survey',
	},
	{
		done: () => galaxyManager.surveyedBodies.some(({ kind }) => kind !== 'moon' && kind !== 'planet'),
		id: 'system:bodies',
		placement: 'bottom',
		realm: 'system',
		show: () => colonyHere() !== undefined && (galaxyManager.surveyed[galaxyManager.visiting ?? '']?.length ?? 0) >= 2,
		targets: ['[data-hint="system-bodies"]'],
		text: 'Every body you reach is listed here. Signals stay unknown until you survey them.',
		title: 'Bodies',
	},
	{
		done: () => galaxyManager.colonies.some(({ pieces }) => pieces.length === COLONY_PIECES.length),
		id: 'system:mast',
		placement: 'top',
		realm: 'system',
		show: () => colonyHere()?.pieces.length === COLONY_PIECES.length - 1,
		targets: ['[data-hint="system-build"]'],
		text: `The ${COLONY_PIECES.at(-1)!.name} hears the faint bodies: once every planet is surveyed, launch a deep scan for moons, asteroids, the outer belt and comets.`,
		title: COLONY_PIECES.at(-1)!.name,
	},
	{
		done: () => colonyHere()?.deepScanAt !== undefined,
		id: 'system:deep-scan',
		placement: 'top',
		realm: 'system',
		show: () => galaxyManager.visiting !== null && galaxyManager.deepScanReady(galaxyManager.visiting, gameManager.tickTime),
		targets: ['[data-hint="system-deep-scan"]'],
		text: 'Every planet is surveyed. Launch a deep scan to find the faint bodies: moons, asteroids, comets.',
		title: 'Deep scan',
	},
	{
		done: () => SHIP_AUTOMATIONS.every(([, toggle]) => gameManager.settings.automation[toggle]),
		id: 'system:auto',
		placement: 'bottom',
		realm: 'system',
		show: () => SHIP_AUTOMATIONS.some(([feature, toggle]) => gameManager.features[feature] && !gameManager.settings.automation[toggle]),
		targets: ['[data-hint="ship-auto"]', '[data-hint="cosmos-ship"]'],
		text: 'The ship can work alone now. Turn on its autopilot.',
		title: 'Autopilot',
	},
	{
		done: () => galaxyManager.sunFound.length > 0,
		id: 'system:sky',
		placement: 'bottom',
		realm: 'system',
		show: () => colonyHere() !== undefined && galaxyManager.surveyedBodies.length > galaxyManager.colonies.length,
		targets: ['[data-hint="system-sky"]'],
		text: 'The sky is different here. Find the Sun.',
		title: 'A new sky',
	},
	{
		done: () => galaxyManager.shields.length > 0,
		id: 'map:harsh',
		placement: 'bottom',
		realm: 'map',
		show: () =>
			galaxyManager.frontier.length > 0 &&
			galaxyManager.frontier.every(id => galaxyManager.homes.includes(id)) &&
			galaxyManager.charts.some(id => !galaxyManager.supportedKinds.includes(STARS_BY_ID[id].kind)),
		targets: ['[data-hint="map-harsh"]'],
		text: 'Ringed stars are too harsh for this hull. A shield makes a whole kind of star safe.',
		title: 'Harsh stars',
	},
	{
		done: () => galaxyManager.shields.length > 0,
		id: 'ship:shield',
		placement: 'bottom',
		realm: 'ship',
		show: () => galaxyManager.tested.includes('flare_1'),
		targets: ['[data-hint="ship-shield"]'],
		text: `${ELEMENTS[SHIELDS.flare_1.element - 1].name} stops the flares, and your reactor proved it. Fit the shield to reach young active stars.`,
		title: SHIELDS.flare_1.name,
	},
	{
		done: () => galaxyManager.charts.some(id => !STAR_CHART_TARGETS.includes(id)),
		dock: 'top',
		id: 'map:measure',
		realm: 'map',
		/** Only once every reachable star has a colony, the measure then opens the next flight. */
		show: () => galaxyManager.systems > 0 && galaxyManager.frontier.every(id => galaxyManager.homes.includes(id)) && galaxyManager.canWidenFrontier,
		/** The drive's reach rather than the wider measuring range: a star measured past it can't be flown to yet. */
		get text() {
			return `Each settled colony is an observatory. Measure a dim star within ${galaxyManager.drive.reach} light-years of one to fly there.`;
		},
		title: 'Measure the stars',
	},
	{
		done: () => galaxyManager.drives.length > 0,
		id: 'ship:daedalus',
		placement: 'bottom',
		realm: 'ship',
		show: () => galaxyManager.shipReady && hasGasGiant(galaxyManager.surveyed),
		targets: ['[data-hint="ship-drive"]'],
		text: `Gas giants hold helium 3. ${DRIVES.daedalus.name} flies ${DRIVES.daedalus.reach} light-years from where the ship is, ten times faster than ${DRIVES.orion.name}.`,
		title: `${DRIVES.daedalus.name} drive`,
	},
	{
		dock: 'top',
		done: () => cosmosManager.guestStars > 0,
		id: 'cosmos:guest-star',
		realm: 'cosmos',
		show: () => cosmosManager.guestStarShown,
		text: 'A guest star just flared in your sky. Tap it before it fades for a burst of Starlight.',
		title: 'Guest star',
	},
	{
		done: () => periodicManager.active.length > 0,
		id: 'table:forge',
		placement: 'left',
		realm: 'table',
		show: () => periodicManager.unlocked,
		targets: ['[data-hint="table-start"]', '[data-forge]'],
		text: 'Click a source and start forging. You have one forge for now, it moves wherever you need it.',
		title: 'Synthesis',
	},
	{
		done: () => periodicManager.identified.length > 0,
		id: 'table:identify',
		placement: 'left',
		realm: 'table',
		round: true,
		show: () => periodicManager.ready.length > 0,
		targets: ['[data-hint="table-stage"]'],
		text: "Helium was read in the Sun's light before anyone found it on Earth. Hold a forged atom to pour Light in and read it, what is poured stays when you let go.",
		title: 'Read the light',
	},
	{
		done: () => periodicManager.forges > 1,
		id: 'table:new-forge',
		placement: 'bottom',
		realm: 'table',
		show: () => periodicManager.nextForgeUnlocked,
		targets: ['[data-hint="table-new-forge"]'],
		text: 'Another forge is available: more sources work at the same time.',
		title: 'New forge',
	},
	{
		id: 'table:waiting',
		placement: 'bottom',
		realm: 'table',
		show: () => Object.values(periodicManager.statuses).some(status => status.kind === 'waiting' && status.missing.length > 0),
		targets: ['[data-hint="table-waiting"]'],
		text: 'This source needs an element another source makes first. It resumes on its own.',
		title: 'Waiting on another source',
	},
	{
		id: 'table:full',
		placement: 'bottom',
		realm: 'table',
		show: () => Object.values(periodicManager.statuses).some(status => status.kind === 'full'),
		targets: ['[data-hint="table-full"]'],
		text: `A source stops forging while it holds ${MAX_UNREAD} unread elements. Read them and it forges again on its own.`,
		title: 'Source full',
	},
	{
		done: () => periodicManager.identified.length >= 5,
		id: 'table:lamp',
		placement: 'bottom',
		realm: 'table',
		show: () => periodicManager.identified.length > 0 && Object.values(periodicManager.lampLight).some(rate => rate > 0),
		targets: ['[data-hint="table-lights"]'],
		text: 'An element you can read, you can also make glow. Each identified element now adds its own Light.',
		title: 'Lamps',
	},
	{
		done: () => familyProgress().some(({ lit, size }) => lit === size),
		id: 'table:families',
		placement: 'top',
		realm: 'table',
		show: () => familyProgress().some(({ lit }) => lit >= 2),
		targets: ['[data-hint="table-family"]'],
		text: `Elements of a family add up their bonus. Read the whole family to multiply it by ${SET_BONUS}.`,
		title: 'Families',
	},
	{
		done: () => periodicManager.tuning !== TUNING_DEFAULT,
		id: 'table:tuning',
		placement: 'bottom',
		realm: 'table',
		show: () => periodicManager.tuned,
		targets: ['[data-hint="table-tuning"]'],
		text: "Slide the window over an element's lines. Those lines cost 5x less Light.",
		title: 'Tuning',
	},
	{
		done: () => periodicManager.identified.some(z => !ELEMENTS[z - 1].lines.length),
		id: 'table:decay',
		placement: 'bottom',
		realm: 'table',
		show: () => periodicManager.ready.some(z => !ELEMENTS[z - 1].lines.length),
		targets: ['[data-hint="table-decay"]'],
		text: "Nobody has ever seen this element's light. It's identified by how it decays.",
		title: 'Decay',
	},
	{
		dock: 'top',
		done: () => periodicManager.neutrinos > 0,
		id: 'table:neutrino',
		realm: 'table',
		show: () => neutrino.visible,
		text: 'A neutrino is zipping through. Catch it to run the Table 10 minutes ahead.',
		title: 'Neutrino',
	},
];
