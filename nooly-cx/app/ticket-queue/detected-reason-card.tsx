"use client";

import { useEffect, useState, useTransition } from "react";
import {
	ACTION_TYPE_LABELS,
	TICKET_CATEGORY_LABELS,
	type ActionType,
} from "./action-types";
import { formatAssigneeWithEmail, formatCurrency, formatShortDate } from "./format";
import { CheckIcon, ExternalLinkIcon, SparkleIcon } from "./icons";
import type {
	OrderTrackingShipment,
	TicketAssignee,
	TicketOrderItem,
} from "./queue-types";
import {
	confirmTicketAction,
	updateEscalateTarget,
	updateRefundAmount,
	updateRefundItems,
	updateReplacementItems,
} from "./select-action";
import { TicketActionSelect } from "./ticket-action-select";

type DetectedReasonCardProps = {
	ticketId: string;
	actionId: string | null;
	selectedActionType: ActionType | null;
	category: string | null;
	refundAmount: number | null;
	refundItemIndexes: number[] | null;
	replacementItemIndexes: number[] | null;
	orderTotal: number | null;
	orderItems: TicketOrderItem[];
	tracking: OrderTrackingShipment[];
	hasMatchedOrder: boolean;
	canEdit: boolean;
	admins: TicketAssignee[];
	escalateToUserId: string | null;
};

const AMOUNT_PATTERN = /^\d*\.?\d{0,2}$/;

function amountTextFrom(
	refundAmount: number | null,
	orderTotal: number | null,
): string {
	const value = refundAmount ?? orderTotal;
	if (value == null) return "";
	return value.toFixed(2);
}

function parseAmountText(raw: string): number | null {
	const cleaned = raw.trim();
	if (cleaned === "" || cleaned === ".") return null;
	const next = Number(cleaned);
	if (!Number.isFinite(next)) return null;
	return Math.max(0, Math.round(next * 100) / 100);
}

function selectedIndexesFrom(
	stored: number[] | null,
	itemCount: number,
): number[] {
	if (stored == null) {
		return Array.from({ length: itemCount }, (_, index) => index);
	}
	return stored.filter((index) => index >= 0 && index < itemCount);
}

function lineTotal(item: TicketOrderItem): number | null {
	if (item.price == null) return null;
	return Math.round(item.price * item.quantity * 100) / 100;
}

