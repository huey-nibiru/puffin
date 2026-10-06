// Example only — merge this into your real app/main/page.tsx.
// Shown separately so it doesn't overwrite whatever else already lives there
// (auth checks, layout, etc.).

import { TicketQueueView } from "./queue/ticket-queue-view";
import { isQueueView, type QueueView } from "./_shared/queue-types";

type PageProps = {
	searchParams: Promise<{ ticket?: string; view?: string }>;
};

export default async function QueuePage({ searchParams }: PageProps) {
	const params = await searchParams;
	const view: QueueView = isQueueView(params.view) ? params.view : "open";

	return <TicketQueueView selectedTicketId={params.ticket} view={view} />;
}
