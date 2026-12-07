"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import {
	getMacrosForWorkspace,
	getMacroById,
	createMacro,
	updateMacro,
	deleteMacro,
} from "@/lib/macros";

type MacroFormData = {
	name: string;
	body: string;
	tags: string[];
	stagedActionType?: string | null;
	stagedActionPayload?: Record<string, unknown> | null;
};

async function requireSession() {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		throw new Error("Unauthorized");
	}
	return session;
}

export async function listMacros() {
	await requireSession();
	return getMacrosForWorkspace();
}

export async function getMacro(id: string) {
	await requireSession();
	return getMacroById(id);
}

export async function createMacroAction(data: MacroFormData) {
	const session = await requireSession();

	if (!data.name?.trim()) {
		return { error: "Macro name is required" };
	}

	if (!data.body?.trim()) {
		return { error: "Macro body is required" };
	}

	try {
		const macro = await createMacro({
			name: data.name.trim(),
			body: data.body.trim(),
			tags: data.tags || [],
			stagedActionType: data.stagedActionType,
			stagedActionPayload: data.stagedActionPayload,
			createdBy: session.user.id,
		});

		revalidatePath("/settings/macros");
		return { success: true, macro };
	} catch (error) {
		console.error("Failed to create macro:", error);
		return { error: "Failed to create macro" };
	}
}

export async function updateMacroAction(id: string, data: Partial<MacroFormData>) {
	await requireSession();

	if (data.name !== undefined && !data.name.trim()) {
		return { error: "Macro name is required" };
	}

	if (data.body !== undefined && !data.body.trim()) {
		return { error: "Macro body is required" };
	}

	try {
		const updates: any = {};
		if (data.name !== undefined) updates.name = data.name.trim();
		if (data.body !== undefined) updates.body = data.body.trim();
		if (data.tags !== undefined) updates.tags = data.tags;
		if (data.stagedActionType !== undefined)
			updates.stagedActionType = data.stagedActionType;
		if (data.stagedActionPayload !== undefined)
			updates.stagedActionPayload = data.stagedActionPayload;

		const macro = await updateMacro(id, updates);

		revalidatePath("/settings/macros");
		return { success: true, macro };
	} catch (error) {
		console.error("Failed to update macro:", error);
		return { error: "Failed to update macro" };
	}
}

export async function deleteMacroAction(id: string) {
	await requireSession();

	try {
		await deleteMacro(id);
		revalidatePath("/settings/macros");
		return { success: true };
	} catch (error) {
		console.error("Failed to delete macro:", error);
		return { error: "Failed to delete macro" };
	}
}
