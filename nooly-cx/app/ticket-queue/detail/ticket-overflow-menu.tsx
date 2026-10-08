"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
	CircleCheck,
	Clock,
	ExternalLink,
	Link as LinkIcon,
	Mail,
	MoreHorizontal,
	Search,
	ShoppingBag,
	Trash2,
	TriangleAlert,
	UserRound,
} from "lucide-react";
import { assignTicket } from "../actions/assign-ticket";
import { canChangeTicketStatus } from "../_shared/can-edit-ticket";
import { cn } from "../_shared/cn";
import { formatAssigneeName, formatCurrency, formatShortDate } from "../_shared/format";
import { ChevronLeftIcon } from "../_shared/icons";
import {
	linkTicketCustomer,
	linkTicketOrder,
	searchOrdersForLink,
	type SearchedCustomer,
} from "../actions/link-ticket-order";
import { AssigneeAvatar } from "./ticket-assignment";
import { ticketShareUrl } from "./copy-ticket-link-button";
import { useTicketAlerts } from "../shell/ticket-alerts";
import { setTicketStatus } from "../actions/update-ticket-status";
import type {
	CustomerRecentOrder,
	TicketAssignee,
	TicketView,
} from "../_shared/queue-types";

type Panel = "root" | "reassign" | "orders";

