import Link from "next/link";
import type { MailListLocation } from "./open-mail-params";

const CHIPS = [
	{ id: "mine", label: "Mine", href: "/main?view=mine" },
	{
		id: "unassigned",
		label: "Unassigned",
		href: "/main?view=open&saved=unassigned&assigned=unassigned&name=Unassigned",
	},
	{ id: "all", label: "All", href: "/main?view=open" },
] as const;

export function AssignmentChips({ location }: { location: MailListLocation }) {
	const assigned = location.filter?.assigned_to;
	const active =
		location.board === "comments"
			? null
			: location.queueView === "mine"
				? "mine"
				: assigned === "unassigned"
					? "unassigned"
					: location.queueView === "open" && !location.search && !location.saved
						? "all"
						: null;

	return (
		<div className="flex items-center gap-1" role="group" aria-label="Assignment">
			{CHIPS.map((chip) => {
				const selected = active === chip.id;
				return (
					<Link
						key={chip.id}
						href={chip.href}
						aria-current={selected ? "page" : undefined}
						className={`rounded-full px-2.5 py-1 text-[12px] font-medium ${
							selected
								? "bg-zinc-200 text-foreground"
								: "text-zinc-500 hover:bg-zinc-100 hover:text-foreground"
						}`}>
						{chip.label}
					</Link>
				);
			})}
		</div>
	);
}
