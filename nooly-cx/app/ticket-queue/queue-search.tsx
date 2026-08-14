"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SearchIcon } from "./icons";

export function QueueSearchInput({ defaultValue }: { defaultValue?: string }) {
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();
	const [value, setValue] = useState(defaultValue ?? "");
	const inputRef = useRef<HTMLInputElement>(null);

	// "/" focuses search, matching the keyboard hint shown in the mockup.
	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			const target = event.target as HTMLElement;
			const isTyping = target.tagName === "INPUT" || target.tagName === "TEXTAREA";
			if (event.key === "/" && !isTyping) {
				event.preventDefault();
				inputRef.current?.focus();
			}
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, []);

	function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
		const next = event.target.value;
		setValue(next);
		const params = new URLSearchParams(searchParams.toString());
		if (next) {
			params.set("q", next);
		} else {
			params.delete("q");
		}
		router.replace(`${pathname}?${params.toString()}`);
	}

	return (
		<div className="flex w-64 items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-zinc-400 focus-within:border-zinc-300 focus-within:bg-white">
			<SearchIcon className="h-3.5 w-3.5 shrink-0" />
			<input
				ref={inputRef}
				value={value}
				onChange={handleChange}
				placeholder="Search customer, order, SKU…"
				className="w-full bg-transparent text-sm text-black outline-none placeholder:text-zinc-400"
			/>
			<kbd className="shrink-0 rounded border border-zinc-200 bg-white px-1 font-mono text-[10px] text-zinc-400">/</kbd>
		</div>
	);
}