function looksLikeOrderNumber(value: string): boolean {
	const normalized = value.trim().replace(/^#/, "").replace(/\s+/g, "");
	return /^\d+$/.test(normalized);
}

type TicketOverflowMenuProps = {
	ticketId: string;
	status: TicketView;
	assignedTo: TicketAssignee | null;
	currentUserId: string | null;
	currentUserRole: "admin" | "agent" | null;
	assignableUsers: TicketAssignee[];
	canEdit: boolean;
	gmailUrl: string | null;
	shopifyOrderId: string | null;
	shopifyCustomerEmail: string | null;
	customerEmail: string;
	recentOrders: CustomerRecentOrder[];
};

export function TicketOverflowMenu({
	ticketId,
	status,
	assignedTo,
	currentUserId,
	currentUserRole,
	assignableUsers,
	canEdit,
	gmailUrl,
	shopifyOrderId,
	shopifyCustomerEmail,
	customerEmail,
	recentOrders,
}: TicketOverflowMenuProps) {
	const router = useRouter();
	const { markTicketUnread } = useTicketAlerts();
	const rootRef = useRef<HTMLDivElement>(null);
	const [open, setOpen] = useState(false);
	const [panel, setPanel] = useState<Panel>("root");
	const [copied, setCopied] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [emailQuery, setEmailQuery] = useState(
		shopifyCustomerEmail || customerEmail,
	);
	const [foundOrders, setFoundOrders] = useState<CustomerRecentOrder[] | null>(
		null,
	);
	const [foundCustomer, setFoundCustomer] = useState<SearchedCustomer | null>(
		null,
	);
	const [foundBy, setFoundBy] = useState<"email" | "order" | null>(null);
	const [isPending, startTransition] = useTransition();
	const ordersToShow = foundOrders ?? recentOrders;
	const canSearchOrders = !shopifyOrderId;
	const searchEmail = emailQuery.trim().toLowerCase();
	const linkedProfileEmail = shopifyCustomerEmail?.trim().toLowerCase() ?? "";
	const profileSelected = Boolean(
		linkedProfileEmail && linkedProfileEmail === searchEmail,
	);
	const queryIsOrderNumber = looksLikeOrderNumber(emailQuery);

	const assignedToMe = Boolean(
		assignedTo && currentUserId && assignedTo.id === currentUserId,
	);
	const canAssign =
		Boolean(currentUserId) &&
		(!assignedTo || assignedToMe || currentUserRole === "admin");
	const canChangeStatus = canChangeTicketStatus({
		assignedToId: assignedTo?.id,
		userId: currentUserId,
		role: currentUserRole,
	});
	const usersForSelect =
		assignedTo && !assignableUsers.some((user) => user.id === assignedTo.id)
			? [assignedTo, ...assignableUsers]
			: assignableUsers;
	const editHint = assignedTo
		? "Only the assigned agent or an admin can change this ticket."
		: "Assign this ticket before making changes.";
	const statusHint =
		"Only the assigned agent or an admin can change this ticket.";

	useEffect(() => {
		if (!open) return;
		function onPointerDown(event: PointerEvent) {
			if (!rootRef.current?.contains(event.target as Node)) {
				setOpen(false);
			}
		}
		function onKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") setOpen(false);
		}
		document.addEventListener("pointerdown", onPointerDown);
		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("pointerdown", onPointerDown);
			document.removeEventListener("keydown", onKeyDown);
		};
	}, [open]);

	useEffect(() => {
		if (!open) {
			setPanel("root");
			setCopied(false);
			setError(null);
			setEmailQuery(shopifyCustomerEmail || customerEmail);
			setFoundOrders(null);
			setFoundCustomer(null);
			setFoundBy(null);
		}
	}, [open, customerEmail, shopifyCustomerEmail]);

	useEffect(() => {
		if (!open || panel !== "orders" || !canSearchOrders || foundOrders !== null) {
			return;
		}
		if (recentOrders.length > 0) return;
		let cancelled = false;
		startTransition(async () => {
			const result = await searchOrdersForLink(emailQuery);
			if (cancelled) return;
			if (!result.ok) {
				setError(result.error);
				return;
			}
			setFoundOrders(result.orders);
			setFoundCustomer(result.customer);
			setFoundBy(result.matchedBy);
		});
		return () => {
			cancelled = true;
		};
	}, [open, panel, canSearchOrders, foundOrders, recentOrders.length, emailQuery]);

	function runStatus(next: "snoozed" | "spam" | "trash" | "closed") {
		if (!canChangeStatus || isPending) return;
		setError(null);
		startTransition(async () => {
			const result = await setTicketStatus(ticketId, next);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			setOpen(false);
			router.push(`/main?view=${next}&ticket=${ticketId}`);
		});
	}

	function handleReassign(userId: string | null) {
		if (!canAssign || isPending) return;
		if ((userId ?? "") === (assignedTo?.id ?? "")) {
			setOpen(false);
			return;
		}
		setError(null);
		startTransition(async () => {
			const result = await assignTicket(ticketId, userId);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			setOpen(false);
			if (userId && currentUserId && userId === currentUserId) {
				router.push(`/main?view=mine&ticket=${ticketId}`);
				return;
			}
			router.refresh();
		});
	}

	function handleSearchOrders() {
		if (isPending) return;
		setError(null);
		startTransition(async () => {
			const result = await searchOrdersForLink(emailQuery);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			setFoundOrders(result.orders);
			setFoundCustomer(result.customer);
			setFoundBy(result.matchedBy);
		});
	}

	function handleLinkOrder(orderId: string | null) {
		if (!canEdit || isPending) return;
		if ((orderId ?? "") === (shopifyOrderId ?? "")) {
			setOpen(false);
			return;
		}
		setError(null);
		startTransition(async () => {
			const result = await linkTicketOrder(
				ticketId,
				orderId,
				orderId ? emailQuery : null,
			);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			setOpen(false);
			router.refresh();
		});
	}

	function handleLinkCustomer() {
		if (!canEdit || isPending) return;
		if (profileSelected) {
			setOpen(false);
			return;
		}
		setError(null);
		startTransition(async () => {
			const result = await linkTicketCustomer(ticketId, emailQuery);
			if (!result.ok) {
				setError(result.error);
				return;
			}
			setOpen(false);
			router.refresh();
		});
	}

	async function handleCopyLink() {
		try {
			await navigator.clipboard.writeText(ticketShareUrl(ticketId));
			setCopied(true);
			window.setTimeout(() => setOpen(false), 600);
		} catch {
			setError("Couldn't copy the ticket link.");
		}
	}

	return (
		<div ref={rootRef} className="relative shrink-0">
			<button
				type="button"
				aria-haspopup="menu"
				aria-expanded={open}
				aria-label="Ticket actions"
				onClick={() => setOpen((current) => !current)}
				className="inline-flex h-7 w-7 items-center justify-center rounded-[5px] border border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-300 hover:bg-zinc-100">
				<MoreHorizontal className="h-4 w-4" />
			</button>
			{open && (
				<div
					role="menu"
					aria-label="Ticket actions"
					className="absolute right-0 top-full z-30 mt-1 w-[280px] overflow-hidden rounded-[12px] border border-zinc-200 bg-surface py-1.5 shadow-lg">
					{panel === "root" ? (
						<div className="px-1.5">
							<MenuItem
								icon={<ShoppingBag className="h-4 w-4" />}
								label="Change linked order..."
								disabled={!canEdit || isPending}
								title={!canEdit ? editHint : undefined}
								onClick={() => setPanel("orders")}
							/>
							<MenuItem
								icon={<UserRound className="h-4 w-4" />}
								label="Reassign..."
								disabled={!canAssign || isPending}
								title={
									!canAssign
										? "Only the assigned agent or an admin can reassign this ticket."
										: undefined
								}
								onClick={() => setPanel("reassign")}
							/>
							<MenuItem
								icon={<Clock className="h-4 w-4" />}
								label="Snooze until Monday"
								disabled={
									!canChangeStatus || isPending || status === "snoozed"
								}
								title={!canChangeStatus ? statusHint : undefined}
								onClick={() => runStatus("snoozed")}
							/>
							<MenuDivider />
							<MenuItem
								icon={<Mail className="h-4 w-4" />}
								label="Mark as unread"
								disabled={isPending}
								onClick={() => {
									markTicketUnread(ticketId);
									setOpen(false);
								}}
							/>
							<MenuItem
								icon={<ExternalLink className="h-4 w-4" />}
								label="Open in Gmail"
								disabled={!gmailUrl}
								title={
									gmailUrl
										? undefined
										: "This ticket isn't linked to a Gmail thread."
								}
								onClick={() => {
									if (!gmailUrl) return;
									window.open(gmailUrl, "_blank", "noopener,noreferrer");
									setOpen(false);
								}}
							/>
							<MenuItem
								icon={<LinkIcon className="h-4 w-4" />}
								label={copied ? "Copied" : "Copy ticket link"}
								onClick={() => void handleCopyLink()}
							/>
							<MenuItem
								icon={<CircleCheck className="h-4 w-4" />}
								label="Close ticket"
								disabled={
									!canChangeStatus || isPending || status === "closed"
								}
								title={!canChangeStatus ? statusHint : undefined}
								onClick={() => runStatus("closed")}
							/>
							<MenuDivider />
							<MenuItem
								icon={<TriangleAlert className="h-4 w-4" />}
								label="Move to Spam"
								tone="warning"
								disabled={!canChangeStatus || isPending || status === "spam"}
								title={!canChangeStatus ? statusHint : undefined}
								onClick={() => runStatus("spam")}
							/>
							<MenuItem
								icon={<Trash2 className="h-4 w-4" />}
								label="Move to Trash"
								tone="warning"
								disabled={!canChangeStatus || isPending || status === "trash"}
								title={!canChangeStatus ? statusHint : undefined}
								onClick={() => runStatus("trash")}
							/>
							{error && (
								<p className="px-2.5 py-2 text-[12px] text-red-500">{error}</p>
							)}
						</div>
					) : panel === "reassign" ? (
						<div className="px-1.5">
							<NestedHeader
								label="Reassign"
								onBack={() => setPanel("root")}
							/>
							<ul className="max-h-64 overflow-y-auto">
								<li>
									<NestedChoice
										selected={!assignedTo}
										disabled={isPending}
										onClick={() => handleReassign(null)}>
										<AssigneeAvatar name={null} />
										<span className="min-w-0 flex-1 truncate">Unassigned</span>
									</NestedChoice>
								</li>
								{usersForSelect.map((user) => {
									const selected = assignedTo?.id === user.id;
									const name = formatAssigneeName(user);
									return (
										<li key={user.id}>
											<NestedChoice
												selected={selected}
												disabled={isPending}
												onClick={() => handleReassign(user.id)}>
												<AssigneeAvatar name={name} />
												<span className="min-w-0 flex-1 truncate">
													{name}
													{currentUserId && user.id === currentUserId
														? " (you)"
														: ""}
												</span>
											</NestedChoice>
										</li>
									);
								})}
							</ul>
							{error && (
								<p className="px-2.5 py-2 text-[12px] text-red-500">{error}</p>
							)}
						</div>
					) : (
						<div className="px-1.5">
							<NestedHeader
								label="Linked order"
								onBack={() => setPanel("root")}
							/>
							<form
								className="mb-1.5 flex items-center gap-1"
								onSubmit={(event) => {
									event.preventDefault();
									handleSearchOrders();
								}}>
								<input
									type="text"
									value={emailQuery}
									onChange={(event) => setEmailQuery(event.target.value)}
									placeholder="Email or order number"
									aria-label="Search by email or order number"
									className="min-w-0 flex-1 rounded-[5px] border border-zinc-200 bg-surface px-2 py-1 text-[12px] text-zinc-700 outline-none placeholder:text-zinc-400 focus:border-zinc-400"
								/>
								<button
									type="submit"
									disabled={isPending}
									aria-label="Search orders"
									className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] border border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 disabled:opacity-50">
									<Search className="h-3.5 w-3.5" />
								</button>
							</form>
							<ul className="max-h-64 overflow-y-auto">
								<li>
									<NestedChoice
										selected={!shopifyOrderId}
										disabled={isPending}
										onClick={() => handleLinkOrder(null)}>
										<span className="min-w-0 flex-1 truncate">
											No linked order
										</span>
									</NestedChoice>
								</li>
								{canSearchOrders && !queryIsOrderNumber && (
									<li>
										<NestedChoice
											selected={profileSelected}
											disabled={isPending || !searchEmail}
											onClick={handleLinkCustomer}>
											<span className="min-w-0 flex-1">
												<span className="block truncate">
													Link customer profile
												</span>
												<span className="block truncate text-[11px] font-normal text-zinc-400">
													{foundCustomer?.name
														? `${foundCustomer.name} · ${searchEmail}`
														: searchEmail || "Enter an email above"}
												</span>
											</span>
										</NestedChoice>
									</li>
								)}
								{ordersToShow.map((order) => (
									<li key={order.id}>
										<NestedChoice
											selected={shopifyOrderId === order.id}
											disabled={isPending}
											onClick={() => handleLinkOrder(order.id)}>
											<span className="min-w-0 flex-1">
												<span className="block truncate">{order.name}</span>
												<span className="block truncate text-[11px] font-normal text-zinc-400">
													{formatShortDate(order.createdAt)}
													{order.total
														? ` · ${formatCurrency(order.total)}`
														: ""}
													{foundBy === "order" && order.email
														? ` · ${order.email}`
														: ""}
												</span>
											</span>
										</NestedChoice>
									</li>
								))}
							</ul>
							{ordersToShow.length === 0 && (
								<p className="px-2.5 py-2 text-[12px] text-zinc-400">
									{foundBy === "order"
										? "No Shopify order found for that number."
										: foundOrders
											? foundCustomer?.found
												? "No Shopify orders for that email. You can still link the customer profile."
												: "No Shopify orders found for that email. Link the profile to use it anyway."
											: "No Shopify orders found for this customer. Search by email or order number."}
								</p>
							)}
							{error && (
								<p className="px-2.5 py-2 text-[12px] text-red-500">{error}</p>
							)}
						</div>
					)}
				</div>
			)}
		</div>
	);
}

