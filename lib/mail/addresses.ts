export type MailboxAddress = {
	email: string;
	name: string | null;
};

export function parseFromHeader(from: string): MailboxAddress {
	const trimmed = from.trim();
	const angleMatch = trimmed.match(/^(?:"?([^"]*)"?\s)?<?([^>]+@[^>]+)>?$/);
	if (angleMatch) {
		const name = angleMatch[1]?.trim() || null;
		const email = cleanEmail(angleMatch[2]);
		return { email, name: name && name.toLowerCase() !== email ? name : null };
	}

	return { email: cleanEmail(trimmed), name: null };
}

function cleanEmail(value: string): string {
	return value.trim().toLowerCase().replace(/^mailto:/i, "");
}

/** Split an RFC 5322 address list on commas that are outside quotes and angles. */
export function splitAddressList(value: string): string[] {
	const parts: string[] = [];
	let current = "";
	let quoted = false;
	let angles = 0;

	for (const char of value.replace(/\s*\n\s*/g, " ")) {
		if (char === '"') {
			quoted = !quoted;
			current += char;
			continue;
		}
		if (!quoted && char === "<") {
			angles += 1;
			current += char;
			continue;
		}
		if (!quoted && char === ">" && angles > 0) {
			angles -= 1;
			current += char;
			continue;
		}
		if (!quoted && angles === 0 && char === ",") {
			if (current.trim()) parts.push(current.trim());
			current = "";
			continue;
		}
		current += char;
	}

	if (current.trim()) parts.push(current.trim());
	return parts;
}

export function parseAddressList(value: string | null | undefined): MailboxAddress[] {
	if (!value?.trim()) return [];
	const seen = new Set<string>();
	const people: MailboxAddress[] = [];
	for (const part of splitAddressList(value)) {
		const parsed = parseFromHeader(part);
		if (!parsed.email.includes("@") || parsed.email.includes(" ")) continue;
		if (seen.has(parsed.email)) continue;
		seen.add(parsed.email);
		people.push(parsed);
	}
	return people;
}
