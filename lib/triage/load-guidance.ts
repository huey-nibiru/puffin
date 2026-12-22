import { eq } from "drizzle-orm";

import { db } from "@/db";
import { agentGuidance } from "@/db/schema";
import { currentWorkspaceId } from "@/lib/workspace";
import { SEEDED_GUIDANCE } from "@/lib/triage/agent-guidance";

export async function ensureWorkspaceGuidance(
	workspaceId = currentWorkspaceId(),
): Promise<Array<typeof agentGuidance.$inferSelect>> {
	if (!workspaceId) return [];

	const existing = await db
		.select()
		.from(agentGuidance)
		.where(eq(agentGuidance.workspaceId, workspaceId));
	if (existing.length > 0) return existing;

	await db.insert(agentGuidance).values(
		SEEDED_GUIDANCE.map((row) => ({
			workspaceId,
			slug: row.slug,
			name: row.name,
			trigger: row.trigger,
			instructions: row.instructions,
			escalation: row.escalation,
			enabled: row.enabled,
			requiresApproval: true,
		})),
	);

	return db
		.select()
		.from(agentGuidance)
		.where(eq(agentGuidance.workspaceId, workspaceId));
}