export function DetectedReasonCard({
	ticketId,
	actionId,
	selectedActionType,
	category,
	refundAmount,
	refundItemIndexes,
	replacementItemIndexes,
	orderTotal,
	orderItems,
	tracking,
	hasMatchedOrder,
	canEdit,
	admins,
	escalateToUserId,
}: DetectedReasonCardProps) {
	const [isPending, startTransition] = useTransition();
	const [isChoosingAction, setIsChoosingAction] = useState(false);
	const [amountText, setAmountText] = useState(
		amountTextFrom(refundAmount, orderTotal),
	);
	const [selectedIndexes, setSelectedIndexes] = useState(() =>
		selectedIndexesFrom(
			selectedActionType === "issue_replacement"
				? replacementItemIndexes
				: refundItemIndexes,
			orderItems.length,
		),
	);

	useEffect(() => {
		setAmountText(amountTextFrom(refundAmount, orderTotal));
	}, [ticketId, actionId, refundAmount, orderTotal]);

	useEffect(() => {
		setSelectedIndexes(
			selectedIndexesFrom(
				selectedActionType === "issue_replacement"
					? replacementItemIndexes
					: refundItemIndexes,
				orderItems.length,
			),
		);
	}, [
		ticketId,
		actionId,
		selectedActionType,
		refundItemIndexes,
		replacementItemIndexes,
		orderItems.length,
	]);

	function persistAmount(next: number) {
		if (!actionId || !canEdit) return;
		startTransition(async () => {
			await updateRefundAmount(ticketId, actionId, next);
		});
	}

	function commitAmount() {
		const parsed = parseAmountText(amountText);
		if (parsed == null) {
			setAmountText(amountTextFrom(refundAmount, orderTotal));
			return;
		}
		setAmountText(parsed.toFixed(2));
		persistAmount(parsed);
	}

	function persistSelectedItems(nextIndexes: number[]) {
		if (!actionId || !canEdit) return;
		startTransition(async () => {
			if (selectedActionType === "issue_replacement") {
				await updateReplacementItems(ticketId, actionId, nextIndexes);
				return;
			}
			await updateRefundItems(ticketId, actionId, nextIndexes);
		});
	}

	function toggleSelectedItem(index: number) {
		if (!canEdit) return;
		const next = selectedIndexes.includes(index)
			? selectedIndexes.filter((value) => value !== index)
			: [...selectedIndexes, index].sort((a, b) => a - b);
		setSelectedIndexes(next);
		persistSelectedItems(next);
	}

	function persistEscalateTarget(userId: string) {
		if (!actionId || !canEdit || !userId) return;
		startTransition(async () => {
			await updateEscalateTarget(ticketId, actionId, userId);
		});
	}

	function handleConfirm() {
		if (!actionId || !canEdit) return;
		if (selectedActionType === "escalate_to_human" && !escalateToUserId) return;
		startTransition(async () => {
			if (selectedActionType === "issue_refund") {
				const parsed = parseAmountText(amountText);
				if (parsed != null) {
					await updateRefundAmount(ticketId, actionId, parsed);
				}
			}
			await confirmTicketAction(ticketId, actionId);
		});
	}

	return (
		<div className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-3">
			<div className="flex items-center gap-2">
				<SparkleIcon className="h-3.5 w-3.5 text-violet-500" />
				<p className="text-[13px] font-semibold text-black">Issue Summary</p>
			</div>
			<p className="mt-1 text-sm text-zinc-700">
				{detectedReasonLabel(selectedActionType, category)}
			</p>
			<p className="mt-1 text-[11px] text-zinc-400">Only visible to you</p>

			{selectedActionType === "issue_refund" && (
				<div className="mt-3">
					<div className="flex items-center justify-between gap-2">
						<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
							Refund amount
						</p>
						<label className="flex items-center gap-1">
							<span className="text-[13px] font-semibold text-black">$</span>
							<input
								type="text"
								inputMode="decimal"
								value={amountText}
								disabled={!actionId || !canEdit}
								placeholder="0.00"
								onChange={(event) => {
									const next = event.target.value;
									if (next === "" || AMOUNT_PATTERN.test(next)) {
										setAmountText(next);
									}
								}}
								onBlur={commitAmount}
								onKeyDown={(event) => {
									if (event.key === "Enter") {
										event.currentTarget.blur();
									}
								}}
								className="w-20 rounded-md border border-zinc-200 bg-white px-2 py-1 text-right text-[13px] font-semibold tabular-nums text-black outline-none focus:border-zinc-400"
								aria-label="Refund amount in dollars"
							/>
						</label>
					</div>
					{orderTotal != null && (
						<p className="mt-1 text-[11px] text-zinc-400">
							Order total {formatCurrency(orderTotal)}
						</p>
					)}
					<OrderItemToggles
						label="Items to refund"
						verb="Refund"
						orderItems={orderItems}
						hasMatchedOrder={hasMatchedOrder}
						selectedIndexes={selectedIndexes}
						canEdit={canEdit}
						disabled={!actionId || !canEdit || isPending}
						onToggle={toggleSelectedItem}
					/>
				</div>
			)}

			{selectedActionType === "issue_replacement" && (
				<div className="mt-3">
					<OrderItemToggles
						label="Items to replace"
						verb="Replace"
						orderItems={orderItems}
						hasMatchedOrder={hasMatchedOrder}
						selectedIndexes={selectedIndexes}
						canEdit={canEdit}
						disabled={!actionId || !canEdit || isPending}
						onToggle={toggleSelectedItem}
					/>
				</div>
			)}

			{selectedActionType === "send_tracking_info" && (
				<TrackingInfoBlock
					tracking={tracking}
					hasMatchedOrder={hasMatchedOrder}
				/>
			)}

			{selectedActionType === "escalate_to_human" && (
				<div className="mt-3">
					<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
						Escalate to
					</p>
					{admins.length === 0 ? (
						<p className="mt-1 text-sm text-zinc-500">
							No admins are available to escalate to.
						</p>
					) : (
						<select
							value={escalateToUserId ?? ""}
							disabled={!actionId || !canEdit || isPending}
							onChange={(event) => persistEscalateTarget(event.target.value)}
							aria-label="Choose an admin to escalate to"
							className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-sm text-black outline-none focus:border-zinc-400 disabled:opacity-50">
							<option value="">Select an admin</option>
							{admins.map((admin) => (
								<option key={admin.id} value={admin.id}>
									{formatAssigneeWithEmail(admin)}
								</option>
							))}
						</select>
					)}
				</div>
			)}

			{canEdit && (
				<div className="mt-3 flex items-center gap-2">
					<button
						type="button"
						onClick={() => setIsChoosingAction((open) => !open)}
						className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-[13px] font-medium text-black transition-colors hover:bg-zinc-50">
						{isChoosingAction ? "Close" : "Change"}
					</button>
					<button
						type="button"
						onClick={handleConfirm}
						disabled={
							isPending ||
							!actionId ||
							(selectedActionType === "escalate_to_human" &&
								(!escalateToUserId || admins.length === 0))
						}
						className="flex items-center gap-1.5 rounded-lg bg-black px-3 py-1.5 text-[13px] font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50">
						<CheckIcon className="h-3.5 w-3.5" />
						{isPending ? "Confirming…" : "Confirm"}
					</button>
				</div>
			)}
			{canEdit && isChoosingAction && (
				<div className="mt-2 overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-sm">
					<TicketActionSelect
						ticketId={ticketId}
						selectedActionType={selectedActionType}
						onSelected={() => setIsChoosingAction(false)}
					/>
				</div>
			)}
		</div>
	);
}

