"use client";

import { useState, useTransition, type FormEvent } from "react";
import { sendAppFeedback } from "./send-app-feedback";

export function SidebarFeedback() {
	const [message, setMessage] = useState("");
	const [isPending, startTransition] = useTransition();
	const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
	const [error, setError] = useState<string | null>(null);

	function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const body = message.trim();
		if (!body) {
			setStatus("error");
			setError("Write some feedback before sending.");
			return;
		}
		setStatus("idle");
		setError(null);
		startTransition(async () => {
			const result = await sendAppFeedback(body);
			if (!result.ok) {
				setStatus("error");
				setError(result.error);
				return;
			}
			setMessage("");
			setStatus("success");
		});
	}

	return (
		<form
			onSubmit={handleSubmit}
			className="mt-auto border-t border-zinc-200 px-1.5 pb-2 pt-3"
		>
			<label htmlFor="nooly-app-feedback" className="px-1 text-[13px] font-medium text-foreground">
				Feedback
			</label>
			<textarea
				id="nooly-app-feedback"
				value={message}
				onChange={(event) => {
					setMessage(event.target.value);
					if (status !== "idle") {
						setStatus("idle");
						setError(null);
					}
				}}
				rows={4}
				maxLength={8000}
				disabled={isPending}
				placeholder="Suggest an improvement or report an error…"
				className="mt-1.5 w-full resize-none rounded-lg border border-zinc-200 bg-surface px-2.5 py-2 text-[12px] leading-snug text-foreground outline-none placeholder:text-zinc-400 focus:border-zinc-400 disabled:opacity-60"
			/>
			<button
				type="submit"
				disabled={isPending || !message.trim()}
				className="mt-1.5 w-full rounded-lg bg-black px-2.5 py-1.5 text-[12px] font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
			>
				{isPending ? "Sending…" : "Send"}
			</button>
			{status === "success" && (
				<p className="mt-1.5 px-1 text-[11px] text-emerald-700">Sent. Thanks.</p>
			)}
			{status === "error" && error && (
				<p className="mt-1.5 px-1 text-[11px] text-red-600">{error}</p>
			)}
		</form>
	);
}
