import {
	customerIdentityForEmail,
	SHOPIFY_CONTACT_FROM,
} from "@/lib/triage/contact-form";
import { isDamagedOrderAlertEmail } from "@/lib/triage/damaged-order-alert";
import { currentBrand } from "@/lib/workspace";

/** Support mailbox. Context is never keyed by this address. */
export const NOOLY_SUPPORT_EMAIL = "hello@drinknooly.com";

export function supportMailboxAddresses(): string[] {
	const addresses = new Set<string>([NOOLY_SUPPORT_EMAIL]);
	const brand = currentBrand();
	if (brand?.supportFromEmail) {
		addresses.add(brand.supportFromEmail.trim().toLowerCase());
	}
	if (brand?.gmailMailbox) {
		addresses.add(brand.gmailMailbox.trim().toLowerCase());
	}
	return [...addresses];
}

export function isSupportMailbox(email: string | null | undefined): boolean {
	if (!email) return false;
	return supportMailboxAddresses().includes(email.trim().toLowerCase());
}

/** Addresses that must not own a context row. */
export function isContextSkippedEmail(email: string | null | undefined): boolean {
	if (!email?.trim()) return true;
	const value = email.trim().toLowerCase();
	if (value === SHOPIFY_CONTACT_FROM) return true;
	return isSupportMailbox(value);
}

/**
 * The person who wrote in. Contact-form notifications resolve to the form
 * customer. A follow-up from the support mailbox or Shopify's mailer is
 * attributed to the ticket customer. Damaged-order alerts and the skipped
 * mailboxes themselves return null.
 */
export function contextCustomerEmail(input: {
	fromEmail: string;
	fromName?: string | null;
	bodyText?: string | null;
	bodyHtml?: string | null;
	subject?: string | null;
	followUp: boolean;
	ticketCustomerEmail?: string | null;
}): string | null {
	if (isDamagedOrderAlertEmail({ subject: input.subject ?? null })) return null;

	const from = input.fromEmail.trim().toLowerCase();
	const identity = customerIdentityForEmail({
		fromEmail: input.fromEmail,
		fromName: input.fromName,
		bodyText: input.bodyText,
		bodyHtml: input.bodyHtml,
	});
	const mailbox = isSupportMailbox(from) || from === SHOPIFY_CONTACT_FROM;
	let customer = identity.email;

	if (input.followUp && mailbox) {
		if (from === SHOPIFY_CONTACT_FROM && identity.email !== SHOPIFY_CONTACT_FROM) {
			customer = identity.email;
		} else {
			customer = input.ticketCustomerEmail?.trim().toLowerCase() || "";
		}
	}

	if (isContextSkippedEmail(customer)) return null;
	if (customer.length > 320) return null;
	return customer;
}