function OrderItemToggles({
	label,
	verb,
	orderItems,
	hasMatchedOrder,
	selectedIndexes,
	canEdit,
	disabled,
	onToggle,
}: {
	label: string;
	verb: string;
	orderItems: TicketOrderItem[];
	hasMatchedOrder: boolean;
	selectedIndexes: number[];
	canEdit: boolean;
	disabled: boolean;
	onToggle: (index: number) => void;
}) {
	return (
		<>
			<p className="mt-3 text-[11px] font-medium uppercase tracking-wide text-zinc-400 first:mt-0">
				{label}
			</p>
			{!hasMatchedOrder ? (
				<p className="mt-1 text-sm text-zinc-500">
					No matching order to list items from.
				</p>
			) : orderItems.length === 0 ? (
				<p className="mt-1 text-sm text-zinc-500">No line items on file.</p>
			) : (
				<ul className="mt-1 space-y-1">
					{orderItems.map((item, index) => {
						const included = selectedIndexes.includes(index);
						const total = lineTotal(item);
						return (
							<li key={`${item.name}-${index}`}>
								<label
									className={`flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-sm ${
										canEdit ? "cursor-pointer hover:bg-white/70" : ""
									} ${included ? "text-zinc-700" : "text-zinc-400"}`}>
									<span className="flex min-w-0 items-center gap-2">
										<input
											type="checkbox"
											checked={included}
											disabled={disabled}
											onChange={() => onToggle(index)}
											className="h-3.5 w-3.5 shrink-0 rounded border-zinc-300 text-black accent-black"
											aria-label={`${verb} ${item.quantity}× ${item.name}`}
										/>
										<span className={included ? "" : "line-through"}>
											{item.quantity}× {item.name}
										</span>
									</span>
									<span className="shrink-0 tabular-nums">
										{total == null ? "—" : formatCurrency(total)}
									</span>
								</label>
							</li>
						);
					})}
				</ul>
			)}
		</>
	);
}

function TrackingInfoBlock({
	tracking,
	hasMatchedOrder,
}: {
	tracking: OrderTrackingShipment[];
	hasMatchedOrder: boolean;
}) {
	return (
		<div className="mt-3">
			<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				Tracking
			</p>
			{!hasMatchedOrder ? (
				<p className="mt-1 text-sm text-zinc-500">
					No matching order to look up tracking.
				</p>
			) : tracking.length === 0 ? (
				<p className="mt-1 text-sm text-zinc-500">
					No tracking on this order yet.
				</p>
			) : (
				<ul className="mt-1.5 space-y-2">
					{tracking.map((shipment, index) => (
						<li
							key={`${shipment.trackingNumber ?? shipment.status ?? "shipment"}-${index}`}>
							<p className="text-[13px] font-semibold text-black">
								{shipment.status ?? "Shipment"}
							</p>
							{(shipment.carrier || shipment.trackingNumber) && (
								<p className="mt-0.5 font-mono text-[13px] text-zinc-700">
									{[shipment.carrier, shipment.trackingNumber]
										.filter(Boolean)
										.join(" · ")}
								</p>
							)}
							{shipment.trackingUrl && (
								<a
									href={shipment.trackingUrl}
									target="_blank"
									rel="noopener noreferrer"
									className="mt-0.5 inline-flex items-center gap-1 text-[12px] font-medium text-zinc-600 underline-offset-2 hover:text-black hover:underline">
									Track shipment
									<ExternalLinkIcon className="h-3 w-3" />
								</a>
							)}
							{shipment.deliveredAt ? (
								<p className="mt-0.5 text-[11px] text-zinc-400">
									Delivered {formatShortDate(shipment.deliveredAt)}
								</p>
							) : shipment.estimatedDeliveryAt ? (
								<p className="mt-0.5 text-[11px] text-zinc-400">
									Est. delivery {formatShortDate(shipment.estimatedDeliveryAt)}
								</p>
							) : null}
						</li>
					))}
				</ul>
			)}
		</div>
	);
}

function detectedReasonLabel(
	actionType: ActionType | null,
	category: string | null,
): string {
	const action = actionType ? ACTION_TYPE_LABELS[actionType] : null;
	const categoryLabel = category
		? (TICKET_CATEGORY_LABELS[category] ?? category)
		: null;
	if (action && categoryLabel) return `${categoryLabel} · ${action}`;
	return action ?? categoryLabel ?? "Needs triage";
}
