export type TicketRemark = {
	id: string;
	body: string;
	createdAt: string | null;
};

const ENTRY_SEPARATOR = "\n\n---\n\n";
const TIMESTAMP_PREFIX = /^\[(\d{4}-\d{2}-\d{2}T[^\]]+)\]\n?/;

export function parseTicketRemarks(raw: string | null | undefined): TicketRemark[] {
	if (!raw?.trim()) return [];

	return raw
		.split(ENTRY_SEPARATOR)
		.map((chunk, index) => {
			const trimmed = chunk.trim();
			if (!trimmed) return null;
			const match = TIMESTAMP_PREFIX.exec(trimmed);
			if (match) {
				return {
					id: `${match[1]}-${index}`,
					createdAt: match[1],
					body: trimmed.slice(match[0].length).trim(),
				};
			}
			return {
				id: `legacy-${index}`,
				createdAt: null,
				body: trimmed,
			};
		})
		.filter((entry): entry is TicketRemark => Boolean(entry?.body));
}

export function appendTicketRemark(
	raw: string | null | undefined,
	body: string,
	at: Date = new Date(),
): string {
	const next: TicketRemark = {
		id: at.toISOString(),
		createdAt: at.toISOString(),
		body: body.trim(),
	};
	const entries = [...parseTicketRemarks(raw), next].filter((entry) => entry.body);
	return entries
		.map((entry) =>
			entry.createdAt ? `[${entry.createdAt}]\n${entry.body}` : entry.body,
		)
		.join(ENTRY_SEPARATOR);
}
