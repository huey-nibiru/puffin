"use client";

import type { ActionType } from "../_shared/action-types";
import { DetectedReasonCard } from "./detected-reason-card";
import type { OrderTrackingShipment, TicketAssignee } from "../_shared/queue-types";

type DetectedReasonCardClientProps = {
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

export function DetectedReasonCardClient(props: DetectedReasonCardClientProps) {
	return (
		<DetectedReasonCard
			ticketId={props.ticketId}
			actionId={props.actionId}
			selectedActionType={props.selectedActionType}
			category={props.category}
			tracking={props.tracking}
			hasMatchedOrder={props.hasMatchedOrder}
			canEdit={props.canEdit}
			admins={props.admins}
			escalateToUserId={props.escalateToUserId}
		/>
	);
}
