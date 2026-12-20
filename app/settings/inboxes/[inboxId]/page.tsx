import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getInbox, listAgents, listLabels, listStores } from "@/lib/inboxes/service";
import { InboxForm } from "../inbox-form";

export default async function InboxSettingsPage({
	params,
}: {
	params: Promise<{ inboxId: string }>;
}) {
	const session = await auth();
	const accountId = session?.activeWorkspaceId;
	const userId = session?.user?.id;
	if (!accountId || !userId) return null;
	const { inboxId } = await params;
	const [inbox, agents, labels, stores, user] = await Promise.all([
		getInbox(accountId, inboxId),
		listAgents(accountId),
		listLabels(accountId),
		listStores(accountId),
		db
			.select({ name: users.name, email: users.email })
			.from(users)
			.where(eq(users.id, userId))
			.limit(1)
			.then((rows) => rows[0]),
	]);
	if (!inbox) notFound();

	return (
		<InboxForm
			accountId={accountId}
			inboxId={inbox.id}
			emailAddress={inbox.emailAddress}
			status={inbox.status}
			agentName={user?.name || user?.email || "Agent"}
			canEdit={Boolean(session?.activeWorkspaceId)}
			agents={agents}
			labels={labels}
			stores={stores}
			defaults={inbox.form}
		/>
	);
}
