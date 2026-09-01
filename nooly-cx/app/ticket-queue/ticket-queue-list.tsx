import { getQueueTickets } from "./queries";
import { TicketQueueRow } from "./ticket-queue-row";
import type { QueueView } from "./queue-types";

type TicketQueueListProps = {
	selectedTicketId?: string;
	view?: QueueView;
};

export async function TicketQueueList({
	selectedTicketId,
	view = "open",
}: TicketQueueListProps) {
	const tickets = await getQueueTickets(view);

	return (
		<div className="flex h-full w-[380px] shrink-0 flex-col border-r border-zinc-200 bg-white">
			<div className="flex items-center justify-between px-4 py-2.5 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				<span>
					{view === "mine" ? "My tickets" : "Queue"} · {tickets.length}
				</span>
				<span>Newest first</span>
			</div>

			{tickets.length === 0 ? (
				<div className="px-4 py-10 text-center text-sm text-zinc-500">
					{view === "mine"
						? "No tickets assigned to you."
						: "No tickets match this view."}
				</div>
			) : (
				<ul className="flex-1 overflow-y-auto">
					{tickets.map((ticket) => (
						<TicketQueueRow
							key={ticket.id}
							ticket={ticket}
							isSelected={ticket.id === selectedTicketId}
							view={view}
						/>
					))}
				</ul>
			)}

			<div className="flex items-center gap-4 border-t border-zinc-200 px-4 py-2.5 text-[11px] text-zinc-400">
				<Legend swatchClassName="bg-[#D9F24A]" label="waiting on you" />
				<Legend swatchClassName="border border-dashed border-red-400" label="unmatched" />
				<Legend swatchClassName="bg-zinc-200" label="reply only" />
			</div>
		</div>
	);
}

function Legend({ swatchClassName, label }: { swatchClassName: string; label: string }) {
	return (
		<span className="flex items-center gap-1.5">
			<span className={`h-2 w-2 rounded-sm ${swatchClassName}`} />
			{label}
		</span>
	);
}
