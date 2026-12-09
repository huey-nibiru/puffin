import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
	isPresence,
	type AgentPresence,
	type Presence,
} from "@/lib/presence";

const PRESENCE_RANK: Record<Presence, number> = {
	online: 0,
	busy: 1,
	offline: 2,
};

export async function setAgentPresence(userId: string, status: Presence) {
	await db
		.update(users)
		.set({
			presence: status,
			presenceSeenAt: new Date(),
			updatedAt: new Date(),
		})
		.where(eq(users.id, userId));
}

/** Keeps the open desk fresh without changing the status saved on the user. */
export async function touchAgentPresence(userId: string) {
	await db
		.update(users)
		.set({ presenceSeenAt: new Date() })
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

/** Every agent's saved desk status. */
export async function listAgentPresence(): Promise<AgentPresence[]> {
	const rows = await db
		.select({
			id: users.id,
			name: users.name,
			email: users.email,
			presence: users.presence,
		})
		.from(users)
		.where(inArray(users.status, ["active", "invited"]))
		.orderBy(asc(users.email));

	const agents: AgentPresence[] = rows.map((row) => ({
		id: row.id,
		name: row.name,
		email: row.email,
		status: isPresence(row.presence) ? row.presence : "offline",
	}));
	agents.sort((a, b) => {
		const rank = PRESENCE_RANK[a.status] - PRESENCE_RANK[b.status];
		if (rank !== 0) return rank;
		const nameA = (a.name || a.email).toLowerCase();
		const nameB = (b.name || b.email).toLowerCase();
		return nameA.localeCompare(nameB);
	});
	return agents;
}
