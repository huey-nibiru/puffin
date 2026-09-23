import { TicketQueueView } from "@/app/ticket-queue/ticket-queue-view";
import {
	isQueueSort,
	isQueueView,
	type QueueSort,
	type QueueView,
} from "@/app/ticket-queue/queue-types";
import { auth } from "@/lib/auth";
import { Sidebar } from "@/app/ticket-queue/sidebar";

type MainPageProps = {
	searchParams: Promise<{
		ticket?: string;
		view?: string;
		sort?: string;
		q?: string;
	}>;
};

export default async function MainPage({ searchParams }: MainPageProps) {
	const session = await auth();

	if (!session?.hasAccess) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-surface">
				<p className="text-sm font-medium tracking-wide text-foreground">
					ACCESS DENIED
				</p>
			</div>
		);
	}

	const params = await searchParams;
	const search = params.q?.trim() ?? "";
	const view: QueueView = isQueueView(params.view) ? params.view : "open";
	const sort: QueueSort = isQueueSort(params.sort) ? params.sort : "newest";

	return (
		<div className="flex h-dvh overflow-hidden bg-canvas font-sans">
			<Sidebar activeView={search ? null : view} />

			<div className="flex min-h-0 min-w-0 flex-1 flex-col">
				<main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface">
					<TicketQueueView
						selectedTicketId={params.ticket}
						view={view}
						sort={sort}
						search={search}
					/>
				</main>
			</div>
		</div>
	);
}
