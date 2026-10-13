"use client";

import { useId, useState, type ReactNode } from "react";

export function CollapsibleSection({
	label,
	description,
	children,
	tone = "section",
	defaultOpen = false,
}: {
	label: string;
	description?: string;
	children: ReactNode;
	tone?: "section" | "group";
	defaultOpen?: boolean;
}) {
	const [open, setOpen] = useState(defaultOpen);
	const panelId = useId();

	return (
		<section>
			<button
				type="button"
				aria-expanded={open}
				aria-controls={panelId}
				onClick={() => setOpen((current) => !current)}
				className="flex items-center gap-1.5 text-left">
				<Caret open={open} />
				<span
					className={
						tone === "section"
							? "text-[11px] font-medium uppercase tracking-wide text-zinc-400"
							: "text-sm font-medium text-foreground"
					}>
					{label}
				</span>
			</button>
			<div id={panelId} hidden={!open}>
				{description ? (
					<p className="mt-1 text-sm text-zinc-500">{description}</p>
				) : null}
				{children}
			</div>
		</section>
	);
}

function Caret({ open }: { open: boolean }) {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="none"
			aria-hidden
			className={`h-3.5 w-3.5 shrink-0 origin-center text-zinc-400 transition-transform duration-200 ease-out ${
				open ? "rotate-0" : "-rotate-90"
			}`}>
			<path
				d="M3.5 6L8 10.5L12.5 6"
				stroke="currentColor"
				strokeWidth="1.6"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	);
}
