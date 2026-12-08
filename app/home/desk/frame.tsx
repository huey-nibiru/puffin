import { auth } from "@/lib/auth";
import {
	getAssigneeTicketCounts,
	getQueueStaff,
	getSidebarViewCounts,
} from "@/app/ticket-queue/queue/queries";
import { HelpdeskShell, type DeskWorkspace } from "./shell";
import type { ReactNode } from "react";

const ROLE_LABELS = {
	admin: "Admin",
	agent: "Agent",
} as const;

export async function DeskFrame({
	active,
	activeSavedId = null,
	title,
	showHeader = false,
	fill = true,
	children,
}: {
	active: string;
	activeSavedId?: string | null;
	title?: string;
	showHeader?: boolean;
	fill?: boolean;
	children: ReactNode;
}) {
	const session = await auth();
	const email = session?.user?.email ?? "";
	const name = session?.user?.name?.trim() || email || "Account";
	const role =
		session?.role === "admin" || session?.role === "agent"
			? ROLE_LABELS[session.role]
			: "Member";

	const storeId = process.env.SHOPIFY_SHOP_DOMAIN?.trim() || "store";
	const storeName = storeId.replace(/\.myshopify\.com$/i, "") || storeId;
	const [staff, assigneeCounts, viewCounts] = await Promise.all([
		getQueueStaff(),
		getAssigneeTicketCounts(),
		getSidebarViewCounts(),
	]);

	const workspaces: DeskWorkspace[] = [
		{ id: storeId, name: storeName, role },
	];

	return (
		<HelpdeskShell
			user={{ name, email, role }}
			storeName={storeName}
			storeId={storeId}
			workspaces={workspaces}
			assignees={staff.assignableUsers}
			assigneeCounts={assigneeCounts}
			viewCounts={viewCounts}
			activeSavedId={activeSavedId}
			active={active}
			title={title}
			showHeader={showHeader}
			fill={fill}>
			{children}
		</HelpdeskShell>
	);
}
