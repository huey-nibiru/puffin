"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
	Check,
	Loader2,
	Minus,
	MoreHorizontal,
	Plus,
	Receipt,
	SquarePlus,
	Tag,
	TriangleAlert,
	Truck,
} from "lucide-react";
import { cn } from "../_shared/cn";
import { formatCurrency } from "../_shared/format";
import {
	indexedOrderLineItems,
	lineItemTotal,
	orderCardDiscountAmount,
	orderCardTotal,
	orderDiscountLabel,
	shippingAmount as orderShippingAmount,
	type Order,
	type OrderLineItem,
} from "../_shared/shopify-order";
import {
	confirmTicketAction,
	selectTicketAction,
	updateRefundAmount,
	updateRefundItems,
	updateReplacementItems,
} from "../actions/select-action";
import { confirmedActionError, type ActionType } from "../_shared/action-types";
import { useShopifyOrder } from "./use-shopify-order";
import {
	refundableUnitCount,
	type ItemQuantitySelection,
} from "@/lib/shopify/line-quantity";

type Mode = "refund" | "replace";

type RefundReplacementCardProps = {
	ticketId: string;
	actionId: string | null;
	selectedActionType: ActionType | null;
	refundAmount: number | null;
	refundItemIndexes: number[] | null;
	refundItemQuantities: ItemQuantitySelection[] | null;
	replacementItemIndexes: number[] | null;
	replacementItemQuantities: ItemQuantitySelection[] | null;
	orderId: string | null;
	customerName: string | null;
	canEdit: boolean;
	includeShipping?: boolean | null;
	refreshKey?: string | null;
};

const AMOUNT_PATTERN = /^\d*\.?\d{0,2}$/;

