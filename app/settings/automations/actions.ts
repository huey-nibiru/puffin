"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { automationRules } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { currentWorkspaceId } from "@/lib/workspace";

type AutomationRuleFormData = {
	name: string;
	description?: string;
	enabled: boolean;
	triggerEvent: string;
	conditionMode: string;
	conditions: Array<{
		type: string;
		value: string | string[];
		operator?: string;
	}>;
	actions: Array<{
		type: string;
		value: string | string[];
	}>;
	priority: number;
};

async function requireSession() {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		throw new Error("Unauthorized");
	}
	return session;
}

export async function listAutomationRules() {
	await requireSession();
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) return [];

	return db
		.select()
		.from(automationRules)
		.where(eq(automationRules.workspaceId, workspaceId))
		.orderBy(automationRules.priority, automationRules.name);
}

export async function getAutomationRule(id: string) {
	await requireSession();
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) return null;

	const [rule] = await db
		.select()
		.from(automationRules)
		.where(
			and(
				eq(automationRules.id, id),
				eq(automationRules.workspaceId, workspaceId),
			),
		)
		.limit(1);

	return rule || null;
}

export async function createAutomationRule(data: AutomationRuleFormData) {
	const session = await requireSession();
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) throw new Error("No workspace");

	if (!data.name?.trim()) {
		return { error: "Rule name is required" };
	}

	try {
		const [rule] = await db
			.insert(automationRules)
			.values({
				workspaceId,
				name: data.name.trim(),
				description: data.description?.trim() || null,
				enabled: data.enabled ?? true,
				triggerEvent: data.triggerEvent,
				conditionMode: data.conditionMode || "all",
				conditions: data.conditions || [],
				actions: data.actions || [],
				priority: data.priority ?? 100,
				createdBy: session.user.id,
			})
			.returning();

		revalidatePath("/settings/automations");
		return { success: true, rule };
	} catch (error) {
		console.error("Failed to create automation rule:", error);
		return { error: "Failed to create automation rule" };
	}
}

export async function updateAutomationRule(
	id: string,
	data: Partial<AutomationRuleFormData>,
) {
	await requireSession();
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) throw new Error("No workspace");

	try {
		const updates: any = { updatedAt: new Date() };
		if (data.name !== undefined) updates.name = data.name.trim();
		if (data.description !== undefined)
			updates.description = data.description?.trim() || null;
		if (data.enabled !== undefined) updates.enabled = data.enabled;
		if (data.triggerEvent !== undefined)
			updates.triggerEvent = data.triggerEvent;
		if (data.conditionMode !== undefined)
			updates.conditionMode = data.conditionMode;
		if (data.conditions !== undefined) updates.conditions = data.conditions;
		if (data.actions !== undefined) updates.actions = data.actions;
		if (data.priority !== undefined) updates.priority = data.priority;

		const [rule] = await db
			.update(automationRules)
			.set(updates)
			.where(
				and(
					eq(automationRules.id, id),
					eq(automationRules.workspaceId, workspaceId),
				),
			)
			.returning();

		revalidatePath("/settings/automations");
		return { success: true, rule };
	} catch (error) {
		console.error("Failed to update automation rule:", error);
		return { error: "Failed to update automation rule" };
	}
}

export async function deleteAutomationRule(id: string) {
	await requireSession();
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) throw new Error("No workspace");

	try {
		await db
			.delete(automationRules)
			.where(
				and(
					eq(automationRules.id, id),
					eq(automationRules.workspaceId, workspaceId),
				),
			);

		revalidatePath("/settings/automations");
		return { success: true };
	} catch (error) {
		console.error("Failed to delete automation rule:", error);
		return { error: "Failed to delete automation rule" };
	}
}

export async function toggleAutomationRule(id: string, enabled: boolean) {
	await requireSession();
	const workspaceId = await currentWorkspaceId();
	if (!workspaceId) throw new Error("No workspace");

	try {
		await db
			.update(automationRules)
			.set({ enabled, updatedAt: new Date() })
			.where(
				and(
					eq(automationRules.id, id),
					eq(automationRules.workspaceId, workspaceId),
				),
			);

		revalidatePath("/settings/automations");
		return { success: true };
	} catch (error) {
		console.error("Failed to toggle automation rule:", error);
		return { error: "Failed to toggle automation rule" };
	}
}
