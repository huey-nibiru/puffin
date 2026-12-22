import { Suspense } from "react";
import { auth } from "@/lib/auth";
import { canEditTicket } from "@/app/ticket-queue/_shared/can-edit-ticket";
import { EmailDetailPanel } from "@/app/ticket-queue/detail/email-detail-panel";
import {
	getQueueStaff,
	getTicketDetail,
	getTicketThread,
	loadCustomerProfile,
} from "@/app/ticket-queue/queue/queries";
import type { CustomerProfile } from "@/app/ticket-queue/_shared/queue-types";
import type { ShopifyOrderListItem } from "@/app/ticket-queue/action-cards/shopify-orders-panel";
import { TicketDetailPanel } from "@/app/ticket-queue/detail/ticket-detail-panel";
import { bindRequestWorkspace } from "@/lib/workspace";
import type { CustomerPanel, EmailThread } from "./types";

export async function ThreadSideDetails({
	thread,
	customer,
}: {
	thread: EmailThread;
	customer: CustomerPanel | null;
}) {
	const fallbackCustomer = toEmailDetailCustomer(customer, thread);

	if (!thread.ticketId) {
		return (
			<EmailDetailPanel
				customer={fallbackCustomer}
				profile={await profileForEmail(
					thread.customerEmail,
					thread.customerName,
				)}
			/>
		);
	}

	return (
		<Suspense fallback={<DetailPanelFallback />}>
			<TicketSideDetails
				ticketId={thread.ticketId}
				fallbackCustomer={fallbackCustomer}
			/>
		</Suspense>
	);
}

async function TicketSideDetails({
	ticketId,
	fallbackCustomer,
}: {
	ticketId: string;
	fallbackCustomer: {
		name: string | null;
		email: string | null;
		orders: ShopifyOrderListItem[];
	};
}) {
	const [ticketThread, ticket, staff, session] = await Promise.all([
		getTicketThread(ticketId),
		getTicketDetail(ticketId),
		getQueueStaff(),
		auth(),
	]);

	if (!ticket) {
		return (
			<EmailDetailPanel
				customer={fallbackCustomer}
				profile={await profileForEmail(
					fallbackCustomer.email,
					fallbackCustomer.name,
				)}
			/>
		);
	}

	const blocked =
		ticketThread?.ticketStatus === "spam" ||
		ticketThread?.ticketStatus === "trash";
	const canEdit = canEditTicket({
		assignedToId: ticketThread?.assignedTo?.id ?? null,
		userId: session?.user?.id ?? null,
		role: session?.role ?? null,
	});
	const canEditContents = Boolean(
		canEdit &&
		ticketThread &&
		!blocked &&
		ticketThread.ticketStatus !== "closed",
	);

	const brand = session?.activeWorkspaceId
		? await bindRequestWorkspace(session.activeWorkspaceId)
		: null;

	return (
		<TicketDetailPanel
			ticket={ticket}
			admins={staff.admins}
			canEdit={canEditContents}
			catalog={brand?.catalog}
		/>
	);
}

async function profileForEmail(
	email: string | null,
	name: string | null,
): Promise<CustomerProfile | null> {
	const trimmed = email?.trim();
	if (!trimmed) return null;
	return loadCustomerProfile(trimmed, name);
}

function DetailPanelFallback() {
	return (
		<div className="hidden h-full shrink-0 lg:flex">
			<aside className="h-full w-[380px] border-l border-zinc-200 bg-surface-muted" />
			<aside className="h-full w-[var(--sidebar-icon-bar)] border-l border-zinc-200 bg-surface" />
		</div>
	);
}

export function toEmailDetailCustomer(
	customer: CustomerPanel | null,
	thread: EmailThread | null,
): {
	name: string | null;
	email: string | null;
	orders: ShopifyOrderListItem[];
} {
	const email = customer?.email ?? thread?.customerEmail ?? null;
	const name = customer?.name ?? thread?.customerName ?? null;
	const orders: ShopifyOrderListItem[] = (customer?.orders ?? []).map(
		(order) => ({
			id: order.id,
			name: order.name,
			createdAt: order.createdAt,
			totalLabel: order.totalLabel,
			fulfillmentStatus: order.fulfillment,
			adminUrl: order.href,
		}),
	);
	return { name, email, orders };
}
