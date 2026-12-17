"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { memos } from "@/db/schema";
import { auth } from "@/lib/auth";
import { isMemoKind } from "@/lib/memos/types";
import { listActiveMemos } from "@/lib/memos/store";

export type MemoActionState = {
	error?: string;
};

const TITLE_LIMIT = 160;
const CONTEXT_LIMIT = 8000;

async function requireEditor(): Promise<{ id: string }> {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		throw new Error("Unauthorized");
	}
	return { id: session.user.id };
}

function revalidateMemos() {
	revalidatePath("/memos");
}

export async function loadActiveMemos() {
	const session = await auth();
	if (!session?.hasAccess) return [];
	return listActiveMemos();
}

export async function createMemo(
	_prev: MemoActionState,
	formData: FormData,
): Promise<MemoActionState> {
	const editor = await requireEditor();
	const title = String(formData.get("title") ?? "").trim();
	const kind = String(formData.get("kind") ?? "").trim();
	const context = String(formData.get("context") ?? "").trim();

	if (!title) return { error: "Add a title." };
	if (title.length > TITLE_LIMIT) {
		return { error: `Title must be ${TITLE_LIMIT} characters or fewer.` };
	}
	if (!isMemoKind(kind)) return { error: "Choose a product, operation, or logistics memo." };
	if (!context) return { error: "Add the context this memo should follow." };
	if (context.length > CONTEXT_LIMIT) {
		return { error: `Context must be ${CONTEXT_LIMIT} characters or fewer.` };
	}

	const now = new Date();
	await db.insert(memos).values({
		title,
		kind,
		context,
		active: true,
		createdBy: editor.id,
		updatedAt: now,
	});
	revalidateMemos();
	return {};
}

export async function setMemoActive(memoId: string, active: boolean) {
	await requireEditor();
	const now = new Date();
	await db
		.update(memos)
		.set({ active, updatedAt: now })
		.where(eq(memos.id, memoId));
	revalidateMemos();
}

export async function deleteMemo(memoId: string) {
	await requireEditor();
	await db.delete(memos).where(eq(memos.id, memoId));
	revalidateMemos();
}
