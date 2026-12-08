import { and, asc, eq, gt, inArray } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
	PRESENCE_FRESH_MS,
	isPresence,
	type Presence,
	type PresentAgent,
} from "@/lib/presence";

export async function setAgentPresence(userId: string, status: Presence) {
	await db
		.update(users)
		.set({
			presence: status,
			presenceSeenAt: new Date(),
		})
		.where(eq(users.id, userId));
}

export async function readAgentPresence(userId: string): Promise<Presence> {
	const [row] = await db
		.select({ presence: users.presence })
		.from(users)
		.where(eq(users.id, userId))
		.limit(1);
	return isPresence(row?.presence) ? row.presence : "offline";
}

/** Agents whose chosen status is online or busy and who checked in recently. */
export async function listPresentAgents(): Promise<PresentAgent[]> {
	const cutoff = new Date(Date.now() - PRESENCE_FRESH_MS);
	const rows = await db
		.select({
			id: users.id,
			name: users.name,
			email: users.email,
			presence: users.presence,
		})
		.from(users)
		.where(
			and(
				inArray(users.status, ["active", "invited"]),
				inArray(users.presence, ["online", "busy"]),
				gt(users.presenceSeenAt, cutoff),
			),
		)
		.orderBy(asc(users.email));

	const agents: PresentAgent[] = [];
	for (const row of rows) {
		if (row.presence !== "online" && row.presence !== "busy") continue;
		agents.push({
			id: row.id,
			name: row.name,
			email: row.email,
			status: row.presence,
		});
	}
	agents.sort((a, b) => {
		if (a.status !== b.status) return a.status === "online" ? -1 : 1;
		const nameA = (a.name || a.email).toLowerCase();
		const nameB = (b.name || b.email).toLowerCase();
		return nameA.localeCompare(nameB);
	});
	return agents;
}
