import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { actions, tickets, workspaces } from "@/db/schema";
import { getTicketAlertSnapshot } from "@/app/ticket-queue/queue/queries";
import { loadDesk } from "@/lib/analytics/service";
import type { DeskData } from "@/lib/analytics/desk-types";
import { auth } from "@/lib/auth";
import { calc } from "@/lib/operations/rules";
import { loadOpsState } from "@/lib/operations/store";
import { GOAL } from "@/lib/wholesale/constants";
import {
	currentMonthWins,
	goalStatus,
	isWholesaleAccount,
	onRoad,
	todos,
	warmAccounts,
} from "@/lib/wholesale/rules";
import { loadWholesaleState } from "@/lib/wholesale/store";
import { bindRequestWorkspace, runWithWorkspace } from "@/lib/workspace";

export type PortalBcCounts = {
	open: number;
	unassigned: number;
	assignedToMe: number;
	pending: number;
	pendingApprovals: number;
};

export type PortalNotice = {
	tone: "warn" | "info";
	text: string;
};

export type PortalBbCounts = {
	accounts: number;
	warm: number;
	monthWins: number;
	goal: number;
	goalLabel: string;
	replyOwed: number;
	followUps: number;
	onRoad: number;
	delayed: number;
	notices: PortalNotice[];
};

export type PortalOpsCounts = {
	items: number;
	outOfStock: number;
	shortForPlan: number;
	needSignOff: number;
	readyToSend: number;
	inTransit: number;
	openPos: number;
	notices: PortalNotice[];
};

export type PortalData = {
	desk: DeskData;
	shopConnected: boolean;
	shopDomain: string | null;
	gmailConnected: boolean;
	inboxLabel: string | null;
	bc: PortalBcCounts | null;
	bb: PortalBbCounts | null;
	operations: PortalOpsCounts | null;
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

/** Live portal identity and section counts for the active workspace. */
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

	const summaries = session.activeWorkspaceId
		? await runWithWorkspace(session.activeWorkspaceId, () =>
				loadSectionSummaries({
					id: session.user.id,
					name: session.user.name || session.user.email || "Signed in",
					email: String(session.user.email || "")
						.trim()
						.toLowerCase(),
				}),
			)
		: { bb: null, operations: null };

	if (!shopConnected || !desk.accountId) {
		return {
			desk,
			shopConnected,
			shopDomain,
			gmailConnected,
			inboxLabel,
			bc: null,
			bb: summaries.bb,
			operations: summaries.operations,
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
		bb: summaries.bb,
		operations: summaries.operations,
	};
}

async function loadSectionSummaries(me: {
	id: string;
	name: string;
	email: string;
}): Promise<{ bb: PortalBbCounts | null; operations: PortalOpsCounts | null }> {
	const [bb, operations] = await Promise.all([
		loadBbSummary().catch(() => null),
		loadOpsSummary(me).catch(() => null),
	]);
	return { bb, operations };
}

async function loadBbSummary(): Promise<PortalBbCounts> {
	const state = await loadWholesaleState();
	const accounts = state.customers.filter(isWholesaleAccount);
	const warm = warmAccounts(accounts);
	const monthWins = currentMonthWins(accounts).length;
	const goal = goalStatus(monthWins);
	const items = todos(accounts, state.shipments);
	const replyOwed = items.filter((item) => item.kind === "reply").length;
	const followUps = items.filter((item) =>
		item.kind === "follow" || item.kind === "last" || item.kind === "feedback",
	).length;
	const now = Date.now();
	const road = state.shipments.filter((shipment) => onRoad(shipment, now)).length;
	const delayed = state.shipments.filter(
		(shipment) => shipment.status === "Delayed",
	).length;
	const notices: PortalNotice[] = [];
	if (state.sync.lastError) {
		notices.push({ tone: "warn", text: state.sync.lastError });
	}
	if (!state.sync.shopConnected) {
		notices.push({
			tone: "warn",
			text: "Shopify is not connected, so customer sync is paused.",
		});
	}
	if (!state.sync.gmailConnected) {
		notices.push({
			tone: "warn",
			text: "Gmail is not connected, so wholesale mail cannot send.",
		});
	}
	if (replyOwed) {
		notices.push({
			tone: "warn",
			text: `${replyOwed} account${replyOwed === 1 ? "" : "s"} waiting on a reply.`,
		});
	}
	if (delayed) {
		notices.push({
			tone: "warn",
			text: `${delayed} shipment${delayed === 1 ? "" : "s"} marked delayed.`,
		});
	}
	if (goal.label === "Behind pace") {
		notices.push({
			tone: "warn",
			text: `Monthly goal is behind pace: ${monthWins}/${GOAL} closed.`,
		});
	}
	return {
		accounts: accounts.length,
		warm: warm.length,
		monthWins,
		goal: GOAL,
		goalLabel: goal.label,
		replyOwed,
		followUps,
		onRoad: road,
		delayed,
		notices,
	};
}

async function loadOpsSummary(me: {
	id: string;
	name: string;
	email: string;
}): Promise<PortalOpsCounts> {
	const state = await loadOpsState(me);
	const items = Object.entries(state.ings);
	const rows = calc({
		flavors: state.flavors,
		ings: state.ings,
		plan: state.plan,
		cfg: state.cfg,
		pos: state.pos,
	});
	const outOfStock = items.filter(
		([, item]) => !(+(item.onHand || 0) > 0),
	).length;
	const shortForPlan = items.filter(([id]) => (rows[id]?.net || 0) > 0).length;
	const pos = Object.values(state.pos);
	const needSignOff = pos.filter((po) => po.status === "draft").length;
	const readyToSend = pos.filter((po) => po.status === "approved").length;
	const inTransit = pos.filter((po) => po.status === "shipped").length;
	const openPos = pos.filter(
		(po) => !["received", "cancelled"].includes(po.status),
	).length;
	const notices: PortalNotice[] = [];
	if (!state.sync.shopConnected) {
		notices.push({
			tone: "warn",
			text: "Shopify is not connected, so inventory cannot refresh.",
		});
	}
	if (!state.sync.gmailConnected) {
		notices.push({
			tone: "warn",
			text: "Gmail is not connected, so purchase orders cannot be emailed.",
		});
	}
	if (needSignOff) {
		notices.push({
			tone: "warn",
			text: `${needSignOff} purchase order${needSignOff === 1 ? "" : "s"} waiting for sign-off.`,
		});
	}
	if (readyToSend) {
		notices.push({
			tone: "info",
			text: `${readyToSend} approved purchase order${readyToSend === 1 ? "" : "s"} ready to email.`,
		});
	}
	if (shortForPlan) {
		notices.push({
			tone: "warn",
			text: `${shortForPlan} item${shortForPlan === 1 ? "" : "s"} short for the production plan.`,
		});
	}
	if (outOfStock) {
		notices.push({
			tone: "warn",
			text: `${outOfStock} item${outOfStock === 1 ? "" : "s"} out of stock.`,
		});
	}
	if (inTransit) {
		notices.push({
			tone: "info",
			text: `${inTransit} inbound shipment${inTransit === 1 ? "" : "s"} in transit.`,
		});
	}
	return {
		items: items.length,
		outOfStock,
		shortForPlan,
		needSignOff,
		readyToSend,
		inTransit,
		openPos,
		notices,
	};
}
