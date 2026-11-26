import { eq, asc } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { MobileMenuButton, Sidebar } from "@/app/ticket-queue/shell/sidebar";
import { signOutAction } from "@/app/main/sign-out-action";
import { listSavedIntegrationEnv } from "@/lib/integration-env";
import { InviteForm } from "./invite-form";
import { AgentsTable } from "./agents-table";
import { IntegrationEnvForm } from "./integration-env-form";
import { CollapsibleSection } from "./collapsible-section";

const ROLE_LABELS = {
	admin: "Admin",
	agent: "Agent",
} as const;

export default async function SettingsPage() {
	const session = await auth();

	if (!session?.hasAccess || !session.user?.id) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-surface">
				<p className="text-sm font-medium tracking-wide text-foreground">
					ACCESS DENIED
				</p>
			</div>
		);
	}

	const [currentUser] = await db
		.select({
			id: users.id,
			name: users.name,
			email: users.email,
			role: users.role,
		})
		.from(users)
		.where(eq(users.id, session.user.id))
		.limit(1);

	if (!currentUser) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-surface">
				<p className="text-sm font-medium tracking-wide text-foreground">
					ACCESS DENIED
				</p>
			</div>
		);
	}

	const isAdmin = session.role === "admin";
	const [agents, integrationVariables] = isAdmin && session.activeWorkspaceId
		? await Promise.all([
				db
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
					.orderBy(asc(users.email)),
				listSavedIntegrationEnv(),
			])
		: [[], []];

	return (
		<div className="flex h-dvh overflow-hidden bg-canvas font-sans">
			<Sidebar activeView="settings" />

			<main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface">
				<div className="border-b border-zinc-200 px-4 py-4 sm:px-10">
					<div className="flex items-center gap-2">
						<MobileMenuButton />
						<h1 className="text-lg font-bold tracking-tight text-foreground">
							Settings
						</h1>
					</div>
				</div>

				<div className="flex-1 overflow-y-auto px-6 py-6 sm:px-10">
					<div className="max-w-2xl space-y-8">
						<CollapsibleSection label="You" defaultOpen>
							<div className="mt-2 rounded-xl border border-zinc-200 bg-surface">
								<div className="space-y-3 p-4">
									<ProfileField label="Name" value={currentUser.name ?? "—"} />
									<ProfileField label="Email" value={currentUser.email} />
									<ProfileField
										label="Role"
										value={ROLE_LABELS[currentUser.role]}
									/>
								</div>
							</div>
							<form action={signOutAction} className="mt-4">
								<button
									type="submit"
									className="rounded-lg border border-zinc-200 bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-zinc-50">
									Sign out
								</button>
							</form>
						</CollapsibleSection>

						{isAdmin && (
							<>
								<CollapsibleSection
									label="Environment variables"
									description="Add a credential for an integration. Saved values override the server environment.">
									<div className="mt-2 rounded-xl border border-zinc-200 bg-surface p-4">
										<IntegrationEnvForm variables={integrationVariables} />
									</div>
								</CollapsibleSection>

								<CollapsibleSection label="Agents">
									<div className="mt-2 rounded-xl border border-zinc-200 bg-surface px-4">
										<AgentsTable
											agents={agents}
											currentUserId={currentUser.id}
										/>
									</div>
									<div className="mt-2 rounded-xl border border-zinc-200 bg-surface p-4">
										<InviteForm />
									</div>
								</CollapsibleSection>
							</>
						)}
					</div>
				</div>
			</main>
		</div>
	);
}

function ProfileField({ label, value }: { label: string; value: string }) {
	return (
		<div>
			<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				{label}
			</p>
			<p className="mt-0.5 text-sm text-zinc-700">{value}</p>
		</div>
	);
}
