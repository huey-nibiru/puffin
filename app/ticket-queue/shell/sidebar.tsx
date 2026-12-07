import {
	getAssigneeTicketCounts,
	getQueueStaff,
	getSidebarViewCounts,
} from "../queue/queries";
import { auth } from "@/lib/auth";
import { membershipsForUser } from "@/lib/workspace";
import { SidebarClient, type SidebarView } from "./sidebar-client";

export { MobileMenuButton } from "./sidebar-client";

type SidebarProps = {
	activeView?: SidebarView | null;
	activeSavedViewId?: string | null;
	activeBoard?: "comments" | null;
};

export async function Sidebar({
	activeView = "open",
	activeSavedViewId = null,
	activeBoard = null,
}: SidebarProps) {
	const session = await auth();
	const [viewCounts, staff, assigneeCounts, workspaces] = await Promise.all([
		getSidebarViewCounts(),
		getQueueStaff(),
		getAssigneeTicketCounts(),
		session?.user?.id ? membershipsForUser(session.user.id) : Promise.resolve([]),
	]);
	return (
		<SidebarClient
			activeView={activeView}
			activeSavedViewId={activeSavedViewId}
			openTicketCount={viewCounts.open}
			viewCounts={viewCounts}
			assignees={staff.assignableUsers}
			assigneeCounts={assigneeCounts}
			workspaces={workspaces.map((workspace) => ({
				id: workspace.workspaceId,
				name: workspace.name,
			}))}
			activeWorkspaceId={session?.activeWorkspaceId ?? null}
			activeBoard={activeBoard}
			account={
				session?.user
					? {
							name: session.user.name || session.user.email || "Signed in",
							role: session.role === "admin" ? "Administrator" : "Agent",
						}
					: null
			}
		/>
	);
}
