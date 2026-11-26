"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
	confirmedActionError,
	issueSummaryLabel,
	isCardConfirmAction,
	type ActionType,
} from "../_shared/action-types";
import { formatAssigneeWithEmail, formatShortDate } from "../_shared/format";
import { CheckIcon, ExternalLinkIcon, SparkleIcon } from "../_shared/icons";
import type {
	OrderTrackingShipment,
	TicketAssignee,
} from "../_shared/queue-types";
import {
	confirmTicketAction,
	updateEscalateTarget,
} from "../actions/select-action";
import { TicketActionSelect } from "../detail/ticket-action-select";

type DetectedReasonCardProps = {
	ticketId: string;
	actionId: string | null;
	selectedActionType: ActionType | null;
	category: string | null;
	tracking: OrderTrackingShipment[];
	hasMatchedOrder: boolean;
	canEdit: boolean;
	admins: TicketAssignee[];
	escalateToUserId: string | null;
};

export function DetectedReasonCard({
	ticketId,
	actionId,
	selectedActionType,
	category,
	tracking,
	hasMatchedOrder,
	canEdit,
	admins,
	escalateToUserId,
}: DetectedReasonCardProps) {
	const router = useRouter();
	const [isPending, startTransition] = useTransition();
	const [isChoosingAction, setIsChoosingAction] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const isResolutionAction = isCardConfirmAction(selectedActionType);

	function persistEscalateTarget(userId: string) {
		if (!actionId || !canEdit || !userId) return;
		startTransition(async () => {
			await updateEscalateTarget(ticketId, actionId, userId);
		});
	}

	function handleConfirm() {
		if (!actionId || !canEdit) return;
		if (selectedActionType === "escalate_to_human" && !escalateToUserId) return;
		setError(null);
		startTransition(async () => {
			try {
				const result = await confirmTicketAction(ticketId, actionId);
				const actionError = confirmedActionError(result);
				if (actionError) {
					setError(actionError);
					return;
				}
				window.dispatchEvent(new Event("puffin:focus-reply"));
				router.refresh();
			} catch (err) {
				setError(
					err instanceof Error ? err.message : "Couldn't confirm this action.",
				);
			}
		});
	}

	return (
		<div className="rounded-xl border border-[#e4dfff] bg-selected px-4 py-3">
			<div className="flex items-center gap-2">
				<SparkleIcon className="h-3.5 w-3.5 text-violet-500" />
				<p className="text-[13px] font-semibold text-foreground">
					Issue Summary
				</p>
			</div>
			<p className="mt-1 text-sm text-zinc-700">
				{issueSummaryLabel(selectedActionType, category)}
			</p>
			<p className="mt-1 text-[11px] text-zinc-400">Only visible to you</p>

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
							className="mt-1 w-full rounded-lg border border-zinc-200 bg-surface px-2.5 py-1.5 text-sm text-foreground outline-none focus:border-zinc-400 disabled:opacity-50">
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
						className="rounded-lg border border-zinc-200 bg-surface px-3 py-1.5 text-[13px] font-medium text-foreground transition-colors hover:bg-zinc-50">
						{isChoosingAction ? "Close" : "Change"}
					</button>
					{!isResolutionAction && (
						<button
							type="button"
							onClick={handleConfirm}
							disabled={
								isPending ||
								!actionId ||
								(selectedActionType === "escalate_to_human" &&
									(!escalateToUserId || admins.length === 0))
							}
							className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[13px] font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50">
							<CheckIcon className="h-3.5 w-3.5" />
							{isPending ? "Confirming…" : "Confirm"}
						</button>
					)}
				</div>
			)}
			{error && <p className="mt-2 text-[13px] text-red-600">{error}</p>}
			{canEdit && isChoosingAction && (
				<div className="mt-2 overflow-hidden rounded-lg border border-zinc-200 bg-surface shadow-sm">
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
							<p className="text-[13px] font-semibold text-foreground">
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
									className="mt-0.5 inline-flex items-center gap-1 text-[12px] font-medium text-zinc-600 underline-offset-2 hover:text-foreground hover:underline">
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
