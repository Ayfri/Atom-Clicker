import { bannerById, type BannerDefinition } from '#data/quarkShop.js';
import { quarksManager } from '#helpers/managers/QuarksManager.svelte.js';
import type { LeaderboardEntry } from '#lib/types/leaderboard.js';

/** The banner a player shows, read from the Quark Shop state for the player's own row. */
export const bannerOf = (entry: LeaderboardEntry): BannerDefinition | undefined => bannerById(entry.self ? quarksManager.equippedBanner : entry.equippedBanner);
