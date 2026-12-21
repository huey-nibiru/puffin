import { OpenMailView, threadIdForTicket } from "@/app/ticket-queue/open-mail/open-mail-view";
import {
	isOpenTicketsLocation,
	parseOpenMailSearchParams,
	type MailListLocation,
} from "@/app/ticket-queue/open-mail/open-mail-params";
import { parseWorkflowListParams } from "@/app/ticket-queue/order-updates/list-params";
import { OrderUpdatesView } from "@/app/ticket-queue/order-updates/order-updates-view";
import { isQueueView, type QueueView } from "@/app/ticket-queue/_shared/queue-types";
import { readTicketViewQuery } from "@/app/ticket-queue/queue/ticket-view-filters";
import { auth } from "@/lib/auth";
import { DeskFrame } from "@/app/home/desk/frame";
import type { Metadata } from "next";

type MainPageProps = {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function one(value: string | string[] | undefined): string | undefined {
	if (Array.isArray(value)) return value[0];
	return value;
}

export async function generateMetadata({
	searchParams,
}: MainPageProps): Promise<Metadata> {
	const params = await searchParams;
	const view = one(params.view);
	const savedName = one(params.name)?.trim();
	const title =
		view === "spam"
			? "Spam"
			: view === "trash"
				? "Trash"
				: view === "snoozed"
					? "Pending"
					: view === "closed"
						? "Resolved tickets"
						: view === "order-updates"
							? "Order updates"
							: one(params.label)
								? "Label"
								: savedName
									? savedName
									: one(params.saved) === "unassigned"
										? "Unassigned"
										: one(params.istatus) === "all"
											? "All conversations"
											: "Open tickets";
	return { title };
}

export default async function MainPage({ searchParams }: MainPageProps) {
	const params = await searchParams;
	const session = await auth();

	if (!session?.user) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-surface">
				<p className="text-sm font-medium tracking-wide text-foreground">
					ACCESS DENIED
				</p>
			</div>
		);
	}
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
		unscoped: one(params.istatus) === "all",
		channel: one(params.channel) === "gmail" ? "gmail" : "",
		inboxId: one(params.inbox) ?? "",
		labelId: one(params.label) ?? "",
	};

	const mailTitle =
		view === "spam"
				? "Spam"
				: view === "trash"
					? "Trash"
					: view === "snoozed"
					? "Pending"
					: view === "closed"
						? "Resolved tickets"
						: view === "order-updates"
							? "Order updates"
							: location.labelId
								? "Label"
								: savedView?.query.name
									? savedView.query.name
									: location.unscoped
							? "All conversations"
							: "Open tickets";
	// Which home-shell item this queue belongs to.
	const mailActive = isOpenTicketsLocation(location)
		? "open"
		: view === "spam"
				? "spam"
				: view === "trash"
					? "trash"
					: view === "snoozed"
					? "pending"
					: view === "closed"
						? "resolved"
						: "conversations";

	return (
		<DeskFrame
			title={mailTitle}
			active={mailActive}
			inboxChannel={location.channel || ""}
			activeInboxId={one(params.inbox) ?? ""}
			fill
			showHeader={view === "order-updates"}>
			{view === "order-updates" ? (
				<div className="flex min-h-0 min-w-0 flex-1 flex-col">
					<main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface">
						<OrderUpdatesView
							query={parseWorkflowListParams({
								wsort: one(params.wsort),
								wstatus: one(params.wstatus),
								wtype: one(params.wtype),
								wmatch: one(params.wmatch),
							})}
						/>
					</main>
				</div>
			) : (
				<main className="flex min-h-0 min-w-0 flex-1 bg-background p-2">
					<div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-zinc-200 bg-surface-muted shadow-[0_1px_2px_rgba(24,24,27,0.04),0_8px_24px_rgba(48,40,80,0.06)]">
						<OpenMailView params={mailParams} location={location} />
					</div>
				</main>
			)}
		</DeskFrame>
	);
}
