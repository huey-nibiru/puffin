export type AgentGuidanceSeed = {
	slug: string;
	name: string;
	trigger: string;
	instructions: string;
	escalation: string;
	enabled: boolean;
	requiresApproval: boolean;
};

export const DEFAULT_GENERAL_RULES =
	"No em dashes. One apology, then the fix. Never invent tracking, refunds, or order details. Do not promise a delivery date tracking does not support.";

export const SEEDED_GUIDANCE: AgentGuidanceSeed[] = [
	{
		slug: "wismo",
		name: "Where is my order",
		trigger:
			"Customer asks where their order is, when it will arrive, or why tracking has not moved.",
		instructions: [
			"Scenario 1: No tracking yet.",
			"If the order is less than 2 business days old, say tracking appears after dispatch and ask them to check back.",
			"If the order is more than 2 business days old with no tracking, escalate.",
			"Scenario 2: Tracking exists and is moving.",
			"Share the last scan and the tracking link. Do not promise a delivery date.",
			"Scenario 3: No movement for 5 or more days, misrouted, or label created and never picked up.",
			"Propose a replacement of the missing units.",
			"Scenario 4: Marked delivered in the last 24 hours.",
			"Ask them to check the mailbox and neighbors. Offer a replacement if it is still missing tomorrow.",
			"Scenario 5: Marked delivered 48 or more hours ago and still missing.",
			"Propose a replacement. Do not argue about the scan.",
		].join("\n"),
		escalation:
			"Escalate when tracking is missing after 2 business days, or the customer has already asked twice.",
		enabled: true,
		requiresApproval: true,
	},
	{
		slug: "damaged-item",
		name: "Damaged item",
		trigger:
			"Customer reports a product arrived damaged, broken, leaked, crushed, or otherwise unsafe to use.",
		instructions: [
			"Run damage intake before any shop change.",
			"Validate the photo on the thread. Status is missing_photo, unusable_photo, damage_visible, not_damage, or needs_human.",
			"If there is no usable photo, ask for a photo. Do not say damage was confirmed.",
			"If the matched order has more than one unit, or the customer did not name flavors and quantities, ask which bottles broke.",
			"List only the matched order lines: customer-facing name, SKU when present, and ordered quantity.",
			"If no order matched, ask which order and which bottles. Do not list SKUs from a guess.",
			"If the order has exactly one unit, skip which-bottles and only request a photo when needed.",
			"When the photo shows damage and units are known, propose a replacement of those units only, with no return.",
			"Propose a refund of those units only if the customer asked for a refund or disliked the product.",
			"Include the broken-glass safety line only after a replacement is actually proposed.",
			"Fill-level tickets: check the photo for Almond Croissant or Blueberry Pancake sitting high. Sticky neck or syrup in the box is a leak and follows this damage path.",
		].join("\n"),
		escalation:
			"Escalate for injury, allergen, illness, or when the photo cannot be assessed. A second or third replacement for the same customer needs a person.",
		enabled: true,
		requiresApproval: true,
	},
	{
		slug: "missing-item",
		name: "Missing item",
		trigger:
			"Customer says an item from their order was missing from the box.",
		instructions: [
			"Check the matched order before drafting.",
			"If the item was on the order, propose a replacement of the missing units only. One missing bottle from a line of 2 is quantity 1.",
			"If the item was never ordered, explain warmly and offer a purchase link. Do not imply they are wrong.",
			"If they did not say which item or how many, ask using the matched order lines.",
		].join("\n"),
		escalation:
			"Escalate when a second box may still be in transit and the facts are unclear.",
		enabled: true,
		requiresApproval: true,
	},
	{
		slug: "refund-request",
		name: "Refund request",
		trigger: "Customer asks for a refund, or says they did not like the product.",
		instructions: [
			"Replace by default when the issue is damage or a missing item.",
			"Propose a refund only when the customer asked, or they did not like the product.",
			"Refund the named units. If units are unknown, ask which items.",
			"Do not refund an order that was already refunded.",
			"Taste complaints: refund, no return. Do not argue about flavor.",
		].join("\n"),
		escalation:
			"Escalate chargebacks, legal threats, and public complaints. Any refund still waits for a person to confirm.",
		enabled: true,
		requiresApproval: true,
	},
	{
		slug: "subscription",
		name: "Subscription",
		trigger:
			"Customer wants to pause, skip, or cancel a subscription, or asks why a subscription is missing from the Shopify account page.",
		instructions: [
			"Subscriptions live in Recharge, not Shopify. Do not refund or cancel a Shopify order for a subscription change.",
			"Propose pause when they want a break. Propose cancel when they want to stop.",
			"An empty subscription tab in the Shopify account page is normal.",
		].join("\n"),
		escalation: "Escalate prepaid or unclear billing disputes.",
		enabled: true,
		requiresApproval: true,
	},
	{
		slug: "safety-allergen",
		name: "Safety or allergen",
		trigger:
			"Customer asks about allergens, illness, injury, shared facilities, or product safety.",
		instructions: [
			"Escalate. Never guess.",
			"Do not propose a refund or replacement.",
			"If the store does not know the facility answer, say a person will confirm.",
		].join("\n"),
		escalation:
			"Always hand to a person for celiac, allergy, illness, injury, chargeback, lawyer, wholesale, or press.",
		enabled: true,
		requiresApproval: true,
	},
];

export function formatGuidanceForPrompt(
	rows: Array<{
		name: string;
		trigger: string;
		instructions: string;
		escalation: string;
		enabled: boolean;
	}>,
): string {
	const enabled = rows.filter((row) => row.enabled);
	if (!enabled.length) return "(no enabled guidance)";
	return enabled
		.map((row) =>
			[
				`Guidance: ${row.name}`,
				`Trigger: ${row.trigger}`,
				"Instructions:",
				row.instructions,
				`Escalation: ${row.escalation}`,
			].join("\n"),
		)
		.join("\n\n");
}
