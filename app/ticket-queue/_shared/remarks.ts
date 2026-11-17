import type { TicketRemark } from "./queue-types";

const ENTRY_SEPARATOR = "\n\n---\n\n";
const HEADER_PREFIX =
	/^\[(\d{4}-\d{2}-\d{2}T[^\]]+)\](?:[ \t]+([^\n]+))?\n?/;

export function parseTicketRemarks(
	raw: string | null | undefined,
): TicketRemark[] {
	if (!raw?.trim()) return [];

	return raw
		.split(ENTRY_SEPARATOR)
		.map((chunk, index): TicketRemark | null => {
			const trimmed = chunk.trim();
			if (!trimmed) return null;
			const match = HEADER_PREFIX.exec(trimmed);
			if (match) {
				const authorName = match[2]?.trim() || null;
				return {
					id: `${match[1]}-${index}`,
					createdAt: match[1],
					authorName,
					body: trimmed.slice(match[0].length).trim(),
				};
			}
			return {
				id: `legacy-${index}`,
				createdAt: null,
				authorName: null,
				body: trimmed,
			};
		})
		.filter((entry): entry is TicketRemark => Boolean(entry?.body));
}

export function appendTicketRemark(
	raw: string | null | undefined,
	body: string,
	at: Date = new Date(),
	authorName: string | null = null,
): string {
	const next: TicketRemark = {
		id: at.toISOString(),
		createdAt: at.toISOString(),
		authorName: authorName?.trim() || null,
		body: body.trim(),
	};
	const entries = [...parseTicketRemarks(raw), next].filter((entry) => entry.body);
	return entries.map(serializeRemark).join(ENTRY_SEPARATOR);
}

function serializeRemark(entry: TicketRemark): string {
	if (!entry.createdAt) return entry.body;
	const author = entry.authorName?.replace(/\s+/g, " ").trim();
	return author
		? `[${entry.createdAt}] ${author}\n${entry.body}`
		: `[${entry.createdAt}]\n${entry.body}`;
}
