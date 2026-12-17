import type { MailboxAddress } from "./addresses";

export type { MailboxAddress } from "./addresses";

export const SUPPORT_FROM_EMAIL = "hello@drinknooly.com";

export function isSupportMailbox(email: string | null | undefined): boolean {
	if (!email) return false;
	return email.trim().toLowerCase() === SUPPORT_FROM_EMAIL;
}

/** Display form: `Name <email>`, or the bare address when there is no name. */
export function formatMailboxLabel(person: MailboxAddress): string {
	const name = person.name?.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim() ?? "";
	if (!name || name.toLowerCase() === person.email.toLowerCase()) return person.email;
	return `${name} <${person.email}>`;
}

export function formatMailboxList(people: MailboxAddress[]): string {
	return people.map(formatMailboxLabel).join(", ");
}

/**
 * Cc list for a reply-all. The customer stays in To. Everyone else on the
 * latest message (sender, other To, Cc) is kept, except the support mailbox.
 * Bcc is never copied — replying would reveal those addresses.
 */
export function replyAllCc(
	toEmail: string,
	messages: {
		id?: string;
		fromEmail?: string | null;
		fromName?: string | null;
		to?: MailboxAddress[] | null;
		cc?: MailboxAddress[] | null;
		sentAt?: string | null;
	}[],
): MailboxAddress[] {
	const primary = toEmail.trim().toLowerCase();
	const latest = messages
		.filter((message) => {
			const id = message.id ?? "";
			return id !== "fallback" && !id.endsWith(":previous");
		})
		.sort((a, b) => (a.sentAt ?? "").localeCompare(b.sentAt ?? ""))
		.at(-1);
	if (!latest) return [];

	const people: MailboxAddress[] = [];
	const seen = new Set<string>();
	const add = (person: { email?: string | null; name?: string | null } | null | undefined) => {
		const email = person?.email?.trim().toLowerCase() ?? "";
		if (!email.includes("@") || isSupportMailbox(email) || email === primary || seen.has(email)) {
			return;
		}
		seen.add(email);
		const name = person?.name?.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim() ?? "";
		people.push({
			email,
			name: name && name.toLowerCase() !== email ? name : null,
		});
	};

	add({ email: latest.fromEmail, name: latest.fromName });
	for (const person of latest.to ?? []) add(person);
	for (const person of latest.cc ?? []) add(person);
	return people;
}
