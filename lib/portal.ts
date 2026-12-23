import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { actions, tickets, workspaces } from "@/db/schema";
import { getTicketAlertSnapshot } from "@/app/ticket-queue/queue/queries";
import { loadDesk } from "@/lib/analytics/service";
import type { DeskData } from "@/lib/analytics/desk-types";
import { auth } from "@/lib/auth";
import { bindRequestWorkspace } from "@/lib/workspace";

export type PortalBcCounts = {
	open: number;
	unassigned: number;
	assignedToMe: number;
	pending: number;
	pendingApprovals: number;
};

export type PortalData = {
	desk: DeskData;
	shopConnected: boolean;
	shopDomain: string | null;
	gmailConnected: boolean;
	inboxLabel: string | null;
	bc: PortalBcCounts | null;
};

async function ticketStatusCount(status: "open" | "snoozed"): Promise<number> {
	const [row] = await db
		.select({ count: sql<number>`count(*)::int` })
		.from(tickets)
		.where(eq(tickets.status, status));
	return row?.count ?? 0;
}

async function pendingApprovalCount(): Promise<number> {
	const [row] = await db
		.select({ count: sql<number>`count(*)::int` })
		.from(actions)
		.where(eq(actions.status, "pending_approval"));
	return row?.count ?? 0;
}

async function shopDomainForWorkspace(workspaceId: string): Promise<string | null> {
	const [row] = await db
		.select({ domain: workspaces.shopifyShopDomain })
		.from(workspaces)
		.where(eq(workspaces.id, workspaceId))
		.limit(1);
	const domain = row?.domain?.trim().toLowerCase() ?? "";
	return domain || null;
}

/** Live portal identity and B-C counts for the active workspace. */
export async function loadPortal(): Promise<PortalData | null> {
	const session = await auth();
	if (!session?.user?.id) return null;
	const desk = await loadDesk();
	if (!desk) return null;

	if (session.activeWorkspaceId) {
		await bindRequestWorkspace(session.activeWorkspaceId, session.user.id);
	}

	const shopConnected = session.shopConnected === true;
	const shopDomain = desk.accountId
		? await shopDomainForWorkspace(desk.accountId)
		: null;
	const inboxLabel =
		desk.gmailMailbox ?? desk.mailInboxes[0]?.label ?? null;
	const gmailConnected = Boolean(desk.gmailMailbox) || desk.mailInboxes.length > 0;

	if (!shopConnected || !desk.accountId) {
		return {
			desk,
			shopConnected,
			shopDomain,
			gmailConnected,
			inboxLabel,
			bc: null,
		};
	}

	const [open, pending, alerts, pendingApprovals] = await Promise.all([
		ticketStatusCount("open"),
		ticketStatusCount("snoozed"),
		getTicketAlertSnapshot(),
		pendingApprovalCount(),
	]);

	return {
		desk,
		shopConnected,
		shopDomain,
		gmailConnected,
		inboxLabel,
		bc: {
			open,
			unassigned: alerts?.openTicketIds.length ?? 0,
			assignedToMe: alerts?.myTickets.length ?? 0,
			pending,
			pendingApprovals,
		},
	};
}
