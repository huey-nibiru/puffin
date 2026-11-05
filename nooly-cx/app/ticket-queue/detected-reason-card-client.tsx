"use client";

import type { ActionType } from "./action-types";
import { DetectedReasonCard } from "./detected-reason-card";

export const OPEN_ACTION_PICKER_EVENT = "nooly:open-action-picker";

type DetectedReasonCardClientProps = {
	ticketId: string;
	actionId: string | null;
	selectedActionType: ActionType | null;
	summary: string;
	detail: string;
};

export function DetectedReasonCardClient(props: DetectedReasonCardClientProps) {
	function handleChangeClick() {
		window.dispatchEvent(new CustomEvent(OPEN_ACTION_PICKER_EVENT));
	}

	return (
		<DetectedReasonCard
			ticketId={props.ticketId}
			actionId={props.actionId}
			summary={props.summary}
			detail={props.detail}
			onChangeClick={handleChangeClick}
		/>
	);
}
