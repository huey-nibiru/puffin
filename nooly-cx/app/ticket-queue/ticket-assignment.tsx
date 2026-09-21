import { formatAssigneeName, formatInitials } from "./format";
import type { TicketAssignee } from "./queue-types";

type TicketAssignmentProps = {
	assignedTo: TicketAssignee | null;
};

export function TicketAssignment({ assignedTo }: TicketAssignmentProps) {
	const label = assignedTo ? formatAssigneeName(assignedTo) : "Unassigned";
	const bubbleClass = `inline-flex max-w-[160px] items-center gap-1.5 rounded-[5px] border py-0.5 pl-0.5 pr-2 text-[12px] font-medium sm:max-w-[220px] ${
		assignedTo
			? "border-zinc-200 bg-zinc-50 text-zinc-700"
			: "border-[#d7dbff] bg-accent-soft text-accent"
	}`;

	return (
		<span className={bubbleClass} title={label}>
			<AssigneeAvatar name={assignedTo ? label : null} />
			<span className="truncate">{label}</span>
		</span>
	);
}

export function AssigneeAvatar({ name }: { name: string | null }) {
	return (
		<span
			className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold ${
				name ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-400"
			}`}>
			{name ? formatInitials(name) : "?"}
		</span>
	);
}
