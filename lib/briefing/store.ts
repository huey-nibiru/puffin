import { desc } from "drizzle-orm";
import { db } from "@/db";
import { opsBriefings } from "@/db/schema";
import { parseStoredItems } from "./parse";
import type { BriefingItem } from "./types";

export type BriefingVersion = {
	id: string;
	items: BriefingItem[];
	createdAt: Date;
	createdBy: string | null;
};

export async function getLatestBriefing(): Promise<BriefingVersion | null> {
	const [row] = await db
		.select({
			id: opsBriefings.id,
			items: opsBriefings.items,
			createdAt: opsBriefings.createdAt,
			createdBy: opsBriefings.createdBy,
		})
		.from(opsBriefings)
		.orderBy(desc(opsBriefings.createdAt))
		.limit(1);
	if (!row) return null;
	return {
		id: row.id,
		items: parseStoredItems(row.items),
		createdAt: row.createdAt,
		createdBy: row.createdBy,
	};
}

export async function insertBriefingVersion(
	items: BriefingItem[],
	userId: string,
): Promise<string> {
	const [row] = await db
		.insert(opsBriefings)
		.values({ items, createdBy: userId })
		.returning({ id: opsBriefings.id });
	return row.id;
}
