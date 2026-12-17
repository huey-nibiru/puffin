import { formatCurrency } from "@/app/ticket-queue/_shared/format";

type EmailCount = {
	label: string;
	count: number;
};

type ShopifyFacts = {
	orderCount: number;
	lifetimeSpend: number;
	currencyCode: string | null;
	rfmGroup: string | null;
	subscriberStatus: string | null;
};

/**
 * One sentence to a short paragraph contrasting store habits with email history.
 * Used when a stored portrait has not written its own comparison yet.
 */
export function shopifyEmailComparison(input: {
	emailCount: number;
	countsByType: EmailCount[];
	followUpCount: number;
	shopify: ShopifyFacts | null;
	shopifyChecked: boolean;
}): string {
	const email = emailSentence(input);
	if (!input.shopifyChecked) {
		return `${email} Shopify has not been compared with that history yet.`;
	}
	if (!input.shopify) {
		return `Shopify has no purchase history for this email. ${email}`;
	}

	const shopify = shopifySentence(input.shopify);
	const contrast = contrastSentence(input);
	return [shopify, email, contrast].filter(Boolean).join(" ");
}

function shopifySentence(shopify: ShopifyFacts): string {
	const orders =
		shopify.orderCount === 1 ? "1 order" : `${shopify.orderCount} orders`;
	const spend = formatCurrency(
		shopify.lifetimeSpend,
		shopify.currencyCode ?? "USD",
	);
	const group = shopify.rfmGroup
		? `, in the ${formatToken(shopify.rfmGroup)} group`
		: "";
	const subscriber = subscriberPhrase(shopify.subscriberStatus);
	if (shopify.orderCount === 0) {
		return `Shopify has a profile with no orders${group}${subscriber}.`;
	}
	return `Shopify shows ${orders} and ${spend} lifetime${group}${subscriber}.`;
}

function emailSentence(input: {
	emailCount: number;
	countsByType: EmailCount[];
	followUpCount: number;
}): string {
	const volume =
		input.emailCount === 1 ? "1 email" : `${input.emailCount} emails`;
	const top = input.countsByType[0];
	const onlyType =
		top && top.count === input.emailCount
			? top.label.toLowerCase() === "other"
				? "classified as other"
				: top.label.toLowerCase()
			: null;
	const types = input.countsByType
		.slice(0, 3)
		.map((row) =>
			row.count === 1
				? `1 ${row.label.toLowerCase()}`
				: `${row.count} ${row.label.toLowerCase()}`,
		);
	const mix = onlyType
		? `, all ${onlyType}`
		: types.length > 0
			? `: ${joinAnd(types)}`
			: "";
	const followUps =
		input.followUpCount === 0
			? ""
			: input.followUpCount === 1
				? ", including 1 follow-up on an existing thread"
				: `, including ${input.followUpCount} follow-ups on an existing thread`;
	return `Email history is ${volume}${mix}${followUps}.`;
}

function contrastSentence(input: {
	emailCount: number;
	countsByType: EmailCount[];
	followUpCount: number;
	shopify: ShopifyFacts | null;
}): string | null {
	const orders = input.shopify?.orderCount ?? 0;
	if (orders >= 3 && input.emailCount <= 1) {
		return "They rarely write in compared with how often they order.";
	}
	if (input.emailCount >= 3 && orders <= 1) {
		return "They write in more often than they buy.";
	}
	if (
		input.followUpCount > 0 &&
		input.followUpCount * 2 >= input.emailCount
	) {
		return "Most of that mail stays on one thread, rather than a new request each time.";
	}
	const top = input.countsByType[0];
	if (top && orders >= 2 && input.emailCount >= 2 && top.count * 2 >= input.emailCount) {
		return `The mail is weighted toward ${top.label.toLowerCase()} relative to that order history.`;
	}
	return null;
}

function subscriberPhrase(status: string | null): string {
	const value = status?.trim().toLowerCase() ?? "";
	if (!value) return "";
	if (value === "active" || value === "subscribed") {
		return ", and they are an active subscriber";
	}
	if (value.includes("never") || value === "not_subscribed" || value === "none") {
		return ", and they have never subscribed";
	}
	if (value.includes("cancel") || value.includes("inactive") || value === "expired") {
		return `, and their subscription is ${formatToken(status).toLowerCase()}`;
	}
	return `, and their subscription is ${formatToken(status).toLowerCase()}`;
}

function joinAnd(parts: string[]): string {
	if (parts.length <= 1) return parts[0] ?? "";
	if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
	return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
}

function formatToken(value: string | null): string {
	if (!value?.trim()) return "";
	return value
		.toLowerCase()
		.split(/[_\s]+/)
		.filter(Boolean)
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(" ");
}
