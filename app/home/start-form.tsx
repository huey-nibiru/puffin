"use client";

import { useState, type FormEvent } from "react";
import { toShopDomain } from "@/app/home/shop-domain";

export function StartForm({
	id,
	variant = "light",
}: {
	id?: string;
	variant?: "light" | "dark";
}) {
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState(false);
	const dark = variant === "dark";

	function onSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const shop = toShopDomain(String(new FormData(event.currentTarget).get("shop") ?? ""));
		if (!shop) {
			setError("Enter your Shopify store, like northline or northline.myshopify.com.");
			return;
		}
		setError(null);
		setPending(true);
		const url = new URL("/api/shopify/install", window.location.origin);
		url.searchParams.set("shop", shop);
		window.location.assign(url.toString());
	}

	return (
		<form id={id} action="/api/shopify/install" method="get" onSubmit={onSubmit} className="w-full">
			<div className="flex flex-col gap-2 sm:flex-row">
				<label className="sr-only" htmlFor={`${id ?? "start"}-shop`}>
					Shopify store
				</label>
				<input
					id={`${id ?? "start"}-shop`}
					name="shop"
					type="text"
					autoCapitalize="none"
					autoCorrect="off"
					spellCheck={false}
					placeholder="your-store.myshopify.com"
					aria-invalid={error ? true : undefined}
					aria-describedby={error ? `${id ?? "start"}-error` : undefined}
					className={
						dark
							? "h-12 min-w-0 flex-1 rounded-full border border-white/15 bg-white/10 px-4 text-sm text-white outline-none placeholder:text-white/45 focus:border-[#F0C14A]"
							: "h-12 min-w-0 flex-1 rounded-full border border-[#171513]/15 bg-white px-4 text-sm text-[#171513] outline-none placeholder:text-[#171513]/40 focus:border-[#F15A22]"
					}
				/>
				<button
					type="submit"
					disabled={pending}
					className="h-12 shrink-0 rounded-full bg-[#F15A22] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#D84315] disabled:opacity-70">
					{pending ? "Opening Shopify…" : "Start"}
				</button>
			</div>
			{error ? (
				<p id={`${id ?? "start"}-error`} className="mt-2 text-sm text-[#E23D32]">
					{error}
				</p>
			) : (
				<p className={dark ? "mt-2 text-xs text-white/55" : "mt-2 text-xs text-[#4E6272]"}>
					Installs the app on your shop and opens the desk.
				</p>
			)}
		</form>
	);
}
