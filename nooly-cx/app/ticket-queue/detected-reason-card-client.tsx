"use client";

import type { ActionType } from "./action-types";
import { DetectedReasonCard } from "./detected-reason-card";
import type {
	OrderTrackingShipment,
	TicketAssignee,
	TicketOrderItem,
} from "./queue-types";

type DetectedReasonCardClientProps = {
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

export function DetectedReasonCardClient(props: DetectedReasonCardClientProps) {
	return (
		<DetectedReasonCard
			ticketId={props.ticketId}
			actionId={props.actionId}
			selectedActionType={props.selectedActionType}
			category={props.category}
			refundAmount={props.refundAmount}
			refundItemIndexes={props.refundItemIndexes}
			replacementItemIndexes={props.replacementItemIndexes}
			orderTotal={props.orderTotal}
			orderItems={props.orderItems}
			tracking={props.tracking}
			hasMatchedOrder={props.hasMatchedOrder}
			canEdit={props.canEdit}
			admins={props.admins}
			escalateToUserId={props.escalateToUserId}
		/>
	);
}
