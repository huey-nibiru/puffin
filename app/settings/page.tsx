import { and, desc, eq, gt, lt } from "drizzle-orm";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { accountDeletionCodes } from "@/db/schema";
import { DELETION_MAX_ATTEMPTS } from "@/lib/account-deletion";
import { loadOnboarding } from "@/lib/analytics/service";
import { membershipsForUser } from "@/lib/workspace";
import { DeleteAccountForm } from "./delete-account-form";

export default async function GettingStartedPage() {
	const session = await auth();
	const membershipList = session?.user?.id
		? await membershipsForUser(session.user.id)
		: [];
	const account =
		membershipList.find((item) => item.workspaceId === session?.activeWorkspaceId) ??
		null;
	const isAdmin = account?.role === "admin";
	const onboarding = account ? await loadOnboarding(account.workspaceId) : null;
	const tasks = onboarding?.tasks ?? [];
	const ready = onboarding?.done ?? 0;
	const adminEmail = session?.user?.email ?? "";
	const [pendingCode] =
		isAdmin && session?.user?.id && account
			? await db
					.select({ id: accountDeletionCodes.id })
					.from(accountDeletionCodes)
					.where(
						and(
							eq(accountDeletionCodes.workspaceId, account.workspaceId),
							eq(accountDeletionCodes.userId, session.user.id),
							gt(accountDeletionCodes.expiresAt, new Date()),
							lt(accountDeletionCodes.attempts, DELETION_MAX_ATTEMPTS),
						),
					)
					.orderBy(desc(accountDeletionCodes.createdAt))
					.limit(1)
			: [];

	return (
		<div>
			<p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
				{ready} of {tasks.length || 7} ready
			</p>
			<h2 className="mt-1 text-lg font-bold tracking-tight text-foreground">
				Getting started
			</h2>
			<p className="mt-2 text-sm leading-6 text-zinc-600">
				One store is one desk. Mail lands in an inbox, becomes a ticket with one
				contact reason, and a draft follows the playbook. Puffin does not charge
				merchants for this app.
			</p>
			<ol className="mt-6 divide-y divide-zinc-100 rounded-xl border border-zinc-200">
				{tasks.map((task, index) => (
					<li key={task.key}>
						<Link
							href={task.href}
							className="flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-zinc-50">
							<span
								className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
									task.done
										? "bg-accent text-accent-foreground"
										: "border border-zinc-300 text-zinc-500"
								}`}>
								{task.done ? "✓" : index + 1}
							</span>
							<span>
								<span className="block text-sm font-medium text-foreground">
									{task.label}
								</span>
								<span className="mt-0.5 block text-sm leading-5 text-zinc-500">
									{task.derived
										? "Completed from your account"
										: task.done
											? "Marked done"
											: "Open this step to finish it"}
								</span>
							</span>
						</Link>
					</li>
				))}
			</ol>
			{isAdmin && account && adminEmail ? (
				<DeleteAccountForm
					accountName={account.name}
					email={adminEmail}
					codePending={Boolean(pendingCode)}
				/>
			) : null}
		</div>
	);
}