export function RefundReplacementCard({
	ticketId,
	actionId,
	selectedActionType,
	refundAmount: _,
	refundItemIndexes,
	refundItemQuantities,
	replacementItemIndexes,
	replacementItemQuantities,
	orderId,
	customerName,
	canEdit,
	includeShipping: storedIncludeShipping,
	refreshKey,
}: RefundReplacementCardProps) {
	const router = useRouter();
	const { order, isLoading, error } = useShopifyOrder(orderId, refreshKey);
	const [isPending, startTransition] = useTransition();
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [mode, setMode] = useState<Mode>(() =>
		selectedActionType === "issue_replacement" ? "replace" : "refund",
	);
	const [quantities, setQuantities] = useState<Record<number, number>>({});
	const [includeShipping, setIncludeShipping] = useState(
		storedIncludeShipping !== false,
	);
	const [menuOpen, setMenuOpen] = useState(false);
	const [customAmountOpen, setCustomAmountOpen] = useState(false);
	const [customAmountText, setCustomAmountText] = useState("");
	const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
	const [statusMessage, setStatusMessage] = useState<string | null>(null);

	const orderItems = useMemo(
		() => (order ? indexedOrderLineItems(order) : []),
		[order],
	);

	function itemAt(index: number): OrderLineItem | undefined {
		return orderItems.find((entry) => entry.index === index)?.item;
	}

	function linePrice(item: OrderLineItem): number {
		return lineItemTotal(item) ?? 0;
	}

	const shippingTitle = order?.shippingLine?.title?.trim() || null;
	const shippingAmount = order ? orderShippingAmount(order) : null;
	const hasShipping = Boolean(shippingTitle) && (shippingAmount ?? 0) > 0;
	const discountLabel = order ? orderDiscountLabel(order) : null;
	const selectedUnitCount = Object.values(quantities).reduce(
		(sum, quantity) => sum + quantity,
		0,
	);
	const selectedLineSum = roundToCents(
		orderItems.reduce((sum, entry) => {
			const units =
				mode === "refund"
					? Math.min(capFor(entry.item, mode), unitsOf(quantities, entry.index))
					: unitsOf(quantities, entry.index);
			return sum + lineAmountForUnits(entry.item, units);
		}, 0),
	);
	const orderLineSum = roundToCents(
		orderItems.reduce((sum, entry) => sum + linePrice(entry.item), 0),
	);
	const fullDiscount = order ? (orderCardDiscountAmount(order) ?? 0) : 0;
	// Stock-up / bundle pricing only applies when the whole order is refunded.
	// A partial selection keeps each line's own price.
	const bundleDiscountApplies = allRefundableUnitsSelected(
		orderItems,
		quantities,
	);
	const discountAmount =
		bundleDiscountApplies && orderLineSum > 0
			? roundToCents(fullDiscount * (selectedLineSum / orderLineSum))
			: 0;
	const hasDiscount = Boolean(discountLabel) && discountAmount > 0;
	const currency =
		order?.currentTotalPriceSet?.shopMoney.currencyCode ??
		order?.totalPriceSet?.shopMoney.currencyCode ??
		order?.currencyCode ??
		"USD";

	function refundAmountFor(
		next: Record<number, number>,
		withShipping = includeShipping,
	) {
		if (!order) return 0;
		const selectedSum = roundToCents(
			orderItems.reduce((sum, entry) => {
				const units = Math.min(
					capFor(entry.item, "refund"),
					unitsOf(next, entry.index),
				);
				return sum + lineAmountForUnits(entry.item, units);
			}, 0),
		);
		const anySelected = selectedSum > 0;
		const shippingPart =
			withShipping && hasShipping ? (shippingAmount ?? 0) : 0;
		if (!anySelected) return roundToCents(shippingPart);
		const cardTotal = orderCardTotal(order);
		const shippingOff =
			withShipping || !hasShipping ? 0 : (shippingAmount ?? 0);
		if (cardTotal != null && allRefundableUnitsSelected(orderItems, next)) {
			return roundToCents(Math.max(0, cardTotal - shippingOff));
		}
		const selectedTax = roundToCents(
			orderItems.reduce((sum, entry) => {
				const units = Math.min(
					capFor(entry.item, "refund"),
					unitsOf(next, entry.index),
				);
				return sum + lineTaxForUnits(entry.item, units);
			}, 0),
		);
		const partial = roundToCents(selectedSum + selectedTax + shippingPart);
		if (cardTotal == null) return partial;
		return roundToCents(
			Math.min(partial, Math.max(0, cardTotal - shippingOff)),
		);
	}

	const computedTotal = mode === "refund" ? refundAmountFor(quantities) : 0;
	const customAmount = customAmountOpen
		? parseAmountText(customAmountText)
		: null;
	const refundTotal = customAmount ?? computedTotal;
	const firstName = customerFirstName(customerName, order);

	useEffect(() => {
		// eslint-disable-next-line react-hooks/set-state-in-effect
		setMode(selectedActionType === "issue_replacement" ? "replace" : "refund");
	}, [ticketId, actionId, selectedActionType]);

	useEffect(() => {
		const storedIndexes =
			mode === "replace" ? replacementItemIndexes : refundItemIndexes;
		const storedQuantities =
			mode === "replace" ? replacementItemQuantities : refundItemQuantities;
		// eslint-disable-next-line react-hooks/set-state-in-effect
		setQuantities(
			quantitiesFromStored(storedIndexes, storedQuantities, orderItems, mode),
		);
	}, [
		ticketId,
		actionId,
		mode,
		refundItemIndexes,
		refundItemQuantities,
		replacementItemIndexes,
		replacementItemQuantities,
		orderItems,
	]);

	useEffect(() => {
		setMenuOpen(false);
		setStatus("idle");
		setStatusMessage(null);
		setCustomAmountOpen(false);
		setCustomAmountText("");
	}, [ticketId, actionId, mode]);

	useEffect(() => {
		setIncludeShipping(storedIncludeShipping !== false);
	}, [ticketId, actionId, storedIncludeShipping]);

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
		quantities,
		includeShipping,
		refundTotal,
		customAmountOpen,
	]);

	const canSubmit =
		canEdit &&
		Boolean(actionId) &&
		Boolean(orderId) &&
		Boolean(order) &&
		!isPending &&
		(mode === "replace" ? selectedUnitCount > 0 : refundTotal > 0);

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

	async function ensureActionType(
		needed: "issue_refund" | "issue_replacement",
	) {
		if (selectedActionType === needed) return;
		await selectTicketAction(ticketId, needed);
	}

	function persistSelection(
		next: Record<number, number>,
		nextIncludeShipping = includeShipping,
		options?: { keepCustom?: boolean },
	) {
		if (!actionId || !canEdit) return;
		const needed = mode === "refund" ? "issue_refund" : "issue_replacement";
		const selections = selectionList(next);
		const indexes = selections.map((entry) => entry.index);
		startTransition(async () => {
			try {
				await ensureActionType(needed);
				if (mode === "replace") {
					await updateReplacementItems(ticketId, actionId, indexes, selections);
					return;
				}
				const items = refundAmountFor(next, nextIncludeShipping);
				const keepCustom = options?.keepCustom ?? customAmountOpen;
				const parsedCustom = keepCustom
					? parseAmountText(customAmountText)
					: null;
				await updateRefundItems(ticketId, actionId, indexes, {
					includeShipping: nextIncludeShipping,
					includeDiscount: allRefundableUnitsSelected(orderItems, next),
					amount: parsedCustom ?? items,
					quantities: selections,
				});
			} catch (err) {
				setStatus("error");
				setStatusMessage(
					err instanceof Error ? err.message : "Couldn't save this selection.",
				);
			}
		});
	}

	function setItemQuantity(index: number, quantity: number) {
		if (!canEdit) return;
		const item = itemAt(index);
		if (!item) return;
		const max = capFor(item, mode);
		const clamped = Math.min(max, Math.max(0, Math.round(quantity)));
		const next = { ...quantities };
		if (clamped <= 0) delete next[index];
		else next[index] = clamped;
		setQuantities(next);
		setCustomAmountOpen(false);
		setCustomAmountText("");
		persistSelection(next, includeShipping, { keepCustom: false });
	}

	function toggleShipping() {
		if (!canEdit || !hasShipping) return;
		const next = !includeShipping;
		setIncludeShipping(next);
		setCustomAmountOpen(false);
		setCustomAmountText("");
		persistSelection(quantities, next, { keepCustom: false });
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
			try {
				await ensureActionType("issue_refund");
				await updateRefundAmount(ticketId, actionId, parsed);
			} catch (err) {
				setStatus("error");
				setStatusMessage(
					err instanceof Error
						? err.message
						: "Couldn't save this refund amount.",
				);
			}
		});
	}

	function submit() {
		if (!canSubmit || !actionId) return;
		setStatus("idle");
		setStatusMessage(null);
		setIsSubmitting(true);
		startTransition(async () => {
			try {
				const needed = mode === "refund" ? "issue_refund" : "issue_replacement";
				if (selectedActionType !== needed) {
					await selectTicketAction(ticketId, needed);
				}
				const selections = selectionList(quantities);
				const indexes = selections.map((entry) => entry.index);
				if (mode === "replace") {
					await updateReplacementItems(ticketId, actionId, indexes, selections);
				} else {
					await updateRefundItems(ticketId, actionId, indexes, {
						includeShipping,
						includeDiscount: allRefundableUnitsSelected(orderItems, quantities),
						amount: refundTotal,
						quantities: selections,
					});
				}
				const result = await confirmTicketAction(ticketId, actionId);
				const actionError = confirmedActionError(result);
				if (actionError) {
					setStatus("error");
					setStatusMessage(actionError);
					return;
				}
				setStatus("success");
				const replacementName =
					result && typeof result.replacementOrderName === "string"
						? result.replacementOrderName
						: null;
				setStatusMessage(
					mode === "refund"
						? "Refund issued to the original payment method."
						: replacementName
							? `Replacement ${replacementName} created.`
							: "Replacement order created.",
				);
				window.dispatchEvent(new Event("puffin:focus-reply"));
				router.refresh();
			} catch (err) {
				setStatus("error");
				setStatusMessage(
					err instanceof Error
						? err.message
						: mode === "refund"
							? "Couldn't issue this refund."
							: "Couldn't issue this replacement.",
				);
			} finally {
				setIsSubmitting(false);
			}
		});
	}

	return (
		<div className="w-full rounded-2xl border border-zinc-200 bg-surface p-4">
			<div className="flex items-center justify-between gap-2">
				<ModeToggle mode={mode} disabled={!canEdit} onChange={switchMode} />
				{mode === "refund" && (
					<p className="shrink-0 text-sm font-bold tabular-nums text-foreground">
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
							: "bg-accent-soft text-accent",
					)}>
					{mode === "refund" ? (
						<Receipt className="h-4 w-4" />
					) : (
						// eslint-disable-next-line @next/next/no-img-element
						<img src="/shipping-box.svg" alt="" className="h-4 w-4" />
					)}
				</div>
				<div className="min-w-0">
					<p className="text-sm font-semibold text-foreground">
						{mode === "refund" ? "Issue refund" : "Issue replacement"}
					</p>
					<p className="mt-0.5 text-[13px] leading-snug text-zinc-500">
						{mode === "refund"
							? customAmountOpen && selectedUnitCount === 0
								? `Refund a custom amount to ${firstName}'s original payment method.`
								: hasDiscount
									? `Refund the selected quantities to ${firstName}'s original payment method, including ${discountLabel}.`
									: `Refund the selected quantities to ${firstName}'s original payment method.`
							: `Send the selected quantities to ${firstName}.`}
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
						{orderItems.length === 0 ? (
							<p className="px-3 py-3 text-sm text-zinc-500">
								No line items on file.
							</p>
						) : (
							<ul className="divide-y divide-zinc-100">
								{orderItems.map(({ item, index }) => {
									const title =
										item.title?.trim() || item.name?.trim() || "Untitled item";
									const max = capFor(item, mode);
									const selectedQty = Math.min(max, unitsOf(quantities, index));
									const refunded = Math.max(0, item.refundedQuantity ?? 0);
									const rowAmount =
										selectedQty > 0
											? lineAmountForUnits(item, selectedQty)
											: linePrice(item);
									const verb = mode === "refund" ? "Refund" : "Replace";
									return (
										<li
											key={item.id ?? `${title}-${index}`}
											className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
											<span className="flex min-w-0 items-center gap-2">
												<QuantityStepper
													value={selectedQty}
													max={max}
													disabled={!canEdit || isPending || max <= 0}
													label={`${verb} quantity for ${title}`}
													onChange={(next) => setItemQuantity(index, next)}
												/>
												<span className="min-w-0">
													<span
														className={cn(
															"block truncate",
															selectedQty > 0
																? "text-zinc-800"
																: "text-zinc-400",
														)}>
														{title}
													</span>
													<span className="block text-[11px] text-zinc-400">
														{max <= 0
															? "Fully refunded"
															: refunded > 0
																? `${refunded} already refunded · ${max} left`
																: `of ${max}`}
													</span>
												</span>
											</span>
											{mode === "refund" && (
												<span
													className={cn(
														"shrink-0 tabular-nums",
														selectedQty > 0 ? "text-zinc-800" : "text-zinc-400",
													)}>
													{formatCurrency(rowAmount, currency)}
												</span>
											)}
										</li>
									);
								})}
							</ul>
						)}

						{mode === "refund" && hasShipping && (
							<div
								className={cn(
									"flex items-center justify-between gap-3 px-3 py-2 text-[13px]",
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

						{mode === "refund" && hasDiscount && (
							<div className="flex items-center justify-between gap-3 px-3 py-2 text-[13px] text-zinc-600">
								<span className="flex min-w-0 items-center gap-1.5">
									<Tag className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
									<span className="truncate">Discount · {discountLabel}</span>
								</span>
								<span className="shrink-0 tabular-nums text-emerald-700">
									−{formatCurrency(discountAmount, currency)}
								</span>
							</div>
						)}

						<div className="border-t border-zinc-100 px-3 py-2">
							<div className="flex items-center justify-between gap-3 text-[13px]">
								<span className="text-zinc-500">
									{mode === "refund"
										? customAmountOpen
											? "Custom amount"
											: refundSummaryLabel(
													selectedUnitCount,
													includeShipping && hasShipping,
													hasDiscount ? discountLabel : null,
												)
										: replaceSummaryLabel(selectedUnitCount)}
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
								<span className="text-[13px] font-semibold text-foreground">
									$
								</span>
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
									className="w-20 rounded-md border border-zinc-200 bg-surface px-2 py-1 text-right text-[13px] font-semibold tabular-nums text-foreground outline-none focus:border-zinc-400"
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
										: "bg-accent text-white hover:bg-accent-hover",
								)}>
								{isSubmitting ? (
									<Loader2 className="h-3.5 w-3.5 animate-spin" />
								) : (
									<Check className="h-3.5 w-3.5" />
								)}
								{isSubmitting
									? "Issuing…"
									: mode === "refund"
										? "Issue refund"
										: "Issue replacement"}
								{!isSubmitting && (
									<span className="ml-1 text-[11px] font-normal opacity-80">
										⌘⏎
									</span>
								)}
							</button>
							<button
								type="button"
								onClick={() => setMenuOpen((open) => !open)}
								className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-200 bg-surface px-3 py-2 text-[13px] font-medium text-zinc-700 transition-colors hover:bg-zinc-50"
								aria-expanded={menuOpen}
								aria-haspopup="menu">
								Edit
								<MoreHorizontal className="h-3.5 w-3.5 text-zinc-400" />
							</button>
							{menuOpen && (
								<div
									role="menu"
									className="absolute right-0 top-full z-10 mt-1 min-w-[160px] overflow-hidden rounded-lg border border-zinc-200 bg-surface py-1 shadow-sm">
									<button
										type="button"
										role="menuitem"
										className="flex w-full px-3 py-1.5 text-left text-[13px] text-zinc-700 hover:bg-zinc-50"
										onClick={() => {
											const next = quantitiesAtMax(orderItems, mode);
											setQuantities(next);
											setCustomAmountOpen(false);
											setCustomAmountText("");
											persistSelection(next, includeShipping, {
												keepCustom: false,
											});
											setMenuOpen(false);
										}}>
										Select all
									</button>
									<button
										type="button"
										role="menuitem"
										className="flex w-full px-3 py-1.5 text-left text-[13px] text-zinc-700 hover:bg-zinc-50"
										onClick={() => {
											setQuantities({});
											setCustomAmountOpen(false);
											setCustomAmountText("");
											persistSelection({}, includeShipping, {
												keepCustom: false,
											});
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
			className="replace-refund-toggle relative isolate grid grid-cols-2 rounded-full bg-zinc-100 p-0.5">
			<span
				aria-hidden
				className={cn(
					"absolute inset-y-0.5 left-0.5 z-0 w-[calc(50%-2px)] rounded-full transition-transform duration-200 ease-out",
					mode === "refund"
						? "translate-x-full bg-red-50"
						: "translate-x-0 bg-surface shadow-sm",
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
					mode === "replace" ? "text-foreground" : "text-zinc-500",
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
				checked ? "bg-accent text-white" : "border border-zinc-300 bg-surface",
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

function QuantityStepper({
	value,
	max,
	disabled,
	label,
	onChange,
}: {
	value: number;
	max: number;
	disabled?: boolean;
	label: string;
	onChange: (next: number) => void;
}) {
	return (
		<span className="inline-flex shrink-0 items-center overflow-hidden rounded-md border border-zinc-200 bg-surface">
			<button
				type="button"
				aria-label={`Decrease ${label}`}
				disabled={disabled || value <= 0}
				onClick={() => onChange(value - 1)}
				className="flex h-6 w-6 items-center justify-center text-zinc-600 hover:bg-zinc-50 disabled:opacity-30">
				<Minus className="h-3 w-3" />
			</button>
			<span className="w-5 text-center text-[12px] font-semibold tabular-nums text-foreground">
				{value}
			</span>
			<button
				type="button"
				aria-label={`Increase ${label}`}
				disabled={disabled || value >= max}
				onClick={() => onChange(value + 1)}
				className="flex h-6 w-6 items-center justify-center text-zinc-600 hover:bg-zinc-50 disabled:opacity-30">
				<Plus className="h-3 w-3" />
			</button>
		</span>
	);
}

function capFor(item: OrderLineItem, mode: Mode): number {
	if (mode === "replace") return Math.max(0, item.quantity);
	return refundableUnitCount(item);
}

function unitsOf(quantities: Record<number, number>, index: number): number {
	const quantity = quantities[index] ?? 0;
	return quantity > 0 ? quantity : 0;
}

function lineAmountForUnits(item: OrderLineItem, units: number): number {
	const total = lineItemTotal(item) ?? 0;
	const qty = item.quantity > 0 ? item.quantity : 1;
	if (units <= 0) return 0;
	if (units >= qty) return total;
	return roundToCents((total * units) / qty);
}

function lineTaxForUnits(item: OrderLineItem, units: number): number {
	const tax = Number(item.taxAmount);
	if (!Number.isFinite(tax) || tax <= 0 || units <= 0) return 0;
	const qty = item.quantity > 0 ? item.quantity : 1;
	if (units >= qty) return roundToCents(tax);
	return roundToCents((tax * units) / qty);
}

function allRefundableUnitsSelected(
	items: Array<{ item: OrderLineItem; index: number }>,
	quantities: Record<number, number>,
): boolean {
	return (
		items.length > 0 &&
		items.every((entry) => {
			const cap = capFor(entry.item, "refund");
			if (cap <= 0) return true;
			return unitsOf(quantities, entry.index) >= cap;
		})
	);
}

function selectionList(
	quantities: Record<number, number>,
): ItemQuantitySelection[] {
	return Object.entries(quantities)
		.map(([index, quantity]) => ({ index: Number(index), quantity }))
		.filter(
			(entry) =>
				Number.isInteger(entry.index) &&
				entry.index >= 0 &&
				Number.isInteger(entry.quantity) &&
				entry.quantity > 0,
		)
		.sort((a, b) => a.index - b.index);
}

function quantitiesFromStored(
	storedIndexes: number[] | null,
	storedQuantities: ItemQuantitySelection[] | null,
	items: Array<{ item: OrderLineItem; index: number }>,
	mode: Mode,
): Record<number, number> {
	const next: Record<number, number> = {};
	if (storedQuantities) {
		const explicit = new Map(
			storedQuantities.map((entry) => [entry.index, entry.quantity]),
		);
		for (const { item, index } of items) {
			const requested = explicit.get(index);
			if (requested == null || requested <= 0) continue;
			const quantity = Math.min(capFor(item, mode), requested);
			if (quantity > 0) next[index] = quantity;
		}
		return next;
	}

	const selected = storedIndexes ? new Set(storedIndexes) : null;
	for (const { item, index } of items) {
		if (selected && !selected.has(index)) continue;
		const max = capFor(item, mode);
		if (max > 0) next[index] = max;
	}
	return next;
}

function quantitiesAtMax(
	items: Array<{ item: OrderLineItem; index: number }>,
	mode: Mode,
): Record<number, number> {
	const next: Record<number, number> = {};
	for (const { item, index } of items) {
		const max = capFor(item, mode);
		if (max > 0) next[index] = max;
	}
	return next;
}

function refundSummaryLabel(
	unitCount: number,
	includeShipping: boolean,
	discountLabel: string | null,
): string {
	const items =
		unitCount === 0
			? "No items"
			: unitCount === 1
				? "1 unit"
				: `${unitCount} units`;
	const base = includeShipping
		? unitCount === 0
			? "Shipping"
			: `${items} + shipping`
		: items;
	if (!discountLabel) return base;
	return `${base} · ${discountLabel}`;
}

function replaceSummaryLabel(unitCount: number): string {
	if (unitCount === 0) return "No items";
	return unitCount === 1 ? "1 unit" : `${unitCount} units`;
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
