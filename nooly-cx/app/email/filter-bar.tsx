import Link from "next/link";
import { SearchIcon } from "@/app/ticket-queue/icons";
import { CLASSIFICATION_STATUSES } from "./types";
import { STATUS_LABELS, inboxHref } from "./params";
import type { InboxParams } from "./types";

const fieldClass =
	"w-full rounded-lg border border-zinc-200 bg-surface px-2 py-1.5 text-[12px] text-foreground outline-none placeholder:text-zinc-400 focus:border-zinc-400";

export function FilterBar({ params }: { params: InboxParams }) {
	const filtered =
		Boolean(params.q || params.from || params.status || params.fromDate || params.toDate) ||
		params.sort !== "newest";

	return (
		<form action="/email" method="get" className="space-y-2 border-b border-zinc-200 px-3 py-3">
			{params.view !== "all" && <input type="hidden" name="view" value={params.view} />}
			{params.thread && <input type="hidden" name="thread" value={params.thread} />}
			<label className="relative block">
				<span className="sr-only">Search email</span>
				<SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
				<input
					type="search"
					name="q"
					defaultValue={params.q}
					placeholder="Search subject, people, or body"
					className={`${fieldClass} pl-8`}
				/>
			</label>
			<div className="grid grid-cols-2 gap-2">
				<label className="sr-only" htmlFor="email-sort">
					Sort
				</label>
				<select id="email-sort" name="sort" defaultValue={params.sort} className={fieldClass}>
					<option value="newest">Newest</option>
					<option value="oldest">Oldest</option>
				</select>
				<label className="sr-only" htmlFor="email-status">
					Status
				</label>
				<select
					id="email-status"
					name="status"
					defaultValue={params.status}
					className={fieldClass}>
					<option value="">Any status</option>
					{CLASSIFICATION_STATUSES.map((status) => (
						<option key={status} value={status}>
							{STATUS_LABELS[status]}
						</option>
					))}
				</select>
				<input
					type="search"
					name="from"
					defaultValue={params.from}
					placeholder="Sender"
					aria-label="Sender"
					className={`${fieldClass} col-span-2`}
				/>
				<input
					type="date"
					name="fromDate"
					defaultValue={params.fromDate}
					aria-label="From date"
					className={fieldClass}
				/>
				<input
					type="date"
					name="toDate"
					defaultValue={params.toDate}
					aria-label="To date"
					className={fieldClass}
				/>
			</div>
			<div className="flex items-center justify-between">
				<button
					type="submit"
					className="rounded-md bg-accent px-2.5 py-1 text-[12px] font-medium text-white hover:bg-accent-hover">
					Apply
				</button>
				{filtered && (
					<Link
						href={inboxHref(params, {
							q: "",
							from: "",
							status: "",
							fromDate: "",
							toDate: "",
							sort: "newest",
							page: 1,
						})}
						className="text-[12px] font-medium text-zinc-500 hover:text-foreground">
						Clear
					</Link>
				)}
			</div>
		</form>
	);
}
