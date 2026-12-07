import { asc, eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { AgentsTable } from "../agents-table";
import { InviteForm } from "../invite-form";

export default async function AgentsPage() {
	const session = await auth();
	if (!session?.user?.id || session.role !== "admin" || !session.activeWorkspaceId) {
		return (
			<div>
				<h2 className="text-lg font-bold tracking-tight text-foreground">
					Agents
				</h2>
				<p className="mt-2 text-sm leading-6 text-zinc-600">
					An administrator invites the people who answer this store.
				</p>
			</div>
		);
	}

	const agents = await db
		.select({
			id: users.id,
			name: users.name,
			email: users.email,
			role: memberships.role,
			status: memberships.status,
		})
		.from(memberships)
		.innerJoin(users, eq(users.id, memberships.userId))
		.where(eq(memberships.workspaceId, session.activeWorkspaceId))
		.orderBy(asc(users.email));

	return (
		<div>
			<h2 className="text-lg font-bold tracking-tight text-foreground">
				Agents
			</h2>
			<p className="mt-2 text-sm leading-6 text-zinc-600">
				An agent works the tickets in this store. An administrator also invites
				people and edits the store, the inboxes, and the playbook.
			</p>
			<div className="mt-6 rounded-xl border border-zinc-200 bg-surface px-4">
				<AgentsTable agents={agents} currentUserId={session.user.id} />
			</div>
			<div className="mt-3 rounded-xl border border-zinc-200 bg-surface p-4">
				<InviteForm />
			</div>
		</div>
	);
}
