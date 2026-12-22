export type PrestigeAnimationType = 'electronize' | 'ionize' | 'protonise';

class PrestigeStore {
	animation = $state<PrestigeAnimationType | null>(null);
}

export const prestigeStore = new PrestigeStore();
