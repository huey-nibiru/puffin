"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Filter, MoreHorizontal, Plus, RefreshCw, Search } from "lucide-react";
import { toShopDomain } from "@/app/home/shop-domain";
import { removeStore } from "./actions";

export type ManagedStore = {
	id: string;
	handle: string;
	domain: string;
	status: "connected" | "reconnect";
	current?: boolean;
};

type StatusFilter = "all" | ManagedStore["status"];

export function StoresManager({
	stores,
	activeStoreId,
}: {
	stores: ManagedStore[];
	activeStoreId?: string | null;
}) {
	const router = useRouter();
	const [query, setQuery] = useState("");
	const [status, setStatus] = useState<StatusFilter>("all");
	const [filterOpen, setFilterOpen] = useState(false);
	const [sort, setSort] = useState<"asc" | "desc">("asc");
	const [menuId, setMenuId] = useState<string | null>(null);
	const [removing, setRemoving] = useState<ManagedStore | null>(null);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const visible = useMemo(() => {
		const needle = query.trim().toLowerCase();
		const rows = stores.filter((store) => {
			if (status !== "all" && store.status !== status) return false;
			if (!needle) return true;
			return (
				store.domain.toLowerCase().includes(needle) ||
				store.handle.toLowerCase().includes(needle)
			);
		});
		rows.sort((left, right) =>
			sort === "asc"
				? left.handle.localeCompare(right.handle)
				: right.handle.localeCompare(left.handle),
		);
		return rows;
	}, [query, sort, status, stores]);

	function openInstall(domain: string) {
		const shop = toShopDomain(domain);
		if (!shop) {
			setError("Enter a Shopify store, like northline or northline.myshopify.com.");
			return;
		}
		setError(null);
		const url = new URL("/api/shopify/install", window.location.origin);
		url.searchParams.set("shop", shop);
		const anchor = document.createElement("a");
		anchor.href = url.toString();
		anchor.target = "_top";
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
	}

	async function confirmRemove() {
		if (!removing) return;
		setPending(true);
		setError(null);
		const result = await removeStore(removing.id);
		setPending(false);
		if (result.error) {
			setError(result.error);
			return;
		}
		setRemoving(null);
		router.refresh();
	}

	return (
		<div>
			<div className="flex items-start justify-between gap-6">
				<div>
					<h1 className="text-xl font-semibold tracking-tight text-foreground">Stores</h1>
					<p className="mt-1 max-w-xl text-sm leading-6 text-zinc-500">
						Connect and manage the Shopify stores linked to this account. Add a store,
						reconnect one, or remove a store you no longer sell on.
					</p>
				</div>
				<a
					href="/api/shopify/install"
					target="_top"
					className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-accent px-3.5 text-sm font-medium text-accent-foreground hover:bg-accent-hover">
					<Plus className="h-4 w-4" />
					Add store
				</a>
			</div>

			<div className="mt-8 flex items-center justify-end gap-2">
				<label className="relative block">
					<span className="sr-only">Search by store domain</span>
					<Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
					<input
						value={query}
						onChange={(event) => setQuery(event.target.value)}
						placeholder="Search by store domain"
						className="h-9 w-64 rounded-full border border-zinc-200 bg-surface pl-9 pr-3 text-sm outline-none placeholder:text-zinc-400 focus:border-zinc-400"
					/>
				</label>
				<div className="relative">
					<button
						type="button"
						aria-expanded={filterOpen}
						aria-label="Filter stores"
						onClick={() => setFilterOpen((open) => !open)}
						className="flex h-9 w-9 items-center justify-center rounded-full border border-zinc-200 bg-surface text-zinc-500 hover:bg-zinc-50">
						<Filter className="h-4 w-4" />
					</button>
					{filterOpen ? (
						<div className="absolute right-0 z-10 mt-2 w-48 rounded-xl border border-zinc-200 bg-surface p-1 shadow-lg">
							{(
								[
									["all", "All stores"],
									["connected", "Connected"],
									["reconnect", "Needs reconnecting"],
								] as const
							).map(([value, label]) => (
								<button
									key={value}
									type="button"
									onClick={() => {
										setStatus(value);
										setFilterOpen(false);
									}}
									className={`block w-full rounded-lg px-3 py-2 text-left text-sm ${
										status === value ? "bg-zinc-100 font-medium" : "hover:bg-zinc-50"
									}`}>
									{label}
								</button>
							))}
						</div>
					) : null}
				</div>
			</div>

			<div className="mt-3 rounded-xl border border-zinc-200 bg-surface">
				<table className="w-full text-left text-sm">
					<thead className="bg-zinc-50 text-zinc-500">
						<tr>
							<th className="px-4 py-3 font-medium">
								<button
									type="button"
									onClick={() => setSort((current) => (current === "asc" ? "desc" : "asc"))}
									className="inline-flex items-center gap-1">
									Store
									<span aria-hidden="true">{sort === "asc" ? "↑" : "↓"}</span>
								</button>
							</th>
							<th className="px-4 py-3 text-center font-medium">Status</th>
							<th className="px-4 py-3">
								<span className="sr-only">Actions</span>
							</th>
						</tr>
					</thead>
					<tbody>
						{visible.length === 0 ? (
							<tr>
								<td colSpan={3} className="px-4 py-10 text-center text-sm text-zinc-500">
									{stores.length === 0 && !query.trim() && status === "all"
										? "No Shopify stores yet. Add one to connect it to this account."
										: "No stores match that search."}
								</td>
							</tr>
						) : (
							visible.map((store) => (
								<tr key={store.id} className="border-t border-zinc-100">
									<td className="px-4 py-3">
										<div className="flex items-center gap-2">
											<span className="font-medium text-foreground">{store.handle}</span>
										</div>
										<p className="text-[13px] text-zinc-500">{store.domain}</p>
									</td>
									<td className="px-4 py-3 text-center">
										<span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 px-2 py-0.5 text-[13px] text-zinc-700">
											<span
												className={`h-1.5 w-1.5 rounded-full ${
													store.status === "connected" ? "bg-emerald-500" : "bg-amber-700"
												}`}
											/>
											{store.id === activeStoreId
												? store.status === "connected"
													? "This desk"
													: "Needs reconnecting"
												: store.status === "connected"
													? "Connected"
													: "Needs reconnecting"}
										</span>
									</td>
									<td className="px-4 py-3">
										<div className="flex items-center justify-end gap-2">
											{store.status === "reconnect" ? (
												<button
													type="button"
													onClick={() => openInstall(store.domain)}
													className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-[13px] font-medium text-zinc-800 hover:bg-zinc-50">
													<RefreshCw className="h-3.5 w-3.5" />
													Reconnect
												</button>
											) : null}
											<div className="relative">
												<button
													type="button"
													aria-label={`Actions for ${store.handle}`}
													aria-expanded={menuId === store.id}
													onClick={() =>
														setMenuId((current) => (current === store.id ? null : store.id))
													}
													className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100">
													<MoreHorizontal className="h-4 w-4" />
												</button>
												{menuId === store.id ? (
													<div className="absolute right-0 z-10 mt-1 w-40 rounded-xl border border-zinc-200 bg-surface p-1 shadow-lg">
														<button
															type="button"
															onClick={() => {
																setMenuId(null);
																setError(null);
																setRemoving(store);
															}}
															className="block w-full rounded-lg px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50">
															Remove store
														</button>
													</div>
												) : null}
											</div>
										</div>
									</td>
								</tr>
							))
						)}
					</tbody>
				</table>
			</div>

			{removing ? (
				<Dialog title="Remove store" onClose={() => (pending ? null : setRemoving(null))}>
					<p className="mt-2 text-sm leading-6 text-zinc-600">
						{removing.handle} will be unlinked from this account. The desk and its tickets
						stay.
					</p>
					{error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
					<div className="mt-4 flex justify-end gap-2">
						<button
							type="button"
							disabled={pending}
							onClick={() => setRemoving(null)}
							className="rounded-lg px-3 py-2 text-sm text-zinc-600 hover:bg-zinc-100">
							Cancel
						</button>
						<button
							type="button"
							disabled={pending}
							onClick={() => void confirmRemove()}
							className="rounded-full bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60">
							{pending ? "Removing…" : "Remove store"}
						</button>
					</div>
				</Dialog>
			) : null}
		</div>
	);
}

function Dialog({
	title,
	onClose,
	children,
}: {
	title: string;
	onClose: () => void;
	children: React.ReactNode;
}) {
	return (
		<div className="settings-ui fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4">
			<div
				role="dialog"
				aria-modal="true"
				aria-label={title}
				className="settings-ui w-full max-w-md rounded-2xl bg-surface p-5 text-foreground shadow-xl">
				<div className="flex items-center justify-between">
					<h2 className="text-base font-semibold text-foreground">{title}</h2>
					<button
						type="button"
						onClick={onClose}
						className="rounded-md px-2 py-1 text-sm text-zinc-500 hover:bg-zinc-100">
						Close
					</button>
				</div>
				{children}
			</div>
		</div>
	);
}
