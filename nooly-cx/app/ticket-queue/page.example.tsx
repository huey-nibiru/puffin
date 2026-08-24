// Example only — merge this into your real app/main/page.tsx.
// Shown separately so it doesn't overwrite whatever else already lives there
// (auth checks, layout, etc.).

import { TicketQueueView } from "./ticket-queue-view";
import { isTicketView, type TicketView } from "./queue-types";

type PageProps = {
	searchParams: Promise<{ ticket?: string; view?: string }>;
};

export default async function QueuePage({ searchParams }: PageProps) {
	const params = await searchParams;
	const view: TicketView = isTicketView(params.view) ? params.view : "open";

	return <TicketQueueView selectedTicketId={params.ticket} view={view} />;
}
