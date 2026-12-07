"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { assignmentRules } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { currentWorkspaceId } from "@/lib/workspace";

type AssignmentRuleFormData = {
	name: string;
	enabled: boolean;
	strategy: string;
	config: Record<string, unknown>;
	priority: number;
};

async function requireSession() {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		throw new Error("Unauthorized");
	}
	return session;
}

export async function listAssignmentRules() {
	await requireSession();
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) return [];

	return db
		.select()
		.from(assignmentRules)
		.where(eq(assignmentRules.workspaceId, workspaceId))
		.orderBy(assignmentRules.priority, assignmentRules.name);
}

export async function getAssignmentRule(id: string) {
	await requireSession();
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) return null;

	const [rule] = await db
		.select()
		.from(assignmentRules)
		.where(
			and(
				eq(assignmentRules.id, id),
				eq(assignmentRules.workspaceId, workspaceId),
			),
		)
		.limit(1);

	return rule || null;
}

export async function createAssignmentRule(data: AssignmentRuleFormData) {
	const session = await requireSession();
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) throw new Error("No workspace");

	if (!data.name?.trim()) {
		return { error: "Rule name is required" };
	}

	try {
		const [rule] = await db
			.insert(assignmentRules)
			.values({
				workspaceId,
				name: data.name.trim(),
				enabled: data.enabled ?? true,
				strategy: data.strategy,
				config: data.config || {},
				priority: data.priority ?? 100,
				createdBy: session.user.id,
			})
			.returning();

		revalidatePath("/settings/assignment-rules");
		return { success: true, rule };
	} catch (error) {
		console.error("Failed to create assignment rule:", error);
		return { error: "Failed to create assignment rule" };
	}
}

export async function updateAssignmentRule(
	id: string,
	data: Partial<AssignmentRuleFormData>,
) {
	await requireSession();
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) throw new Error("No workspace");

	try {
		const updates: any = { updatedAt: new Date() };
		if (data.name !== undefined) updates.name = data.name.trim();
		if (data.enabled !== undefined) updates.enabled = data.enabled;
		if (data.strategy !== undefined) updates.strategy = data.strategy;
		if (data.config !== undefined) updates.config = data.config;
		if (data.priority !== undefined) updates.priority = data.priority;

		const [rule] = await db
			.update(assignmentRules)
			.set(updates)
			.where(
				and(
					eq(assignmentRules.id, id),
					eq(assignmentRules.workspaceId, workspaceId),
				),
			)
			.returning();

		revalidatePath("/settings/assignment-rules");
		return { success: true, rule };
	} catch (error) {
		console.error("Failed to update assignment rule:", error);
		return { error: "Failed to update assignment rule" };
	}
}

export async function deleteAssignmentRule(id: string) {
	await requireSession();
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) throw new Error("No workspace");

	try {
		await db
			.delete(assignmentRules)
			.where(
				and(
					eq(assignmentRules.id, id),
					eq(assignmentRules.workspaceId, workspaceId),
				),
			);

		revalidatePath("/settings/assignment-rules");
		return { success: true };
	} catch (error) {
		console.error("Failed to delete assignment rule:", error);
		return { error: "Failed to delete assignment rule" };
	}
}

export async function toggleAssignmentRule(id: string, enabled: boolean) {
	await requireSession();
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) throw new Error("No workspace");

	try {
		await db
			.update(assignmentRules)
			.set({ enabled, updatedAt: new Date() })
			.where(
				and(
					eq(assignmentRules.id, id),
					eq(assignmentRules.workspaceId, workspaceId),
				),
			);

		revalidatePath("/settings/assignment-rules");
		return { success: true };
	} catch (error) {
		console.error("Failed to toggle assignment rule:", error);
		return { error: "Failed to toggle assignment rule" };
	}
}
