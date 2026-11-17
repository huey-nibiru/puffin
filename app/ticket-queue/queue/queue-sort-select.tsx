"use client";

import { useRouter } from "next/navigation";
import {
	QUEUE_SORT_LABELS,
	QUEUE_SORTS,
	type QueueSort,
	type QueueView,
} from "../_shared/queue-types";
import {
	appendTicketViewQuery,
	type TicketViewQuery,
} from "./ticket-view-filters";

type QueueSortSelectProps = {
	sort: QueueSort;
	view: QueueView;
	selectedTicketId?: string;
	search?: string;
	viewQuery?: TicketViewQuery | null;
};

export function QueueSortSelect({
	sort,
	view,
	selectedTicketId,
	search = "",
	viewQuery = null,
}: QueueSortSelectProps) {
	const router = useRouter();

	function onChange(next: QueueSort) {
		const params = new URLSearchParams();
		if (search) {
			params.set("q", search);
		} else {
			params.set("view", view);
			appendTicketViewQuery(params, viewQuery);
		}
		if (next !== "newest") params.set("sort", next);
		if (selectedTicketId) params.set("ticket", selectedTicketId);
		router.replace(`?${params.toString()}`);
	}

	return (
		<label className="relative inline-flex items-center">
			<span className="sr-only">Sort tickets</span>
			<select
				value={sort}
				onChange={(event) => onChange(event.target.value as QueueSort)}
				className="cursor-pointer appearance-none bg-transparent pr-3.5 text-right text-[11px] font-medium uppercase tracking-wide text-zinc-400 outline-none hover:text-zinc-600">
				{QUEUE_SORTS.map((option) => (
					<option key={option} value={option}>
						{QUEUE_SORT_LABELS[option]}
					</option>
				))}
			</select>
			<span
				aria-hidden
				className="pointer-events-none absolute right-0 text-[8px] text-zinc-400">
				▾
			</span>
		</label>
	);
}
