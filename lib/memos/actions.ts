"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { memos } from "@/db/schema";
import { auth } from "@/lib/auth";
import { isMemoKind } from "./kinds";
import { listActiveMemoRows } from "./store";

export type MemoFormState = {
	ok?: boolean;
	error?: string;
};

const TITLE_MAX = 160;
const CONTEXT_MAX = 8000;

async function requireDeskUser() {
	const session = await auth();
	if (!session?.shopConnected || !session.user?.id) return null;
	return session;
}

function isUuid(value: string) {
	return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
		value,
	);
}

export async function listActiveMemos() {
	const session = await requireDeskUser();
	if (!session) return [];
	return listActiveMemoRows();
}

export async function createMemo(
	_prev: MemoFormState,
	formData: FormData,
): Promise<MemoFormState> {
	const session = await requireDeskUser();
	const userId = session?.user?.id;
	if (!session || !userId) return { error: "You do not have access." };

	const title = String(formData.get("title") ?? "").trim();
	const context = String(formData.get("context") ?? "").trim();
	const kind = String(formData.get("kind") ?? "product");

	if (!title) return { error: "Title is required." };
	if (title.length > TITLE_MAX) {
		return { error: "Title must be 160 characters or fewer." };
	}
	if (!isMemoKind(kind)) return { error: "Choose a kind." };
	if (!context) return { error: "Context is required." };
	if (context.length > CONTEXT_MAX) {
		return { error: "Context must be 8000 characters or fewer." };
	}

	await db.insert(memos).values({
		title,
		kind,
		context,
		active: true,
		createdBy: userId,
	});
	revalidatePath("/memos");
	return { ok: true };
}

export async function setMemoActive(
	id: string,
	active: boolean,
): Promise<{ error?: string }> {
	const session = await requireDeskUser();
	if (!session) return { error: "You do not have access." };
	if (!isUuid(id)) return { error: "That memo is gone." };

	const updated = await db
		.update(memos)
		.set({ active, updatedAt: new Date() })
		.where(eq(memos.id, id))
		.returning({ id: memos.id });
	if (!updated.length) return { error: "That memo is gone." };

	revalidatePath("/memos");
	return {};
}

export async function deleteMemo(id: string): Promise<{ error?: string }> {
	const session = await requireDeskUser();
	if (!session) return { error: "You do not have access." };
	if (!isUuid(id)) return { error: "That memo is gone." };

	const removed = await db
		.delete(memos)
		.where(eq(memos.id, id))
		.returning({ id: memos.id });
	if (!removed.length) return { error: "That memo is gone." };

	revalidatePath("/memos");
	return {};
}