function MenuItem({
	icon,
	label,
	onClick,
	disabled,
	title,
	tone = "default",
}: {
	icon: ReactNode;
	label: string;
	onClick: () => void;
	disabled?: boolean;
	title?: string;
	tone?: "default" | "warning";
}) {
	return (
		<button
			type="button"
			role="menuitem"
			disabled={disabled}
			title={title}
			onClick={onClick}
			className={cn(
				"flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] transition-colors disabled:opacity-50",
				tone === "warning"
					? "text-amber-700 hover:bg-amber-50"
					: "text-zinc-700 hover:bg-zinc-100",
			)}>
			<span
				className={cn(
					"flex h-4 w-4 shrink-0 items-center justify-center",
					tone === "warning" ? "text-amber-700" : "text-zinc-500",
				)}>
				{icon}
			</span>
			<span className="truncate">{label}</span>
		</button>
	);
}

function MenuDivider() {
	return <div className="my-1.5 h-px bg-zinc-200" />;
}

function NestedHeader({
	label,
	onBack,
}: {
	label: string;
	onBack: () => void;
}) {
	return (
		<button
			type="button"
			onClick={onBack}
			className="mb-1 flex w-full items-center gap-1 rounded-[10px] px-1.5 py-1.5 text-[13px] font-medium text-zinc-700 hover:bg-zinc-100">
			<ChevronLeftIcon className="h-3.5 w-3.5" />
			{label}
		</button>
	);
}

function NestedChoice({
	selected,
	disabled,
	onClick,
	children,
}: {
	selected: boolean;
	disabled?: boolean;
	onClick: () => void;
	children: ReactNode;
}) {
	return (
		<button
			type="button"
			disabled={disabled}
			onClick={onClick}
			className={cn(
				"flex w-full items-center gap-2 rounded-[10px] px-2.5 py-2 text-left text-[13px] transition-colors hover:bg-zinc-100 disabled:opacity-50",
				selected ? "font-semibold text-foreground" : "text-zinc-700",
			)}>
			{children}
			{selected && <span className="text-zinc-400">✓</span>}
		</button>
	);
}
