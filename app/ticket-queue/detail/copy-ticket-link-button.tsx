"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Link as LinkIcon } from "lucide-react";

export function ticketShareUrl(ticketId: string): string {
	if (typeof window === "undefined") return `/main?ticket=${ticketId}`;
	return `${window.location.origin}/main?ticket=${ticketId}`;
}

type CopyTicketLinkButtonProps = {
	ticketId: string;
};

export function CopyTicketLinkButton({ ticketId }: CopyTicketLinkButtonProps) {
	const [copied, setCopied] = useState(false);
	const timeoutRef = useRef<number | null>(null);

	useEffect(() => {
		return () => {
			if (timeoutRef.current != null) {
				window.clearTimeout(timeoutRef.current);
			}
		};
	}, []);

	useEffect(() => {
		setCopied(false);
		if (timeoutRef.current != null) {
			window.clearTimeout(timeoutRef.current);
			timeoutRef.current = null;
		}
	}, [ticketId]);

	async function handleCopy() {
		try {
			await navigator.clipboard.writeText(ticketShareUrl(ticketId));
			setCopied(true);
			if (timeoutRef.current != null) {
				window.clearTimeout(timeoutRef.current);
			}
			timeoutRef.current = window.setTimeout(() => {
				setCopied(false);
				timeoutRef.current = null;
			}, 1500);
		} catch {
			setCopied(false);
		}
	}

	return (
		<button
			type="button"
			onClick={() => void handleCopy()}
			title={copied ? "Copied" : "Copy ticket link"}
			aria-label={copied ? "Ticket link copied" : "Copy ticket link"}
			className="inline-flex h-7 w-7 items-center justify-center rounded-[5px] border border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-300 hover:bg-zinc-100">
			{copied ? (
				<Check className="h-4 w-4 text-emerald-600" />
			) : (
				<LinkIcon className="h-4 w-4" />
			)}
		</button>
	);
}
