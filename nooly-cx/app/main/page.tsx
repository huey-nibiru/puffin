import { TicketQueueView } from "@/app/ticket-queue/ticket-queue-view";
import { isQueueView, type QueueView } from "@/app/ticket-queue/queue-types";
import { auth } from "@/lib/auth";
import { Sidebar } from "@/app/ticket-queue/sidebar";

type MainPageProps = {
	searchParams: Promise<{
		ticket?: string;
		view?: string;
	}>;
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
	const view: QueueView = isQueueView(params.view) ? params.view : "open";

	return (
		<div className="flex h-screen overflow-hidden bg-[#FAF7EF] font-sans">
			<Sidebar activeView={view} />

			<div className="flex min-h-0 flex-1 flex-col">
				<main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
					<TicketQueueView selectedTicketId={params.ticket} view={view} />
				</main>
			</div>
		</div>
	);
}
