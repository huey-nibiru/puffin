"use client";

import { useEffect, useRef, useState } from "react";
import { Tag } from "lucide-react";

export function TicketLabelsButton({ ticketId }: { ticketId: string }) {
	const rootRef = useRef<HTMLDivElement>(null);
	const [open, setOpen] = useState(false);
	const [labels, setLabels] = useState<{ id: string; name: string }[]>([]);
	const [assigned, setAssigned] = useState<string[]>([]);

	useEffect(() => {
		if (!open) return;
		void fetch(`/api/tickets/${ticketId}/labels`)
			.then((response) => response.json())
			.then((body: { labels?: { id: string; name: string }[]; assigned?: string[] }) => {
				setLabels(body.labels ?? []);
				setAssigned(body.assigned ?? []);
			})
			.catch(() => undefined);
	}, [open, ticketId]);

	useEffect(() => {
		function close(event: MouseEvent) {
			if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
		}
		document.addEventListener("mousedown", close);
		return () => document.removeEventListener("mousedown", close);
	}, []);

	async function toggle(labelId: string) {
		const next = !assigned.includes(labelId);
		setAssigned((current) =>
			next ? [...current, labelId] : current.filter((id) => id !== labelId),
		);
		await fetch(`/api/tickets/${ticketId}/labels`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ labelId, assigned: next }),
		});
	}

	return (
		<div ref={rootRef} className="relative">
			<button
				type="button"
				aria-label="Labels"
				onClick={() => setOpen((value) => !value)}
				className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-[13px] text-zinc-600 hover:bg-zinc-100">
				<Tag className="h-3.5 w-3.5" />
				Labels
			</button>
			{open ? (
				<div className="absolute right-0 z-30 mt-1 w-52 rounded-xl border border-zinc-200 bg-white p-1 shadow-lg">
					{labels.length === 0 ? (
						<p className="px-2 py-2 text-[12px] text-zinc-500">
							Create a label in Settings first.
						</p>
					) : (
						labels.map((label) => (
							<label
								key={label.id}
								className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] hover:bg-zinc-50">
								<input
									type="checkbox"
									checked={assigned.includes(label.id)}
									onChange={() => void toggle(label.id)}
								/>
								{label.name}
							</label>
						))
					)}
				</div>
			) : null}
		</div>
	);
}
