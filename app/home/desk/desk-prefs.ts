export const SIDEBAR_COLLAPSED_KEY = "puffin-helpdesk-collapsed";
export const SIDEBAR_GROUPS_KEY = "puffin-helpdesk-groups";
export const PRESENCE_KEY = "puffin-presence";
export const AUTO_OFFLINE_KEY = "puffin-auto-offline";
export const SOUNDS_KEY = "puffin-interface-sounds";
export const SIDEBAR_MODE_KEY = "puffin-sidebar-mode";
export const SCENE_KEY = "puffin-custom-scene";
export const GLASS_KEY = "puffin-glass";
export const PREFS_EVENT = "puffin:desk-prefs";

export type Presence = "online" | "busy" | "offline";
export type SidebarMode = "attached" | "floating";
export type SceneMode = "gradient" | "solid" | "none";
export type GlassMode = "frosted" | "clear";

export type DeskGroups = {
	tools: boolean;
	views: boolean;
	inboxes: boolean;
	labels: boolean;
	reasons: boolean;
};

export const DEFAULT_GROUPS: DeskGroups = {
	tools: true,
	views: true,
	inboxes: true,
	labels: true,
	reasons: true,
};

export function readPref(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

export function writePref(key: string, value: string) {
	try {
		localStorage.setItem(key, value);
	} catch {
		// Private mode can block storage.
	}
	window.dispatchEvent(new Event(PREFS_EVENT));
}

export function readPresence(): Presence {
	const value = readPref(PRESENCE_KEY);
	return value === "busy" || value === "offline" ? value : "online";
}

export function presenceDot(presence: Presence): string {
	if (presence === "busy") return "bg-amber-400";
	if (presence === "offline") return "bg-zinc-400";
	return "bg-emerald-500";
}

export function playInterfaceSound() {
	if (readPref(SOUNDS_KEY) !== "1") return;
	try {
		const context = new AudioContext();
		const oscillator = context.createOscillator();
		const gain = context.createGain();
		oscillator.frequency.value = 880;
		gain.gain.value = 0.04;
		oscillator.connect(gain);
		gain.connect(context.destination);
		oscillator.start();
		oscillator.stop(context.currentTime + 0.08);
		oscillator.onended = () => void context.close();
	} catch {
		// Autoplay or AudioContext can be blocked.
	}
}
