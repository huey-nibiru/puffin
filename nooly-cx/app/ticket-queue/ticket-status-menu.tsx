import type { TicketView } from "./queue-types";

type TicketStatusMenuProps = {
	status: TicketView;
};

export function TicketStatusMenu({ status }: TicketStatusMenuProps) {
	const label = queueStatusLabel(status);

	return (
		<span className="inline-flex items-center rounded-[5px] border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 text-[12px] font-medium text-zinc-700">
			{label}
		</span>
	);
}

export function queueStatusLabel(status: TicketView): string {
	switch (status) {
		case "snoozed":
			return "Snoozed";
		case "spam":
			return "Spam";
		case "closed":
			return "Closed";
		case "trash":
			return "Trash";
		default:
			return "Open";
	}
}
