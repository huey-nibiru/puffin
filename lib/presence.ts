export const PRESENCE_VALUES = ["online", "busy", "offline"] as const;
export type Presence = (typeof PRESENCE_VALUES)[number];

export type AgentPresence = {
	id: string;
	name: string | null;
	email: string;
	status: Presence;
};

export function isPresence(value: unknown): value is Presence {
	return (
		value === "online" || value === "busy" || value === "offline"
	);
}
