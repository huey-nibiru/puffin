import { db } from "@/db";
import {
	assignmentRules,
	tickets,
	users,
	type AssignmentRule,
	type Ticket,
} from "@/db/schema";
import { eq, and, asc } from "drizzle-orm";
import { currentWorkspaceId } from "./workspace";
import { incrementOpenClaimed } from "./agent-kpis";

type LabelBasedConfig = {
	mappings: Array<{ label: string; userId: string }>;
};

type RoundRobinConfig = {
	userIds: string[];
};

/**
 * Load enabled assignment rules for the current workspace
 */
export async function getEnabledAssignmentRules() {
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) return [];

	return db
		.select()
		.from(assignmentRules)
		.where(
			and(
				eq(assignmentRules.workspaceId, workspaceId),
				eq(assignmentRules.enabled, true),
			),
		)
		.orderBy(asc(assignmentRules.priority));
}

/**
 * Find an agent to assign based on label-based rules
 */
function findLabelBasedAssignee(
	ticket: Ticket,
	config: LabelBasedConfig,
): string | null {
	const ticketLabels = ticket.labels || [];

	for (const mapping of config.mappings || []) {
		if (ticketLabels.includes(mapping.label)) {
			return mapping.userId;
		}
	}

	return null;
}

/**
 * Find next agent in round-robin rotation
 */
async function findRoundRobinAssignee(
	rule: AssignmentRule,
	config: RoundRobinConfig,
): Promise<string | null> {
	const userIds = config.userIds || [];
	if (userIds.length === 0) return null;

	// Find the index of the last assigned user
	const lastIndex = rule.lastAssignedTo
		? userIds.indexOf(rule.lastAssignedTo)
		: -1;

	// Get next user in rotation
	const nextIndex = (lastIndex + 1) % userIds.length;
	const nextUserId = userIds[nextIndex];

	// Update the last assigned user
	const workspaceId = await currentWorkspaceId();
	if (workspaceId) {
		await db
			.update(assignmentRules)
			.set({ lastAssignedTo: nextUserId, updatedAt: new Date() })
			.where(
				and(
					eq(assignmentRules.id, rule.id),
					eq(assignmentRules.workspaceId, workspaceId),
				),
			);
	}

	return nextUserId;
}

/**
 * Find least busy agent (agent with fewest open tickets)
 */
async function findLeastBusyAssignee(config: RoundRobinConfig): Promise<string | null> {
	const userIds = config.userIds || [];
	if (userIds.length === 0) return null;

	// Get all users with their open claimed count
	const agents = await db
		.select({
			id: users.id,
			openClaimedCount: users.openClaimedCount,
		})
		.from(users)
		.where(eq(users.id, userIds[0])); // Start with first user

	// Find user with minimum open tickets
	let minCount = Infinity;
	let selectedUserId: string | null = null;

	for (const userId of userIds) {
		const [user] = await db
			.select({
				id: users.id,
				openClaimedCount: users.openClaimedCount,
			})
			.from(users)
			.where(eq(users.id, userId))
			.limit(1);

		if (user && user.openClaimedCount < minCount) {
			minCount = user.openClaimedCount;
			selectedUserId = user.id;
		}
	}

	return selectedUserId;
}

/**
 * Assign a ticket to a specific user (without permission checks)
 * Used by automation rules
 */
export async function assignTicketToUser(ticketId: string, userId: string) {
	const [ticket] = await db
		.select({ id: tickets.id, assignedTo: tickets.assignedTo })
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	if (!ticket || ticket.assignedTo === userId) {
		return;
	}

	await db
		.update(tickets)
		.set({ assignedTo: userId, updatedAt: new Date() })
		.where(eq(tickets.id, ticketId));

	// Update agent KPIs
	await incrementOpenClaimed(userId);
}

/**
 * Auto-assign a ticket based on configured rules
 */
export async function autoAssignTicket(ticketId: string): Promise<string | null> {
	const [ticket] = await db
		.select()
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	if (!ticket || ticket.assignedTo) {
		// Already assigned
		return null;
	}

	const rules = await getEnabledAssignmentRules();

	for (const rule of rules) {
		let assigneeId: string | null = null;

		switch (rule.strategy) {
			case "label_based":
				assigneeId = findLabelBasedAssignee(ticket, rule.config as LabelBasedConfig);
				break;

			case "round_robin":
				assigneeId = await findRoundRobinAssignee(rule, rule.config as RoundRobinConfig);
				break;

			case "least_busy":
				assigneeId = await findLeastBusyAssignee(rule.config as RoundRobinConfig);
				break;

			case "manual_only":
				// Skip auto-assignment
				continue;
		}

		if (assigneeId) {
			await assignTicketToUser(ticketId, assigneeId);
			return assigneeId;
		}
	}

	return null;
}
