export type IntegrationGroup = "Applications" | "Sales channels";

export type IntegrationOption = {
	id: string;
	name: string;
	group: IntegrationGroup;
	description: string;
	loginUrl: string;
};

export const INTEGRATION_GROUPS: IntegrationGroup[] = [
	"Applications",
	"Sales channels",
];

/** Apps and sales channels that can feed the ticket queue. */
export const INTEGRATIONS: IntegrationOption[] = [
	{
		id: "klaviyo",
		name: "Klaviyo",
		group: "Applications",
		description: "Campaign and flow replies land in the ticket queue.",
		loginUrl: "https://www.klaviyo.com/login",
	},
	{
		id: "recharge",
		name: "Recharge",
		group: "Applications",
		description: "Subscription changes can be handled from a ticket.",
		loginUrl: "https://admin.rechargeapps.com/admin/login",
	},
	{
		id: "gmail",
		name: "Gmail",
		group: "Applications",
		description:
			"Pulls hello@drinknooly.com into the ticket queue. Reconnect after a Google password change.",
		loginUrl: "/api/gmail/connect?next=%2Fintegrations%3Fapp%3Dgmail",
	},
	{
		id: "slack",
		name: "Slack",
		group: "Applications",
		description:
			"Sign in with Slack. Nooly connects you to the workspace and you can share a ticket into a channel you already belong to.",
		loginUrl: "/api/slack/connect?next=%2Fintegrations%3Fapp%3Dslack",
	},
	{
		id: "tiktok",
		name: "TikTok",
		group: "Sales channels",
		description: "TikTok Shop buyer messages become tickets.",
		loginUrl: "https://seller-us.tiktok.com/",
	},
	{
		id: "meta",
		name: "Meta",
		group: "Sales channels",
		description: "Facebook and Instagram messages become tickets.",
		loginUrl: "https://business.facebook.com/",
	},
	{
		id: "google",
		name: "Google",
		group: "Sales channels",
		description: "Google customer messages become tickets.",
		loginUrl: "https://accounts.google.com/",
	},
];
