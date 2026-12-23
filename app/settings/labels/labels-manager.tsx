"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function LabelsManager({
	accountId,
	labels,
}: {
	accountId: string;
	labels: { id: string; name: string }[];
}) {
	const router = useRouter();
	const [name, setName] = useState("");
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function createLabel() {
		setPending(true);
		setError(null);
		const response = await fetch(`/api/accounts/${accountId}/labels`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ name }),
		});
		const body = (await response.json().catch(() => ({}))) as { error?: string };
		setPending(false);
		if (!response.ok) {
			setError(body.error || "The label could not be saved.");
			return;
		}
		setName("");
		router.refresh();
	}

	async function removeLabel(id: string) {
		setPending(true);
		setError(null);
		const response = await fetch(`/api/accounts/${accountId}/labels/${id}`, {
			method: "DELETE",
		});
		setPending(false);
		if (!response.ok) {
			setError("The label could not be deleted.");
			return;
		}
		router.refresh();
	}

	return (
		<div>
			<form
				className="mt-6 flex gap-2"
				onSubmit={(event) => {
					event.preventDefault();
					void createLabel();
				}}>
				<input
					value={name}
					onChange={(event) => setName(event.target.value)}
					placeholder="New label"
					className="h-10 min-w-0 flex-1 rounded-lg border border-zinc-200 bg-surface px-3 text-sm text-foreground outline-none focus:border-zinc-400"
				/>
				<button
					type="submit"
					disabled={pending || !name.trim()}
					className="h-10 rounded-full bg-accent px-4 text-sm font-medium text-accent-foreground disabled:opacity-60">
					Add label
				</button>
			</form>
			{error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
			<ul className="mt-6 divide-y divide-zinc-100 rounded-xl border border-zinc-200">
				{labels.length === 0 ? (
					<li className="px-4 py-6 text-sm text-zinc-500">No labels yet.</li>
				) : (
					labels.map((label) => (
						<li key={label.id} className="flex items-center justify-between px-4 py-3">
							<span className="text-sm font-medium text-foreground">{label.name}</span>
							<button
								type="button"
								disabled={pending}
								onClick={() => void removeLabel(label.id)}
								className="text-sm text-zinc-500 hover:text-zinc-900">
								Delete
							</button>
						</li>
					))
				)}
			</ul>
		</div>
	);
}
