import {
	findOrdersByEmail,
	type ShopifyOrder,
} from "@/lib/shopify/orders";
import { customerIdentityForEmail } from "./contact-form";
import { emailBodyForTriage } from "./email-body";

/**
 * Deterministic (non-AI) pass to find plausible order matches for an email,
 * BEFORE we hand anything to Claude. We never want the model inventing an
 * order id — it only ever picks from a short list of real candidates we
 * fetched live from Shopify.
 *
 * Matching is by the customer's email. Contact-form notifications arrive
 * from Shopify's mailer, so the address is the Email field in the form.
 * If the subject/body also mentions an order number, those candidates are
 * sorted to the front of the list.
 */
export async function findCandidateOrders(email: {
	fromEmail: string;
	fromName?: string | null;
	subject: string | null;
	bodyText: string | null;
	bodyHtml?: string | null;
}): Promise<ShopifyOrder[]> {
	const customer = customerIdentityForEmail(email);
	const candidates = await findOrdersByEmail(customer.email, { first: 10 });
	if (candidates.length === 0) return [];

	const mentioned = new Set(
		extractOrderNumbers(
			`${email.subject ?? ""} ${emailBodyForTriage(email.bodyText, email.bodyHtml)}`,
		),
	);
	if (mentioned.size === 0) return candidates;

	return [...candidates].sort((a, b) => {
		const aHit = mentioned.has(a.orderName.replace(/^#/, "")) ? 0 : 1;
		const bHit = mentioned.has(b.orderName.replace(/^#/, "")) ? 0 : 1;
		return aHit - bHit;
	});
}

function extractOrderNumbers(text: string): string[] {
	// Matches "#1234", "order 1234", "order #1234", or a bare 4-6 digit
	// number — tune this against your actual order numbering scheme.
	const matches = text.match(/#?\b\d{3,6}\b/g) ?? [];
	return [...new Set(matches.map((m) => m.replace("#", "")))];
}
