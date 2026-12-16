import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { memos } from "@/db/schema";

export async function listMemos() {
	return db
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
}

export async function listActiveMemoRows() {
	return db
		.select({
			id: memos.id,
			title: memos.title,
			kind: memos.kind,
		})
		.from(memos)
		.where(eq(memos.active, true))
		.orderBy(desc(memos.updatedAt));
}
