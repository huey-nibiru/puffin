"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { assertRoomForItem, itemDraftFromForm, withStatus } from "./parse";
import { getLatestBriefing, insertBriefingVersion } from "./store";
import type { BriefingItem } from "./types";

export type BriefingActionState = {
	error?: string;
};

async function requireEditor(): Promise<{ id: string }> {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		throw new Error("Unauthorized");
	}
	return { id: session.user.id };
}

function revalidateBriefing() {
	revalidatePath("/briefing");
	revalidatePath("/main");
}

async function nextVersion(
	baseId: string,
	userId: string,
	change: (items: BriefingItem[]) => BriefingItem[] | { error: string },
): Promise<BriefingActionState> {
	const latest = await getLatestBriefing();
	if ((latest?.id ?? "") !== baseId) {
		return { error: "This memo was updated. Reload and try again." };
	}
	const changed = change(latest?.items ?? []);
	if ("error" in changed) return changed;
	await insertBriefingVersion(changed, userId);
	revalidateBriefing();
	return {};
}

export async function addBriefingItem(
	_prev: BriefingActionState,
	formData: FormData,
): Promise<BriefingActionState> {
	const editor = await requireEditor();
	const draft = itemDraftFromForm(formData);
	if ("error" in draft) return draft;

	return nextVersion(String(formData.get("baseId") ?? ""), editor.id, (items) => {
		const full = assertRoomForItem(items.length);
		if (full) return { error: full };
		return [
			...items,
			withStatus(draft, {
				id: crypto.randomUUID(),
				status: "active",
				editedBy: null,
				pinned: false,
				sourceTicketIds: [],
			}),
		];
	});
}

export async function updateBriefingItem(
	_prev: BriefingActionState,
	formData: FormData,
): Promise<BriefingActionState> {
	const editor = await requireEditor();
	const draft = itemDraftFromForm(formData);
	if ("error" in draft) return draft;
	const itemId = String(formData.get("itemId") ?? "");

	return nextVersion(String(formData.get("baseId") ?? ""), editor.id, (items) => {
		const current = items.find((item) => item.id === itemId);
		if (!current) return { error: "That item is no longer on the memo." };
		return items.map((item) =>
			item.id === itemId
				? withStatus(draft, {
						id: item.id,
						status: item.status,
						editedBy: editor.id,
						pinned: item.pinned,
						sourceTicketIds: item.sourceTicketIds,
					})
				: item,
		);
	});
}

export async function removeBriefingItem(
	formData: FormData,
): Promise<BriefingActionState> {
	const editor = await requireEditor();
	const itemId = String(formData.get("itemId") ?? "");
	return nextVersion(String(formData.get("baseId") ?? ""), editor.id, (items) =>
		items.filter((item) => item.id !== itemId),
	);
}

export async function setBriefingItemPinned(
	formData: FormData,
): Promise<BriefingActionState> {
	const editor = await requireEditor();
	const itemId = String(formData.get("itemId") ?? "");
	const pinned = formData.get("pinned") === "true";
	return nextVersion(String(formData.get("baseId") ?? ""), editor.id, (items) =>
		items.map((item) =>
			item.id === itemId ? { ...item, pinned, editedBy: editor.id } : item,
		),
	);
}

export async function approveBriefingItem(
	formData: FormData,
): Promise<BriefingActionState> {
	const editor = await requireEditor();
	const itemId = String(formData.get("itemId") ?? "");
	return nextVersion(String(formData.get("baseId") ?? ""), editor.id, (items) =>
		items.map((item) =>
			item.id === itemId ? { ...item, status: "active", editedBy: editor.id } : item,
		),
	);
}
