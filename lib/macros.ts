import { db } from "@/db";
import { macros } from "@/db/schema";
import { eq, and, desc } from "drizzle-orm";
import { currentWorkspaceId } from "./workspace";

/**
 * Variable replacement for macro templates.
 * Supported variables:
 * - {{name}} - Customer name
 * - {{email}} - Customer email
 * - {{order_number}} - Order number (if available)
 * - {{order_total}} - Order total (if available)
 * - {{tracking_url}} - Tracking URL (if available)
 */
export function replaceMacroVariables(
	template: string,
	context: {
		customerName?: string | null;
		customerEmail?: string | null;
		orderNumber?: string | null;
		orderTotal?: string | null;
		trackingUrl?: string | null;
	},
): string {
	let result = template;

	// Replace customer name
	if (context.customerName) {
		result = result.replace(/\{\{name\}\}/g, context.customerName);
	} else {
		// Fallback to "there" if no name available
		result = result.replace(/Hi \{\{name\}\}/g, "Hi there");
		result = result.replace(/\{\{name\}\}/g, "there");
	}

	// Replace customer email
	if (context.customerEmail) {
		result = result.replace(/\{\{email\}\}/g, context.customerEmail);
	}

	// Replace order number
	if (context.orderNumber) {
		result = result.replace(/\{\{order_number\}\}/g, context.orderNumber);
	}

	// Replace order total
	if (context.orderTotal) {
		result = result.replace(/\{\{order_total\}\}/g, context.orderTotal);
	}

	// Replace tracking URL
	if (context.trackingUrl) {
		result = result.replace(/\{\{tracking_url\}\}/g, context.trackingUrl);
	}

	return result;
}

/**
 * Load all macros for the current workspace
 */
export async function getMacrosForWorkspace() {
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) return [];

	return db
		.select()
		.from(macros)
		.where(eq(macros.workspaceId, workspaceId))
		.orderBy(macros.name);
}

/**
 * Get a single macro by ID
 */
export async function getMacroById(id: string) {
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) return null;

	const [macro] = await db
		.select()
		.from(macros)
		.where(and(eq(macros.id, id), eq(macros.workspaceId, workspaceId)))
		.limit(1);

	return macro || null;
}

/**
 * Create a new macro
 */
export async function createMacro(input: {
	name: string;
	body: string;
	tags: string[];
	stagedActionType?: string | null;
	stagedActionPayload?: Record<string, unknown> | null;
	createdBy: string;
}) {
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) throw new Error("No workspace");

	const [macro] = await db
		.insert(macros)
		.values({
			workspaceId,
			name: input.name,
			body: input.body,
			tags: input.tags,
			stagedActionType: input.stagedActionType as any,
			stagedActionPayload: input.stagedActionPayload || null,
			createdBy: input.createdBy,
		})
		.returning();

	return macro;
}

/**
 * Update an existing macro
 */
export async function updateMacro(
	id: string,
	input: {
		name?: string;
		body?: string;
		tags?: string[];
		stagedActionType?: string | null;
		stagedActionPayload?: Record<string, unknown> | null;
	},
) {
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) throw new Error("No workspace");

	const [macro] = await db
		.update(macros)
		.set({
			...input,
			stagedActionType: input.stagedActionType as any,
			updatedAt: new Date(),
		})
		.where(and(eq(macros.id, id), eq(macros.workspaceId, workspaceId)))
		.returning();

	return macro;
}

/**
 * Delete a macro
 */
export async function deleteMacro(id: string) {
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) throw new Error("No workspace");

	await db
		.delete(macros)
		.where(and(eq(macros.id, id), eq(macros.workspaceId, workspaceId)));
}
