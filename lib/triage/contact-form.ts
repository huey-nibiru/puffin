import { emailBodyForTriage } from "./email-body";

/** Shopify's storefront contact-form notification sender. */
export const SHOPIFY_CONTACT_FROM = "mailer@shopify.com";

const STORE_ADDRESSES = new Set([
	SHOPIFY_CONTACT_FROM,
	"hello@drinknooly.com",
]);

const NOTIFIER_NAMES = new Set(["shopify", "nooly (shopify)"]);

const EMAIL_PATTERN = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;

export type ContactFormCustomer = {
	email: string;
	name: string | null;
};

export type InboundEmailIdentity = {
	fromEmail: string;
	fromName?: string | null;
	bodyText?: string | null;
	bodyHtml?: string | null;
};

/**
 * Customer name and email for a stored message. Shopify contact-form
 * notifications are sent from mailer@shopify.com; the person who wrote in
 * is the Email and Name fields in the form body.
 */
export function customerIdentityForEmail(
	email: InboundEmailIdentity,
): ContactFormCustomer {
	const fromEmail = email.fromEmail.trim().toLowerCase();
	const form =
		fromEmail === SHOPIFY_CONTACT_FROM
			? parseShopifyContactForm(email.bodyText, email.bodyHtml)
			: null;
	if (form) return form;
	return {
		email: fromEmail,
		name: email.fromName?.trim() || null,
	};
}

export function isNotifierDisplayName(name: string | null | undefined): boolean {
	if (!name?.trim()) return true;
	return NOTIFIER_NAMES.has(name.trim().toLowerCase());
}

/** True when the address is Shopify's contact-form mailer, not a customer. */
export function isShopifyContactMailer(email: string | null | undefined): boolean {
	return email?.trim().toLowerCase() === SHOPIFY_CONTACT_FROM;
}

/** Reads the Email and Name fields from a Shopify contact-form notification. */
export function parseShopifyContactForm(
	bodyText: string | null | undefined,
	bodyHtml?: string | null,
): ContactFormCustomer | null {
	const text = emailBodyForTriage(bodyText, bodyHtml)
		.replace(/\r\n/g, "\n")
		.replace(/\r/g, "\n");
	if (!/online store['’]s contact form/i.test(text)) return null;

	const preamble = text.split(/\n\s*Body\s*:/i)[0] ?? text;
	const email = normalizeEmail(labeledValue(preamble, "Email"));
	if (!email || STORE_ADDRESSES.has(email)) return null;

	const name = cleanName(labeledValue(preamble, "Name"));
	return { email, name };
}

function labeledValue(text: string, label: string): string | null {
	const lines = text.split("\n");
	const pattern = new RegExp(`^${label}\\s*:\\s*(.*)$`, "i");
	for (let i = 0; i < lines.length; i++) {
		const match = pattern.exec(lines[i].trim());
		if (!match) continue;
		const inline = match[1].trim();
		if (inline) return inline;
		for (let j = i + 1; j < lines.length; j++) {
			const next = lines[j].trim();
			if (next) return next;
		}
	}
	return null;
}

function normalizeEmail(value: string | null): string | null {
	if (!value) return null;
	const match = value.match(EMAIL_PATTERN);
	if (!match) return null;
	const email = match[0].toLowerCase();
	if (email.length > 320) return null;
	return email;
}

function cleanName(value: string | null): string | null {
	if (!value) return null;
	const name = value.replace(/\s+/g, " ").trim();
	if (!name || name.length > 255) return null;
	if (EMAIL_PATTERN.test(name)) return null;
	if (/^(email|phone|country code|body)\b/i.test(name)) return null;
	return name;
}
