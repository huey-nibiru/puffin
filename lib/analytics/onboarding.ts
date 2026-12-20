export const ONBOARDING_TASKS = [
	{
		key: "connect_shopify",
		label: "Connect your Shopify store",
		href: "/settings/store",
	},
	{
		key: "connect_ai",
		label: "Connect Claude or ChatGPT",
		href: "/settings/guidance",
	},
	{ key: "connect_email", label: "Connect email", href: "/settings/inboxes" },
	{
		key: "connect_meta",
		label: "Connect Meta (Facebook and Instagram)",
		href: "/integrations",
	},
	{ key: "invite_team", label: "Invite your team", href: "/settings" },
	{
		key: "review_ai",
		label: "Review AI agent settings",
		href: "/settings/guidance",
	},
	{
		key: "teach_ai",
		label: "Teach your AI agent about your store",
		href: "/settings/guidance",
	},
	{ key: "customer_portal", label: "Set up customer portal", href: "/support" },
] as const;

export type OnboardingKey = (typeof ONBOARDING_TASKS)[number]["key"];

export type OnboardingSignals = {
	shopifyConnected: boolean;
	gmailConnected: boolean;
	inboxCount: number;
	memberCount: number;
	hasCatalog: boolean;
	playbookLength: number;
	completedKeys: string[];
};

export type OnboardingItem = {
	key: OnboardingKey;
	label: string;
	href: string;
	done: boolean;
	derived: boolean;
};

const KEYS = new Set<string>(ONBOARDING_TASKS.map((task) => task.key));

export function isOnboardingKey(value: string): value is OnboardingKey {
	return KEYS.has(value);
}

export function buildChecklist(signals: OnboardingSignals): OnboardingItem[] {
	const completed = new Set(signals.completedKeys);
	const derived = new Set<OnboardingKey>();
	if (signals.shopifyConnected) derived.add("connect_shopify");
	if (signals.gmailConnected || signals.inboxCount > 0) derived.add("connect_email");
	if (signals.memberCount > 1) derived.add("invite_team");
	if (signals.hasCatalog || signals.playbookLength > 400) derived.add("teach_ai");

	return ONBOARDING_TASKS.map((task) => ({
		key: task.key,
		label: task.label,
		href: task.href,
		derived: derived.has(task.key),
		done: derived.has(task.key) || completed.has(task.key),
	}));
}
