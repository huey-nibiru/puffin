import Link from "next/link";
import { SearchIcon } from "@/app/ticket-queue/_shared/icons";
import { CLASSIFICATION_STATUSES } from "./types";
import { STATUS_LABELS, inboxHref } from "./params";
import type { InboxParams } from "./types";

const fieldClass =
	"w-full rounded-lg border border-zinc-200 bg-surface px-2 py-1.5 text-[12px] text-foreground outline-none placeholder:text-zinc-400 focus:border-zinc-400";

const DEFAULT_NAMES = {
	q: "q",
	sort: "sort",
	status: "status",
	from: "from",
	fromDate: "fromDate",
	toDate: "toDate",
	view: "view",
	thread: "thread",
};

export function FilterBar({
	params,
	toHref = inboxHref,
	formAction = "/email",
	hiddenFields = [],
	fieldNames,
}: {
	params: InboxParams;
	toHref?: (params: InboxParams, patch?: Partial<InboxParams>) => string;
	formAction?: string;
	hiddenFields?: { name: string; value: string }[];
	fieldNames?: Partial<typeof DEFAULT_NAMES>;
}) {
	const names = { ...DEFAULT_NAMES, ...fieldNames };
	const filtered =
		Boolean(params.q || params.from || params.status || params.fromDate || params.toDate) ||
		params.sort !== "newest";

	return (
		<form action={formAction} method="get" className="space-y-2 border-b border-zinc-200 px-3 py-3">
			{hiddenFields.map((field) => (
				<input key={field.name} type="hidden" name={field.name} value={field.value} />
			))}
			{params.view !== "all" && (
				<input type="hidden" name={names.view} value={params.view} />
			)}
			{params.thread && (
				<input type="hidden" name={names.thread} value={params.thread} />
			)}
			<label className="relative block">
				<span className="sr-only">Search email</span>
				<SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
				<input
					type="search"
					name={names.q}
					defaultValue={params.q}
					placeholder="Search subject, people, or body"
					className={`${fieldClass} pl-8`}
				/>
			</label>
			<div className="grid grid-cols-2 gap-2">
				<label className="sr-only" htmlFor="email-sort">
					Sort
				</label>
				<select id="email-sort" name={names.sort} defaultValue={params.sort} className={fieldClass}>
					<option value="newest">Newest</option>
					<option value="oldest">Oldest</option>
				</select>
				<label className="sr-only" htmlFor="email-status">
					Status
				</label>
				<select
					id="email-status"
					name={names.status}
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
					name={names.from}
					defaultValue={params.from}
					placeholder="Sender"
					aria-label="Sender"
					className={`${fieldClass} col-span-2`}
				/>
				<input
					type="date"
					name={names.fromDate}
					defaultValue={params.fromDate}
					aria-label="From date"
					className={fieldClass}
				/>
				<input
					type="date"
					name={names.toDate}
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
						href={toHref(params, {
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
