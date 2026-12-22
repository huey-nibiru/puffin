"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { formatCurrency, formatShortDate } from "../_shared/format";
import {
	linkTicketCustomer,
	linkTicketOrder,
	searchOrdersByEmail,
	searchOrdersForLink,
	type SearchedCustomer,
} from "../actions/link-ticket-order";
import type { CustomerRecentOrder } from "../_shared/queue-types";

type LinkMode = "order" | "customer";

type LinkTicketRecordsProps = {
	ticketId: string;
	canEdit: boolean;
	assigned: boolean;
	shopifyOrderId: string | null;
	orderNumber: string | null;
	customerEmail: string;
	shopifyCustomerEmail: string | null;
	profileName: string | null;
	profileEmail: string;
	profileFound: boolean;
	recentOrders: CustomerRecentOrder[];
};

function looksLikeOrderNumber(value: string): boolean {
	const normalized = value.trim().replace(/^#/, "").replace(/\s+/g, "");
	return /^\d+$/.test(normalized);
}

export function LinkTicketRecords({
	ticketId,
	canEdit,
	assigned,
	shopifyOrderId,
	orderNumber,
	customerEmail,
	shopifyCustomerEmail,
	profileName,
	profileEmail,
	profileFound,
	recentOrders,
}: LinkTicketRecordsProps) {
	const router = useRouter();
	const [mode, setMode] = useState<LinkMode | null>(null);
	const [query, setQuery] = useState("");
	const [orders, setOrders] = useState<CustomerRecentOrder[] | null>(null);
	const [customer, setCustomer] = useState<SearchedCustomer | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [isPending, startTransition] = useTransition();

	const editHint = assigned
		? "Only the assigned agent or an admin can change this ticket."
		: "Assign this ticket before making changes.";
	const linkedProfile = shopifyCustomerEmail?.trim() || null;
	const profileLabel = profileFound
		? profileName?.trim() || profileEmail
		: "No profile found";
	const showHistoryPicker =
		profileFound && !shopifyOrderId && recentOrders.length > 0;

	useEffect(() => {
		setMode(null);
		setQuery("");
		setOrders(null);
		setCustomer(null);
		setError(null);
	}, [ticketId]);

	function openMode(next: LinkMode) {
		if (!canEdit || isPending) return;
		setError(null);
		setOrders(null);
		setCustomer(null);
		setQuery(
			next === "customer" ? linkedProfile || customerEmail : "",
		);
		setMode((current) => (current === next ? null : next));
	}

	function handleSearch(event: FormEvent) {
		event.preventDefault();
		if (!canEdit || isPending || !mode) return;
		setError(null);
		setOrders(null);
		setCustomer(null);

		if (mode === "order" && !looksLikeOrderNumber(query)) {
			setError("Enter an order number, like 1042.");
			return;
		}

		startTransition(async () => {
			const result =
				mode === "order"
					? await searchOrdersForLink(query)
					: await searchOrdersByEmail(query);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			setOrders(result.orders);
			setCustomer(result.customer);
		});
	}

	function handleLinkOrder(orderId: string) {
		if (!canEdit || isPending) return;
		setError(null);
		startTransition(async () => {
			const result = await linkTicketOrder(ticketId, orderId);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			setMode(null);
			router.refresh();
		});
	}

	function handleUnlinkOrder() {
		if (!canEdit || isPending || !shopifyOrderId) return;
		setError(null);
		startTransition(async () => {
			const result = await linkTicketOrder(ticketId, null);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			setMode(null);
			router.refresh();
		});
	}

	function handleLinkCustomer() {
		if (!canEdit || isPending) return;
		const email = customer?.email || query;
		setError(null);
		startTransition(async () => {
			const result = await linkTicketCustomer(ticketId, email);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			setMode(null);
			router.refresh();
		});
	}

	return (
		<div className="overflow-hidden rounded-2xl border border-zinc-200 bg-surface">
			<LinkRow
				label="Order"
				value={orderNumber ? `#${orderNumber}` : "Not linked"}
				hint={
					orderNumber
						? "Linked to this email"
						: showHistoryPicker
							? "Choose an order from this customer's history"
							: "Search by order number"
				}
				actionLabel={orderNumber ? "Change" : "Link order"}
				expanded={mode === "order"}
				disabled={!canEdit || isPending}
				title={canEdit ? undefined : editHint}
				onAction={() => openMode("order")}
			/>
			{showHistoryPicker && mode !== "order" && (
				<div className="border-b border-zinc-100 px-4 py-3">
					<p className="text-[12px] text-zinc-500">
						No order matched this conversation. Link one from the customer history.
					</p>
					<OrderChoiceList
						orders={recentOrders}
						shopifyOrderId={shopifyOrderId}
						disabled={!canEdit || isPending}
						onLink={handleLinkOrder}
					/>
				</div>
			)}
			{mode === "order" && (
				<div className="border-b border-zinc-100 px-4 py-3">
					<SearchForm
						value={query}
						onChange={setQuery}
						onSubmit={handleSearch}
						placeholder="Order number"
						label="Order number"
						pending={isPending}
					/>
					{orders && orders.length > 0 && (
						<OrderChoiceList
							orders={orders}
							shopifyOrderId={shopifyOrderId}
							disabled={isPending}
							onLink={handleLinkOrder}
						/>
					)}
					{orders && orders.length === 0 && (
						<p className="mt-2 text-[12px] text-zinc-400">
							No Shopify order found for that number.
						</p>
					)}
					{showHistoryPicker && !orders && (
						<OrderChoiceList
							orders={recentOrders}
							shopifyOrderId={shopifyOrderId}
							disabled={!canEdit || isPending}
							onLink={handleLinkOrder}
						/>
					)}
					{shopifyOrderId && (
						<button
							type="button"
							disabled={isPending}
							onClick={handleUnlinkOrder}
							className="mt-2 text-[12px] font-medium text-zinc-500 hover:text-zinc-800 disabled:opacity-50">
							Remove order link
						</button>
					)}
					{error && (
						<p className="mt-2 text-[12px] text-red-500">{error}</p>
					)}
				</div>
			)}

			<LinkRow
				label="Customer"
				value={profileLabel}
				hint={
					linkedProfile
						? profileName?.trim()
							? linkedProfile
							: "Linked profile"
						: "Using the email on this ticket"
				}
				actionLabel={linkedProfile ? "Change" : "Link customer"}
				expanded={mode === "customer"}
				disabled={!canEdit || isPending}
				title={canEdit ? undefined : editHint}
				onAction={() => openMode("customer")}
				last
			/>
			{mode === "customer" && (
				<div className="px-4 py-3">
					<SearchForm
						value={query}
						onChange={setQuery}
						onSubmit={handleSearch}
						placeholder="Customer email"
						label="Customer email"
						pending={isPending}
						inputType="email"
					/>
					{customer && (
						<button
							type="button"
							disabled={isPending}
							onClick={handleLinkCustomer}
							className="mt-2 flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-zinc-100 disabled:opacity-50">
							<span className="min-w-0">
								<span className="block truncate text-[13px] font-medium text-zinc-800">
									{customer.name || customer.email || "Link this profile"}
								</span>
								<span className="block truncate text-[11px] text-zinc-400">
									{customer.found
										? customer.email
										: "No Shopify customer for that email. Link the profile anyway."}
								</span>
							</span>
							<span className="shrink-0 text-[12px] font-medium text-zinc-500">
								Link
							</span>
						</button>
					)}
					{error && (
						<p className="mt-2 text-[12px] text-red-500">{error}</p>
					)}
				</div>
			)}
		</div>
	);
}

function LinkRow({
	label,
	value,
	hint,
	actionLabel,
	expanded,
	disabled,
	title,
	onAction,
	last = false,
}: {
	label: string;
	value: string;
	hint: string;
	actionLabel: string;
	expanded: boolean;
	disabled: boolean;
	title?: string;
	onAction: () => void;
	last?: boolean;
}) {
	return (
		<div
			className={`flex items-center gap-3 px-4 py-3 ${
				last || expanded ? "" : "border-b border-zinc-100"
			}`}>
			<div className="min-w-0 flex-1">
				<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
					{label}
				</p>
				<p className="mt-0.5 truncate text-[13px] font-medium text-zinc-800">
					{value}
				</p>
				<p className="truncate text-[11px] text-zinc-400">{hint}</p>
			</div>
			<button
				type="button"
				disabled={disabled}
				title={title}
				aria-expanded={expanded}
				onClick={onAction}
				className="shrink-0 rounded-md border border-zinc-200 px-2.5 py-1 text-[12px] font-medium text-zinc-600 hover:bg-zinc-50 disabled:opacity-50">
				{expanded ? "Close" : actionLabel}
			</button>
		</div>
	);
}

function OrderChoiceList({
	orders,
	shopifyOrderId,
	disabled,
	onLink,
}: {
	orders: CustomerRecentOrder[];
	shopifyOrderId: string | null;
	disabled: boolean;
	onLink: (orderId: string) => void;
}) {
	return (
		<ul className="mt-2 space-y-1">
			{orders.map((order) => (
				<li key={order.id}>
					<button
						type="button"
						disabled={disabled}
						onClick={() => onLink(order.id)}
						className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-zinc-100 disabled:opacity-50">
						<span className="min-w-0">
							<span className="block truncate text-[13px] font-medium text-zinc-800">
								{order.name}
								{shopifyOrderId === order.id ? " · current" : ""}
							</span>
							<span className="block truncate text-[11px] text-zinc-400">
								{formatShortDate(order.createdAt)}
								{order.total ? ` · ${formatCurrency(order.total)}` : ""}
								{order.email ? ` · ${order.email}` : ""}
							</span>
						</span>
						<span className="shrink-0 text-[12px] font-medium text-zinc-500">
							Link
						</span>
					</button>
				</li>
			))}
		</ul>
	);
}

function SearchForm({
	value,
	onChange,
	onSubmit,
	placeholder,
	label,
	pending,
	inputType = "text",
}: {
	value: string;
	onChange: (value: string) => void;
	onSubmit: (event: FormEvent) => void;
	placeholder: string;
	label: string;
	pending: boolean;
	inputType?: "text" | "email";
}) {
	return (
		<form className="flex items-center gap-1.5" onSubmit={onSubmit}>
			<input
				type={inputType}
				value={value}
				onChange={(event) => onChange(event.target.value)}
				placeholder={placeholder}
				aria-label={label}
				className="min-w-0 flex-1 rounded-md border border-zinc-200 bg-surface px-2.5 py-1.5 text-[13px] text-zinc-800 outline-none placeholder:text-zinc-400 focus:border-zinc-400"
			/>
			<button
				type="submit"
				disabled={pending}
				className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 text-[12px] font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-50">
				<Search className="h-3.5 w-3.5" />
				Search
			</button>
		</form>
	);
}
