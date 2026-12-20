import type { WeeklySchedule } from "./business-hours";
import type { OnboardingItem } from "./onboarding";
import type { ConversationStatus } from "./types";

export type Facets = {
	agents: { id: string; name: string }[];
	inboxes: { id: string; name: string }[];
	labels: { id: string; name: string }[];
	reasons: { id: string; name: string }[];
	statuses: { id: ConversationStatus; name: string }[];
};

export type DeskData = {
	accountId: string;
	accountName: string;
	workspaces: { id: string; name: string; role: string }[];
	user: { name: string; email: string; role: "Administrator" | "Agent" | "Account" };
	timezone: string;
	schedule: WeeklySchedule;
	holidays: string[];
	facets: Facets;
	onboarding: { done: number; total: number };
	tasks: OnboardingItem[];
	usagePct: number;
	gmailMailbox: string | null;
	/** Connected mailboxes shown under Inboxes in the sidebar. */
	mailInboxes: { id: string; label: string }[];
};
