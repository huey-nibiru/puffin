import type { Ticket } from "@/db/schema";
import { getTicketsForList } from "./queries";
import { TicketActionSelect } from "./ticket-action-select";

const STATUS_LABELS: Record<Ticket["status"], string> = {
	new: "New",
	analyzing: "Analyzing",
	awaiting_approval: "Awaiting approval",
	approved: "Approved",
	rejected: "Rejected",
	resolved: "Resolved",
	closed: "Closed",
};

function formatReceivedAt(isoDate: string) {
	return new Intl.DateTimeFormat("en-US", {
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
	}).format(new Date(isoDate));
}

export async function TicketsList() {
	const tickets = await getTicketsForList();

	return (
		<section className="mt-10">
			<div className="flex items-baseline justify-between gap-4">
				<h2 className="text-lg font-semibold tracking-tight text-black">
					Tickets
				</h2>
				<p className="text-sm text-zinc-500">{tickets.length} total</p>
			</div>

			{tickets.length === 0 ? (
				<div className="mt-4 rounded-xl border border-zinc-200 bg-white px-4 py-8 text-center">
					<p className="text-sm text-zinc-600">No tickets yet.</p>
				</div>
			) : (
				<ul className="mt-4 divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white">
					{tickets.map((ticket, index) => (
						<li
							key={ticket.id}
							className="grid gap-4 px-4 py-4 sm:grid-cols-[2.5rem_minmax(0,1fr)_140px_minmax(0,220px)] sm:items-center">
							<span className="font-mono text-sm tabular-nums text-zinc-400">
								{index + 1}
							</span>

							<div className="min-w-0">
								<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
									<p className="truncate text-sm font-medium text-black">
										{ticket.customerName ?? ticket.customerEmail}
									</p>
									<span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600">
										{STATUS_LABELS[ticket.status]}
									</span>
								</div>
								<p className="mt-1 truncate text-sm text-zinc-600">
									{ticket.subject ?? "No subject"}
								</p>
								<p className="mt-1 text-xs text-zinc-500">
									{ticket.customerName ? ticket.customerEmail : null}
									{ticket.customerName ? " · " : null}
									{formatReceivedAt(ticket.receivedAt)}
								</p>
							</div>

							<p className="text-xs font-medium uppercase tracking-wide text-zinc-500 sm:text-right">
								Action
							</p>

							<TicketActionSelect
								ticketId={ticket.id}
								selectedActionType={ticket.selectedActionType}
							/>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
