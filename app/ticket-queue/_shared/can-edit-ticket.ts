type TicketAccessOptions = {
	assignedToId: string | null | undefined;
	userId: string | null | undefined;
	role: "admin" | "agent" | null | undefined;
};

/** Replies, remarks, and Shopify actions require an assignee (or admin). */
export function canEditTicket(options: TicketAccessOptions): boolean {
	if (!options.assignedToId || !options.userId) return false;
	return options.role === "admin" || options.assignedToId === options.userId;
}

/** Status can be changed on unassigned tickets by any agent. */
export function canChangeTicketStatus(options: TicketAccessOptions): boolean {
	if (!options.userId || !options.role) return false;
	if (!options.assignedToId) return true;
	return options.role === "admin" || options.assignedToId === options.userId;
}

/** Only the assignee can reply. Unassigned tickets cannot be answered. */
export function canReplyToAssignedTicket(options: TicketAccessOptions): boolean {
	if (!options.userId || !options.role || !options.assignedToId) return false;
	return options.assignedToId === options.userId;
}
