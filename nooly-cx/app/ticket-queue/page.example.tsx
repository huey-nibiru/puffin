// Example only — merge this into your real app/main/page.tsx.
// Shown separately so it doesn't overwrite whatever else already lives there
// (auth checks, layout, etc.).

import { TicketQueueView } from "./ticket-queue-view";
import { QUEUE_FILTERS, type QueueFilter } from "./queue-types";

type PageProps = {
	searchParams: Promise<{ ticket?: string; filter?: string; q?: string }>;
};

export default async function QueuePage({ searchParams }: PageProps) {
	const params = await searchParams;
	const filter: QueueFilter = QUEUE_FILTERS.includes(params.filter as QueueFilter)
		? (params.filter as QueueFilter)
		: "all";

	return (
		<TicketQueueView
			selectedTicketId={params.ticket}
			filter={filter}
			search={params.q}
		/>
	);
}
