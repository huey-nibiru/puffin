export const PRESENCE_VALUES = ["online", "busy", "offline"] as const;
export type Presence = (typeof PRESENCE_VALUES)[number];

/** An agent drops off the live roster when their desk stops checking in. */
export const PRESENCE_FRESH_MS = 45_000;

export const PRESENCE_STORAGE_KEY = "nooly-presence";

export type PresentAgent = {
	id: string;
	name: string | null;
	email: string;
	status: Exclude<Presence, "offline">;
};

export function isPresence(value: unknown): value is Presence {
	return (
		value === "online" || value === "busy" || value === "offline"
	);
}
