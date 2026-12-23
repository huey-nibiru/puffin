import Link from "next/link";
import { Plus } from "lucide-react";
import { auth } from "@/lib/auth";
import { currentBrand } from "@/lib/workspace";
import { listInboxes } from "@/lib/inboxes/service";
import { InboxList } from "./inbox-list";

type InboxesPageProps = {
	searchParams: Promise<{ gmail?: string; reason?: string }>;
};

export default async function InboxesPage({ searchParams }: InboxesPageProps) {
	const session = await auth();
	const accountId = session?.activeWorkspaceId;
	if (!accountId) return null;
	const brand = currentBrand();
	const params = await searchParams;
	const data = await listInboxes(accountId);
	const mailbox = brand?.gmailMailbox ?? null;
	const notice = gmailNotice(params.gmail, params.reason, mailbox);
	const canEdit = Boolean(session?.activeWorkspaceId);

	return (
		<div>
			<div className="flex items-start justify-between gap-3">
				<div>
					<h1 className="text-xl font-semibold leading-7 tracking-tight text-foreground">Inboxes</h1>
					<p className="mt-1 text-xs text-zinc-500">
						Connect any channel to create an inbox. Add as many as you need.
					</p>
				</div>
				{canEdit ? (
					<Link
						href="/settings/inboxes/new"
						className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground">
						<Plus className="h-3.5 w-3.5" />
						Add inbox
					</Link>
				) : null}
			</div>
			{notice ? (
				<p className={`mt-4 rounded-lg px-3 py-2 text-sm ${notice.tone === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
					{notice.text}
				</p>
			) : null}
			<InboxList rows={data.rows} counts={data.counts} canEdit={canEdit} />
		</div>
	);
}

function gmailNotice(
	status: string | undefined,
	reason: string | undefined,
	mailbox: string | null,
): { tone: "ok" | "error"; text: string } | null {
	if (status === "connected") {
		return {
			tone: "ok",
			text: mailbox
				? `${mailbox} is connected. The mailbox is loading in batches, and new mail follows.`
				: "Gmail is connected. The mailbox is loading in batches.",
		};
	}
	if (status !== "error") return null;
	const messages: Record<string, string> = {
		denied: "Gmail sign-in was cancelled.",
		missing_config: "Google sign-in is not configured on the server.",
		state: "Gmail sign-in expired. Try again.",
		no_workspace: "Open a workspace before connecting Gmail.",
	};
	return {
		tone: "error",
		text: messages[reason ?? ""] ?? "Gmail sign-in failed. Try again.",
	};
}
