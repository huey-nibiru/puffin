import {
	getAssigneeTicketCounts,
	getQueueStaff,
	getSidebarViewCounts,
} from "../queue/queries";
import { SidebarClient, type SidebarView } from "./sidebar-client";

export { MobileMenuButton } from "./sidebar-client";

type SidebarProps = {
	activeView?: SidebarView | null;
	activeSavedViewId?: string | null;
};

export async function Sidebar({
	activeView = "open",
	activeSavedViewId = null,
}: SidebarProps) {
	const [viewCounts, staff, assigneeCounts] = await Promise.all([
		getSidebarViewCounts(),
		getQueueStaff(),
		getAssigneeTicketCounts(),
	]);
	return (
		<SidebarClient
			activeView={activeView}
			activeSavedViewId={activeSavedViewId}
			openTicketCount={viewCounts.open}
			viewCounts={viewCounts}
			assignees={staff.assignableUsers}
			assigneeCounts={assigneeCounts}
		/>
	);
}
