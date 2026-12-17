import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { memos } from "@/db/schema";
import { isMemoKind, type ActiveMemoOption, type MemoListItem } from "./types";

export async function listMemos(): Promise<MemoListItem[]> {
	const rows = await db
		.select({
			id: memos.id,
			title: memos.title,
			kind: memos.kind,
			context: memos.context,
			active: memos.active,
			updatedAt: memos.updatedAt,
		})
		.from(memos)
		.orderBy(desc(memos.updatedAt));

	return rows.flatMap((row) => {
		if (!isMemoKind(row.kind)) return [];
		return [
			{
				id: row.id,
				title: row.title,
				kind: row.kind,
				context: row.context,
				active: row.active,
				updatedAt: row.updatedAt.toISOString(),
			},
		];
	});
}

export async function listActiveMemos(): Promise<ActiveMemoOption[]> {
	const rows = await db
		.select({
			id: memos.id,
			title: memos.title,
			kind: memos.kind,
		})
		.from(memos)
		.where(eq(memos.active, true))
		.orderBy(desc(memos.updatedAt));

	return rows.flatMap((row) => {
		if (!isMemoKind(row.kind)) return [];
		return [{ id: row.id, title: row.title, kind: row.kind }];
	});
}
