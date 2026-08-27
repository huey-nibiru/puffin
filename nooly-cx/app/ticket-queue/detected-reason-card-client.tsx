"use client";

import type { ActionType } from "./action-types";
import { DetectedReasonCard } from "./detected-reason-card";

type DetectedReasonCardClientProps = {
	ticketId: string;
	actionId: string | null;
	selectedActionType: ActionType | null;
	category: string | null;
	refundAmount: number | null;
	orderTotal: number | null;
};

export function DetectedReasonCardClient(props: DetectedReasonCardClientProps) {
	return (
		<DetectedReasonCard
			ticketId={props.ticketId}
			actionId={props.actionId}
			selectedActionType={props.selectedActionType}
			category={props.category}
			refundAmount={props.refundAmount}
			orderTotal={props.orderTotal}
		/>
	);
}
