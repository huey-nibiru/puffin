import { TicketQueueView } from "@/app/ticket-queue/ticket-queue-view";
import {
	QUEUE_FILTERS,
	type QueueFilter,
} from "@/app/ticket-queue/queue-types";
import { auth } from "@/lib/auth";
import { Sidebar } from "@/app/ticket-queue/sidebar";

type MainPageProps = {
	searchParams: Promise<{ ticket?: string; filter?: string; q?: string }>;
};

export default async function MainPage({ searchParams }: MainPageProps) {
	const session = await auth();

	if (!session?.hasAccess) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-white">
				<p className="text-sm font-medium tracking-wide text-black">
					ACCESS DENIED
				</p>
			</div>
		);
	}

	const params = await searchParams;
	const filter: QueueFilter = QUEUE_FILTERS.includes(
		params.filter as QueueFilter,
	)
		? (params.filter as QueueFilter)
		: "all";

	return (
		<div className="flex h-screen bg-[#FAF7EF] font-sans">
			<Sidebar activeLabel="Queue" />

			<div className="flex min-h-0 flex-1 flex-col">
				<main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
					<TicketQueueView
						selectedTicketId={params.ticket}
						filter={filter}
						search={params.q}
					/>
				</main>
			</div>
		</div>
	);
}
