"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
	Check,
	Loader2,
	MoreHorizontal,
	Receipt,
	SquarePlus,
	TriangleAlert,
	Truck,
} from "lucide-react";
import { cn } from "./cn";
import { formatCurrency } from "./format";
import {
	lineItemTotal,
	parseMoneyAmount,
	type Order,
	type OrderLineItem,
} from "./shopify-order";
import {
	confirmTicketAction,
	selectTicketAction,
	updateRefundAmount,
	updateRefundItems,
	updateReplacementItems,
} from "./select-action";
import type { ActionType } from "./action-types";
import { useShopifyOrder } from "./use-shopify-order";

type Mode = "refund" | "replace";

type RefundReplacementCardProps = {
	ticketId: string;
	actionId: string | null;
	selectedActionType: ActionType | null;
	refundItemIndexes: number[] | null;
	replacementItemIndexes: number[] | null;
	orderId: string | null;
	customerName: string | null;
	canEdit: boolean;
};

const AMOUNT_PATTERN = /^\d*\.?\d{0,2}$/;

export function RefundReplacementCard({
	ticketId,
	actionId,
	selectedActionType,
	refundItemIndexes,
	replacementItemIndexes,
	orderId,
	customerName,
	canEdit,
}: RefundReplacementCardProps) {
	const { order, isLoading, error } = useShopifyOrder(orderId);
	const [isPending, startTransition] = useTransition();
	const [mode, setMode] = useState<Mode>(() =>
		selectedActionType === "issue_replacement" ? "replace" : "refund",
	);
	const [selectedIndexes, setSelectedIndexes] = useState<number[]>([]);
	const [includeShipping, setIncludeShipping] = useState(true);
	const [menuOpen, setMenuOpen] = useState(false);
	const [customAmountOpen, setCustomAmountOpen] = useState(false);
	const [customAmountText, setCustomAmountText] = useState("");
	const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
	const [statusMessage, setStatusMessage] = useState<string | null>(null);

	const lineItems = useMemo(() => namedLineItems(order), [order]);
	const refundableItems = useMemo(
		() =>
			lineItems
				.map((item, index) => ({ item, index }))
				.filter(({ item }) => refundableQuantity(item) > 0),
		[lineItems],
	);
	const visibleItems =
		mode === "refund"
			? refundableItems
			: lineItems.map((item, index) => ({ item, index }));

	const shippingTitle = order?.shippingLine?.title?.trim() || null;
	const shippingAmount = parseMoneyAmount(
		order?.shippingLine?.originalPriceSet?.shopMoney.amount,
	);
	const hasShipping = Boolean(shippingTitle) && shippingAmount != null;
	const currency =
		order?.totalPriceSet?.shopMoney.currencyCode ??
		order?.currencyCode ??
		"USD";

	const itemsTotal = useMemo(
		() =>
			roundToCents(
				selectedIndexes.reduce((sum, index) => {
					const item = lineItems[index];
					if (!item) return sum;
					return sum + (lineItemTotal(item) ?? 0);
				}, 0),
			),
		[lineItems, selectedIndexes],
	);

	const shippingIncluded =
		mode === "refund" && includeShipping && hasShipping
			? (shippingAmount ?? 0)
			: 0;
	const computedTotal = roundToCents(itemsTotal + shippingIncluded);
	const customAmount = customAmountOpen
		? parseAmountText(customAmountText)
		: null;
	const refundTotal = customAmount ?? computedTotal;
	const firstName = customerFirstName(customerName, order);

	useEffect(() => {
		setMode(selectedActionType === "issue_replacement" ? "replace" : "refund");
	}, [ticketId, actionId, selectedActionType]);

	useEffect(() => {
		const stored =
			mode === "replace" ? replacementItemIndexes : refundItemIndexes;
		const eligible = (
			mode === "refund"
				? refundableItems
				: lineItems.map((item, index) => ({ item, index }))
		).map(({ index }) => index);
		setSelectedIndexes(indexesFromStored(stored, eligible));
	}, [
		ticketId,
		actionId,
		mode,
		refundItemIndexes,
		replacementItemIndexes,
		lineItems,
		refundableItems,
	]);

	useEffect(() => {
		setCustomAmountOpen(false);
		setMenuOpen(false);
		setStatus("idle");
		setStatusMessage(null);
	}, [ticketId, actionId, mode]);

	useEffect(() => {
		if (!canEdit) return;
		function onKeyDown(event: KeyboardEvent) {
			if (!(event.metaKey || event.ctrlKey) || event.key !== "Enter") return;
			if (isEditableTarget(event.target)) return;
			event.preventDefault();
			submit();
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [
		canEdit,
		actionId,
		mode,
		selectedIndexes,
		includeShipping,
		refundTotal,
		customAmountOpen,
	]);

	const canSubmit =
		canEdit &&
		Boolean(actionId) &&
		!isPending &&
		selectedIndexes.length > 0 &&
		(mode === "replace" || refundTotal > 0);

	function switchMode(next: Mode) {
		if (mode === next) return;
		setMode(next);
		setMenuOpen(false);
		if (!canEdit) return;
		const actionType = next === "refund" ? "issue_refund" : "issue_replacement";
		if (selectedActionType === actionType) return;
		startTransition(async () => {
			await selectTicketAction(ticketId, actionType);
		});
	}

	function persistSelection(
		nextIndexes: number[],
		nextIncludeShipping = includeShipping,
	) {
		if (!actionId || !canEdit) return;
		const needed = mode === "refund" ? "issue_refund" : "issue_replacement";
		if (selectedActionType !== needed) return;
		startTransition(async () => {
			if (mode === "replace") {
				await updateReplacementItems(ticketId, actionId, nextIndexes);
				return;
			}
			await updateRefundItems(ticketId, actionId, nextIndexes);
			const items = nextIndexes.reduce((sum, index) => {
				const item = lineItems[index];
				return sum + (item ? (lineItemTotal(item) ?? 0) : 0);
			}, 0);
			const shipping =
				nextIncludeShipping && hasShipping ? (shippingAmount ?? 0) : 0;
			// Existing updateRefundItems writes amount from items only (no shipping
			// flag or line-item IDs). Re-persist the live total so shipping is included.
			await updateRefundAmount(
				ticketId,
				actionId,
				roundToCents(items + shipping),
			);
		});
	}

	function toggleItem(index: number) {
		if (!canEdit) return;
		const next = selectedIndexes.includes(index)
			? selectedIndexes.filter((value) => value !== index)
			: [...selectedIndexes, index].sort((a, b) => a - b);
		setSelectedIndexes(next);
		setCustomAmountOpen(false);
		persistSelection(next);
	}

	function toggleShipping() {
		if (!canEdit || !hasShipping) return;
		const next = !includeShipping;
		setIncludeShipping(next);
		setCustomAmountOpen(false);
		persistSelection(selectedIndexes, next);
	}

	function persistCustomAmount() {
		if (!actionId || !canEdit || mode !== "refund") return;
		const parsed = parseAmountText(customAmountText);
		if (parsed == null) {
			setCustomAmountText(computedTotal.toFixed(2));
			return;
		}
		setCustomAmountText(parsed.toFixed(2));
		startTransition(async () => {
			await updateRefundAmount(ticketId, actionId, parsed);
		});
	}

	function submit() {
		if (!canSubmit || !actionId) return;
		setStatus("idle");
		setStatusMessage(null);
		startTransition(async () => {
			try {
				const needed = mode === "refund" ? "issue_refund" : "issue_replacement";
				if (selectedActionType !== needed) {
					await selectTicketAction(ticketId, needed);
				}
				if (mode === "replace") {
					await updateReplacementItems(ticketId, actionId, selectedIndexes);
				} else {
					// NOTE: No Shopify refundCreate mutation is wired yet. confirmTicketAction
					// marks the pending action approved. Handlers take line-item indexes, not
					// Shopify line IDs / per-item quantities / a shipping-included flag —
					// shipping is folded into the persisted refundAmount.
					await updateRefundItems(ticketId, actionId, selectedIndexes);
					await updateRefundAmount(ticketId, actionId, refundTotal);
				}
				await confirmTicketAction(ticketId, actionId);
				setStatus("success");
				setStatusMessage(
					mode === "refund" ? "Refund issued." : "Replacement confirmed.",
				);
			} catch (err) {
				setStatus("error");
				setStatusMessage(
					err instanceof Error
						? err.message
						: mode === "refund"
							? "Couldn't issue this refund."
							: "Couldn't issue this replacement.",
				);
			}
		});
	}

	return (
		<div className="w-full rounded-2xl border border-zinc-200 bg-white p-4">
			<div className="flex items-center justify-between gap-2">
				<ModeToggle mode={mode} disabled={!canEdit} onChange={switchMode} />
				{mode === "refund" && (
					<p className="shrink-0 text-sm font-bold tabular-nums text-zinc-900">
						{formatCurrency(refundTotal, currency)}
					</p>
				)}
			</div>

			<div className="mt-4 flex items-start gap-2.5">
				<div
					className={cn(
						"flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
						mode === "refund"
							? "bg-red-50 text-red-500"
							: "bg-[#DCF97B] text-black",
					)}>
					{mode === "refund" ? (
						<Receipt className="h-4 w-4" />
					) : (
						// eslint-disable-next-line @next/next/no-img-element
						<img src="/shipping-box.svg" alt="" className="h-4 w-4" />
					)}
				</div>
				<div className="min-w-0">
					<p className="text-sm font-semibold text-black">
						{mode === "refund" ? "Issue refund" : "Issue replacement"}
					</p>
					<p className="mt-0.5 text-[13px] leading-snug text-zinc-500">
						{mode === "refund"
							? `Refund the checked items to ${firstName}'s original payment method.`
							: `Send replacements of the checked items to ${firstName}.`}
					</p>
				</div>
			</div>

			{!orderId ? (
				<p className="mt-4 text-sm text-zinc-500">
					No matching order to refund or replace from.
				</p>
			) : isLoading ? (
				<CardSkeleton />
			) : !order ? (
				<p className="mt-4 text-sm text-zinc-500">
					{error ?? "This Shopify order could not be loaded."}
				</p>
			) : (
				<>
					<div className="mt-4 rounded-lg border border-zinc-200">
						{visibleItems.length === 0 ? (
							<p className="px-3 py-3 text-sm text-zinc-500">
								{mode === "refund"
									? "No refundable line items on this order."
									: "No line items on file."}
							</p>
						) : (
							<ul className="divide-y divide-zinc-100">
								{visibleItems.map(({ item, index }) => {
									const checked = selectedIndexes.includes(index);
									const title =
										item.title?.trim() || item.name?.trim() || "Untitled item";
									const qty = refundableQuantity(item);
									const total = lineItemTotal(item);
									return (
										<li key={item.id ?? `${title}-${index}`}>
											<label
												className={cn(
													"flex items-center justify-between gap-3 px-3 py-2 text-[13px]",
													canEdit ? "cursor-pointer" : "",
												)}>
												<span className="flex min-w-0 items-center gap-2">
													<CardCheckbox
														checked={checked}
														disabled={!canEdit || isPending}
														label={`${mode === "refund" ? "Refund" : "Replace"} ${qty}× ${title}`}
														onChange={() => toggleItem(index)}
													/>
													<span
														className={cn(
															"truncate",
															checked ? "text-zinc-800" : "text-zinc-400",
														)}>
														{qty}× {title}
													</span>
												</span>
												{mode === "refund" && (
													<span className="shrink-0 tabular-nums text-zinc-800">
														{total == null
															? "—"
															: formatCurrency(total, currency)}
													</span>
												)}
											</label>
										</li>
									);
								})}
							</ul>
						)}

						{mode === "refund" && hasShipping && (
							<div
								className={cn(
									"flex items-center justify-between gap-3 px-3 py-2 pl-9 text-[13px]",
									includeShipping ? "text-zinc-600" : "text-zinc-400",
								)}>
								<span className="flex min-w-0 items-center gap-1.5">
									<Truck className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
									<span className="truncate">Shipping · {shippingTitle}</span>
								</span>
								<span
									className={cn(
										"shrink-0 tabular-nums",
										includeShipping ? "text-zinc-800" : "text-zinc-400",
									)}>
									{formatCurrency(shippingAmount ?? 0, currency)}
								</span>
							</div>
						)}

						<div className="border-t border-zinc-100 px-3 py-2">
							<div className="flex items-center justify-between gap-3 text-[13px]">
								<span className="text-zinc-500">
									{mode === "refund"
										? refundSummaryLabel(
												selectedIndexes.length,
												includeShipping && hasShipping,
											)
										: replaceSummaryLabel(selectedIndexes.length)}
								</span>
								{mode === "refund" && (
									<span className="font-bold tabular-nums text-red-500">
										{formatCurrency(refundTotal, currency)}
									</span>
								)}
							</div>
						</div>
					</div>

					{mode === "refund" && hasShipping && (
						<label
							className={cn(
								"mt-3 flex items-center justify-between gap-3 text-[13px]",
								canEdit ? "cursor-pointer" : "",
							)}>
							<span className="flex items-center gap-2 text-zinc-700">
								<CardCheckbox
									checked={includeShipping}
									disabled={!canEdit || isPending}
									label="Include shipping"
									onChange={toggleShipping}
								/>
								<Truck className="h-3.5 w-3.5 text-zinc-400" />
								Include shipping
							</span>
							<span className="shrink-0 tabular-nums text-zinc-800">
								{formatCurrency(shippingAmount ?? 0, currency)}
							</span>
						</label>
					)}

					{mode === "refund" && customAmountOpen && (
						<label className="mt-3 flex items-center justify-between gap-2">
							<span className="text-[13px] text-zinc-600">Custom amount</span>
							<span className="flex items-center gap-1">
								<span className="text-[13px] font-semibold text-black">$</span>
								<input
									type="text"
									inputMode="decimal"
									value={customAmountText}
									disabled={!canEdit || isPending}
									placeholder="0.00"
									onChange={(event) => {
										const next = event.target.value;
										if (next === "" || AMOUNT_PATTERN.test(next)) {
											setCustomAmountText(next);
										}
									}}
									onBlur={persistCustomAmount}
									onKeyDown={(event) => {
										if (event.key === "Enter") event.currentTarget.blur();
									}}
									className="w-20 rounded-md border border-zinc-200 bg-white px-2 py-1 text-right text-[13px] font-semibold tabular-nums text-black outline-none focus:border-zinc-400"
									aria-label="Custom refund amount in dollars"
								/>
							</span>
						</label>
					)}

					{mode === "refund" && (
						<div className="mt-3 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2">
							<TriangleAlert className="h-3.5 w-3.5 shrink-0 text-red-500" />
							<p className="text-[13px] font-medium text-red-700">
								Refunds are irreversible
							</p>
						</div>
					)}

					{canEdit && (
						<div className="relative mt-3 flex items-center gap-2">
							<button
								type="button"
								onClick={submit}
								disabled={!canSubmit}
								className={cn(
									"flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors disabled:opacity-50",
									mode === "refund"
										? "bg-red-500 text-white hover:bg-red-600"
										: "bg-[#DCF97B] text-black hover:bg-[#d4f25e]",
								)}>
								{isPending ? (
									<Loader2 className="h-3.5 w-3.5 animate-spin" />
								) : (
									<Check className="h-3.5 w-3.5" />
								)}
								{isPending
									? mode === "refund"
										? "Issuing…"
										: "Confirming…"
									: mode === "refund"
										? "Issue refund"
										: "Issue replacement"}
								{!isPending && (
									<span className="ml-1 text-[11px] font-normal opacity-80">
										⌘⏎
									</span>
								)}
							</button>
							<button
								type="button"
								onClick={() => setMenuOpen((open) => !open)}
								className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-[13px] font-medium text-zinc-700 transition-colors hover:bg-zinc-50"
								aria-expanded={menuOpen}
								aria-haspopup="menu">
								Edit
								<MoreHorizontal className="h-3.5 w-3.5 text-zinc-400" />
							</button>
							{menuOpen && (
								<div
									role="menu"
									className="absolute right-0 top-full z-10 mt-1 min-w-[160px] overflow-hidden rounded-lg border border-zinc-200 bg-white py-1 shadow-sm">
									<button
										type="button"
										role="menuitem"
										className="flex w-full px-3 py-1.5 text-left text-[13px] text-zinc-700 hover:bg-zinc-50"
										onClick={() => {
											setSelectedIndexes(
												visibleItems.map(({ index }) => index),
											);
											setCustomAmountOpen(false);
											persistSelection(visibleItems.map(({ index }) => index));
											setMenuOpen(false);
										}}>
										Select all
									</button>
									<button
										type="button"
										role="menuitem"
										className="flex w-full px-3 py-1.5 text-left text-[13px] text-zinc-700 hover:bg-zinc-50"
										onClick={() => {
											setSelectedIndexes([]);
											setCustomAmountOpen(false);
											persistSelection([]);
											setMenuOpen(false);
										}}>
										Deselect all
									</button>
									{mode === "refund" && (
										<button
											type="button"
											role="menuitem"
											className="flex w-full px-3 py-1.5 text-left text-[13px] text-zinc-700 hover:bg-zinc-50"
											onClick={() => {
												setCustomAmountText(computedTotal.toFixed(2));
												setCustomAmountOpen(true);
												setMenuOpen(false);
											}}>
											Custom amount
										</button>
									)}
								</div>
							)}
						</div>
					)}
				</>
			)}

			{status !== "idle" && statusMessage && (
				<p
					className={cn(
						"mt-2 text-[13px]",
						status === "success" ? "text-emerald-700" : "text-red-600",
					)}>
					{statusMessage}
				</p>
			)}
		</div>
	);
}

function ModeToggle({
	mode,
	disabled,
	onChange,
}: {
	mode: Mode;
	disabled?: boolean;
	onChange: (next: Mode) => void;
}) {
	return (
		<div
			role="tablist"
			aria-label="Replace or refund"
			className="relative isolate grid grid-cols-2 rounded-full bg-zinc-100 p-0.5">
			<span
				aria-hidden
				className={cn(
					"absolute inset-y-0.5 left-0.5 z-0 w-[calc(50%-2px)] rounded-full transition-transform duration-200 ease-out",
					mode === "refund"
						? "translate-x-full bg-red-50"
						: "translate-x-0 bg-white shadow-sm",
				)}
			/>
			<button
				type="button"
				role="tab"
				aria-selected={mode === "replace"}
				disabled={disabled && mode !== "replace"}
				onClick={() => onChange("replace")}
				className={cn(
					"relative z-10 inline-flex items-center justify-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors disabled:opacity-50",
					mode === "replace" ? "text-zinc-900" : "text-zinc-500",
				)}>
				{/* eslint-disable-next-line @next/next/no-img-element */}
				<img
					src="/shipping-box.svg"
					alt=""
					className={cn("h-3 w-3", mode !== "replace" && "opacity-50")}
				/>
				Replace
			</button>
			<button
				type="button"
				role="tab"
				aria-selected={mode === "refund"}
				disabled={disabled && mode !== "refund"}
				onClick={() => onChange("refund")}
				className={cn(
					"relative z-10 inline-flex items-center justify-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors disabled:opacity-50",
					mode === "refund" ? "text-red-600" : "text-zinc-500",
				)}>
				<SquarePlus className="h-3 w-3" />
				Refund
			</button>
		</div>
	);
}

function CardCheckbox({
	checked,
	disabled,
	label,
	onChange,
}: {
	checked: boolean;
	disabled?: boolean;
	label: string;
	onChange: () => void;
}) {
	return (
		<button
			type="button"
			role="checkbox"
			aria-checked={checked}
			aria-label={label}
			disabled={disabled}
			onClick={(event) => {
				event.preventDefault();
				onChange();
			}}
			className={cn(
				"flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] transition-colors disabled:opacity-50",
				checked ? "bg-zinc-900 text-white" : "border border-zinc-300 bg-white",
			)}>
			{checked && <Check className="h-3 w-3" />}
		</button>
	);
}

function CardSkeleton() {
	return (
		<div className="mt-4 animate-pulse space-y-2">
			<div className="h-16 rounded-lg bg-zinc-100" />
			<div className="h-9 rounded-lg bg-zinc-100" />
			<div className="h-9 rounded-lg bg-zinc-100" />
		</div>
	);
}

function namedLineItems(order: Order | null): OrderLineItem[] {
	if (!order) return [];
	return order.lineItems.edges
		.map((edge) => edge.node)
		.filter((item) => Boolean(item.name?.trim() || item.title?.trim()));
}

function refundableQuantity(item: OrderLineItem): number {
	// NOTE: `refundableQuantity` is not on the current Shopify line-item
	// payload (`ORDER_FIELDS` in lib/shopify/orders.ts). Add
	// `refundableQuantity` (and optionally fulfillment / already-refunded
	// units) to filter fulfilled, not-already-refunded items. Until then,
	// ordered quantity is treated as refundable.
	const extra = item as OrderLineItem & { refundableQuantity?: number };
	if (typeof extra.refundableQuantity === "number") {
		return extra.refundableQuantity;
	}
	return item.quantity;
}

function customerFirstName(
	customerName: string | null,
	order: Order | null,
): string {
	// NOTE: `order.customer.firstName` is not on the current Shopify order
	// payload (`ORDER_FIELDS` / `toOrder`). Add `customer { firstName }` to
	// the Admin API query to use the order's customer object. Falling back
	// to the ticket customer name.
	const fromOrder = (
		order as (Order & { customer?: { firstName?: string | null } }) | null
	)?.customer?.firstName?.trim();
	if (fromOrder) return fromOrder;
	const fromTicket = customerName?.trim().split(/[\s@]/)[0];
	return fromTicket || "the customer";
}

function indexesFromStored(
	stored: number[] | null,
	eligible: number[],
): number[] {
	if (stored == null) return eligible;
	const allowed = new Set(eligible);
	return stored.filter((index) => allowed.has(index));
}

function refundSummaryLabel(
	itemCount: number,
	includeShipping: boolean,
): string {
	const items =
		itemCount === 0
			? "No items"
			: itemCount === 1
				? "1 item"
				: `${itemCount} items`;
	if (includeShipping) {
		return itemCount === 0 ? "Shipping" : `${items} + shipping`;
	}
	return items;
}

function replaceSummaryLabel(itemCount: number): string {
	if (itemCount === 0) return "No items";
	return itemCount === 1 ? "1 item" : `${itemCount} items`;
}

function parseAmountText(raw: string): number | null {
	const cleaned = raw.trim();
	if (cleaned === "" || cleaned === ".") return null;
	const next = Number(cleaned);
	if (!Number.isFinite(next)) return null;
	return Math.max(0, roundToCents(next));
}

function roundToCents(value: number): number {
	return Math.round(value * 100) / 100;
}

function isEditableTarget(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	if (target.isContentEditable) return true;
	return Boolean(
		target.closest(
			"input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='textbox']",
		),
	);
}
