import { db } from "@/db";
import {
	automationRules,
	tickets,
	type Ticket,
	type Email,
	type AutomationRule,
} from "@/db/schema";
import { eq, and, asc } from "drizzle-orm";
import { currentWorkspaceId } from "./workspace";
import { assignTicketToUser } from "./auto-assign";

type RuleCondition = {
	type: string;
	value: string | string[];
	operator?: string;
};

type RuleAction = {
	type: string;
	value: string | string[];
};

type EvaluationContext = {
	ticket: Ticket & {
		emails?: Email[];
		latestMessage?: string;
	};
	email?: Email;
};

/**
 * Load enabled automation rules for the current workspace
 */
export async function getEnabledAutomationRules(triggerEvent?: string) {
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) return [];

	let query = db
		.select()
		.from(automationRules)
		.where(and(eq(automationRules.workspaceId, workspaceId), eq(automationRules.enabled, true)))
		.orderBy(asc(automationRules.priority));

	const rules = await query;

	if (triggerEvent) {
		return rules.filter((r) => r.triggerEvent === triggerEvent);
	}

	return rules;
}

/**
 * Evaluate a single condition against the context
 */
function evaluateCondition(
	condition: RuleCondition,
	context: EvaluationContext,
): boolean {
	const { ticket, email } = context;
	const message = email?.bodyText || context.ticket.latestMessage || "";

	switch (condition.type) {
		case "message_contains":
			return message.toLowerCase().includes(String(condition.value).toLowerCase());

		case "message_matches_regex":
			try {
				const regex = new RegExp(String(condition.value), "i");
				return regex.test(message);
			} catch {
				return false;
			}

		case "label_is":
			return ticket.labels?.includes(String(condition.value)) ?? false;

		case "label_is_not":
			return !(ticket.labels?.includes(String(condition.value)) ?? false);

		case "channel_is":
			// For now, we only have email
			return String(condition.value) === "email";

		case "customer_email_is":
			return ticket.customerEmail?.toLowerCase() === String(condition.value).toLowerCase();

		case "customer_email_contains":
			return ticket.customerEmail?.toLowerCase().includes(String(condition.value).toLowerCase()) ?? false;

		case "customer_email_matches_regex":
			try {
				const regex = new RegExp(String(condition.value), "i");
				return regex.test(ticket.customerEmail || "");
			} catch {
				return false;
			}

		case "priority_is":
			return ticket.priority === condition.value;

		case "status_is":
			return ticket.status === condition.value;

		case "assigned_to":
			if (condition.value === "unassigned") {
				return !ticket.assignedTo;
			}
			return ticket.assignedTo === condition.value;

		case "order_total_greater_than":
			// Would need order data - placeholder for now
			return false;

		case "order_total_less_than":
			// Would need order data - placeholder for now
			return false;

		default:
			return false;
	}
}

/**
 * Evaluate all conditions for a rule
 */
function evaluateRule(rule: AutomationRule, context: EvaluationContext): boolean {
	const conditions = (rule.conditions as RuleCondition[]) || [];
	if (conditions.length === 0) return true;

	const conditionMode = rule.conditionMode || "all";

	if (conditionMode === "all") {
		return conditions.every((cond) => evaluateCondition(cond, context));
	} else {
		// any
		return conditions.some((cond) => evaluateCondition(cond, context));
	}
}

/**
 * Execute a single action
 */
async function executeAction(
	action: RuleAction,
	ticketId: string,
	currentLabels: string[],
): Promise<Partial<Ticket>> {
	const updates: Partial<Ticket> = {};

	switch (action.type) {
		case "add_label":
			const labelToAdd = String(action.value);
			if (!currentLabels.includes(labelToAdd)) {
				updates.labels = [...currentLabels, labelToAdd];
			}
			break;

		case "remove_label":
			const labelToRemove = String(action.value);
			updates.labels = currentLabels.filter((l) => l !== labelToRemove);
			break;

		case "set_priority":
			updates.priority = action.value as any;
			break;

		case "set_status":
			updates.status = action.value as any;
			break;

		case "assign_to":
			const userId = String(action.value);
			if (userId !== "unassigned") {
				await assignTicketToUser(ticketId, userId);
			}
			break;

		case "escalate_to_human":
			updates.status = "open";
			updates.priority = "high";
			if (!currentLabels.includes("escalated")) {
				updates.labels = [...currentLabels, "escalated"];
			}
			break;

		case "send_notification":
			// Placeholder for notification logic
			console.log(`[Automation] Notification would be sent for ticket ${ticketId}`);
			break;
	}

	return updates;
}

/**
 * Apply automation rules to a ticket
 */
export async function applyAutomationRules(
	ticketId: string,
	triggerEvent: string,
	email?: Email,
) {
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) return;

	// Load ticket
	const [ticket] = await db
		.select()
		.from(tickets)
		.where(eq(tickets.id, ticketId))
		.limit(1);

	if (!ticket) return;

	// Load applicable rules
	const rules = await getEnabledAutomationRules(triggerEvent);

	const context: EvaluationContext = {
		ticket,
		email,
	};

	// Collect all updates from matching rules
	let currentLabels = ticket.labels || [];
	const updates: Partial<Ticket> = {};

	for (const rule of rules) {
		if (evaluateRule(rule, context)) {
			const actions = (rule.actions as RuleAction[]) || [];

			for (const action of actions) {
				const actionUpdates = await executeAction(action, ticketId, currentLabels);

				// Merge updates
				Object.assign(updates, actionUpdates);

				// Update current labels for subsequent rules
				if (actionUpdates.labels) {
					currentLabels = actionUpdates.labels;
				}
			}
		}
	}

	// Apply all updates at once
	if (Object.keys(updates).length > 0) {
		await db
			.update(tickets)
			.set({ ...updates, updatedAt: new Date() })
			.where(eq(tickets.id, ticketId));
	}
}
