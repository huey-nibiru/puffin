import { OpenMailView, threadIdForTicket } from "@/app/ticket-queue/open-mail/open-mail-view";
import {
	parseOpenMailSearchParams,
	type MailListLocation,
} from "@/app/ticket-queue/open-mail/open-mail-params";
import { parseWorkflowListParams } from "@/app/ticket-queue/order-updates/list-params";
import { OrderUpdatesView } from "@/app/ticket-queue/order-updates/order-updates-view";
import { isQueueView, type QueueView } from "@/app/ticket-queue/_shared/queue-types";
import { readTicketViewQuery } from "@/app/ticket-queue/queue/ticket-view-filters";
import { auth } from "@/lib/auth";
import { Sidebar } from "@/app/ticket-queue/shell/sidebar";

type MainPageProps = {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function one(value: string | string[] | undefined): string | undefined {
	if (Array.isArray(value)) return value[0];
	return value;
}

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
	const ticketId = one(params.ticket);
	const search = one(params.q)?.trim() ?? "";
	const viewParam = one(params.view);
	const view: QueueView = isQueueView(viewParam) ? viewParam : "open";
	const savedView = search
		? null
		: readTicketViewQuery({
				saved: one(params.saved),
				name: one(params.name),
				assigned: one(params.assigned),
				priority: one(params.priority),
				status: one(params.status),
				category: one(params.category),
			});
	let mailParams = parseOpenMailSearchParams(params);
	if (!mailParams.thread && ticketId) {
		const threadId = await threadIdForTicket(ticketId);
		if (threadId) mailParams = { ...mailParams, thread: threadId };
	}
	const location: MailListLocation = {
		queueView: view === "order-updates" ? "open" : view,
		search,
		saved: savedView?.query ?? null,
		filter: savedView?.filter ?? null,
		board: one(params.board) === "comments" ? "comments" : null,
	};

	return (
		<div className="flex h-dvh overflow-hidden bg-canvas font-sans">
			<Sidebar
				activeView={search || savedView ? null : view}
				activeSavedViewId={savedView?.query.saved ?? null}
				activeBoard={location.board ?? null}
			/>

			<div className="flex min-h-0 min-w-0 flex-1 flex-col">
				<main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface">
					{view === "order-updates" ? (
						<OrderUpdatesView
							query={parseWorkflowListParams({
								wsort: one(params.wsort),
								wstatus: one(params.wstatus),
								wtype: one(params.wtype),
								wmatch: one(params.wmatch),
							})}
						/>
					) : (
						<OpenMailView params={mailParams} location={location} />
					)}
				</main>
			</div>
		</div>
	);
}
