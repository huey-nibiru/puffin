"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addTicketRemark } from "../actions/add-ticket-remark";
import { formatInitials, formatReceivedAt } from "../_shared/format";
import type { TicketRemark } from "../_shared/queue-types";

export function OpenMailRemarks({
	ticketId,
	remarks,
	canEdit,
}: {
	ticketId: string;
	remarks: TicketRemark[];
	canEdit: boolean;
}) {
	const router = useRouter();
	const [draft, setDraft] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [isPending, startTransition] = useTransition();

	if (remarks.length === 0 && !canEdit) return null;

	function handleAdd() {
		const body = draft.trim();
		if (!body || isPending) return;
		setError(null);
		startTransition(async () => {
			const result = await addTicketRemark(ticketId, body);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			setDraft("");
			router.refresh();
		});
	}

	return (
		<details className="rounded-xl border border-violet-200 bg-violet-50/40">
			<summary className="cursor-pointer px-4 py-2.5 text-[13px] font-medium text-violet-800">
				Remarks{remarks.length > 0 ? ` · ${remarks.length}` : ""}
			</summary>
			<div className="space-y-3 px-4 pb-3">
				{remarks.map((remark) => (
					<div key={remark.id}>
						<div className="flex items-baseline justify-between gap-3">
							<p className="truncate text-[13px] font-semibold text-foreground">
								{remark.authorName ?? "Internal remark"}
							</p>
							{remark.createdAt && (
								<time dateTime={remark.createdAt} className="shrink-0 text-[11px] text-zinc-400">
									{formatReceivedAt(remark.createdAt)}
								</time>
							)}
						</div>
						<p className="mt-1 whitespace-pre-wrap text-[13px] leading-6 text-zinc-700">
							{remark.body}
						</p>
						<p className="mt-0.5 text-[11px] text-zinc-400">
							{formatInitials(remark.authorName ?? "Internal remark")} · only visible to the team
						</p>
					</div>
				))}
				{canEdit && (
					<div className="space-y-2">
						{error && <p className="text-[12px] text-red-600">{error}</p>}
						<textarea
							value={draft}
							onChange={(event) => setDraft(event.target.value)}
							rows={2}
							placeholder="Add an internal remark…"
							className="w-full resize-none rounded-lg border border-violet-200 bg-surface px-3 py-2 text-[13px] text-foreground outline-none placeholder:text-zinc-400 focus:border-violet-400"
						/>
						<button
							type="button"
							onClick={handleAdd}
							disabled={isPending || !draft.trim()}
							className="rounded-md bg-violet-700 px-3 py-1 text-[12px] font-medium text-white hover:bg-violet-800 disabled:opacity-40">
							{isPending ? "Adding…" : "Add remark"}
						</button>
					</div>
				)}
			</div>
		</details>
	);
}
