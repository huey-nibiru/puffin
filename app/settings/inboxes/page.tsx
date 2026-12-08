import Link from "next/link";
import { unscopedQuery } from "@/db";
import { auth } from "@/lib/auth";
import { currentBrand } from "@/lib/workspace";
import { listSavedIntegrationEnv } from "@/lib/integration-env";
import { IntegrationEnvForm } from "../integration-env-form";
import { DisconnectInboxButton } from "../disconnect-inbox-button";

type InboxesPageProps = {
	searchParams: Promise<{ gmail?: string; reason?: string }>;
};

export default async function InboxesPage({ searchParams }: InboxesPageProps) {
	const session = await auth();
	const brand = currentBrand();
	const mailbox = session?.activeWorkspaceId
		? (
				await unscopedQuery<{ gmail_mailbox: string | null; gmail_connected: boolean }>(
					`SELECT gmail_mailbox, gmail_connected FROM workspaces WHERE id = $1`,
					[session.activeWorkspaceId],
				)
			)[0]
		: null;
	const gmailConnected = Boolean(mailbox?.gmail_connected || brand?.gmailConnected);
	const gmailMailbox = mailbox?.gmail_mailbox ?? brand?.gmailMailbox ?? null;
	const params = await searchParams;
	const isAdmin = session?.role === "admin";
	const variables = isAdmin ? await listSavedIntegrationEnv() : [];
	const notice = gmailNotice(params.gmail, params.reason, gmailMailbox);
	const formPath = brand ? `/w/${brand.slug}/support` : null;

	return (
		<div>
			<h2 className="text-lg font-bold tracking-tight text-foreground">
				Inboxes
			</h2>
			<p className="mt-2 text-sm leading-6 text-zinc-600">
				A channel customers write on. Each one files tickets on this store
				only.
			</p>
			{notice && (
				<p
					className={`mt-4 rounded-lg px-3 py-2 text-sm ${
						notice.tone === "ok"
							? "bg-accent-soft text-accent"
							: "bg-red-50 text-red-700"
					}`}>
					{notice.text}
				</p>
			)}
			<ul className="mt-6 divide-y divide-zinc-100 rounded-xl border border-zinc-200">
				<li className="px-4 py-4">
					<div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
						<div>
							<p className="text-sm font-medium text-foreground">Gmail</p>
							<p className="mt-0.5 text-sm text-zinc-500">
								{gmailConnected ? (gmailMailbox ?? "Connected") : "Not connected"}
							</p>
						</div>
						{session?.hasAccess && (
							<div className="flex shrink-0 items-center gap-2">
								{gmailConnected ? (
									<DisconnectInboxButton email={gmailMailbox ?? "this inbox"} />
								) : null}
								<a
									href="/api/gmail/connect?next=%2Fsettings%2Finboxes"
									className="rounded-lg bg-black px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800">
									{gmailConnected ? "Reconnect" : "Authorize Gmail"}
								</a>
							</div>
						)}
					</div>
					<p className="mt-3 text-sm leading-6 text-zinc-600">
						Sign in with Google and allow Puffin to read this mailbox and
						send replies from it. Nothing is forwarded, and no DNS records
						are required. Mail from the last two days comes in when you
						connect. New mail follows.
					</p>
					{gmailConnected && brand?.supportFromName && (
						<p className="mt-2 text-sm text-zinc-500">
							Customers see {brand.supportFromName} as the sender. Change
							that on the store page.
						</p>
					)}
				</li>
				<li className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
					<div>
						<p className="text-sm font-medium text-foreground">Contact form</p>
						<p className="mt-0.5 text-sm text-zinc-500">
							{formPath ?? "Available after the store exists."}
						</p>
					</div>
					{formPath && (
						<Link
							href={formPath}
							className="text-sm font-medium text-accent hover:underline">
							Open form
						</Link>
					)}
				</li>
			</ul>
			<p className="mt-4 text-sm leading-6 text-zinc-500">
				Slack hands a ticket to the team. It is not an inbox.{" "}
				<Link href="/integrations" className="font-medium text-foreground hover:underline">
					Other connections
				</Link>{" "}
				stay on Integrations.
			</p>
			{isAdmin && (
				<section className="mt-8">
					<h3 className="text-sm font-semibold text-foreground">
						Channel credentials
					</h3>
					<p className="mt-1 text-sm text-zinc-500">
						A saved value is used for this store instead of the server
						environment.
					</p>
					<div className="mt-3 rounded-xl border border-zinc-200 bg-surface p-4">
						<IntegrationEnvForm variables={variables} />
					</div>
				</section>
			)}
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
					? `${mailbox} is connected. Mail from the last two days is being brought in, and new mail follows.`
					: "Gmail is connected. Mail from the last two days is being brought in.",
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
