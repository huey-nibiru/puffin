import { auth } from "@/lib/auth";
import { MobileMenuButton, Sidebar } from "@/app/ticket-queue/shell/sidebar";
import { isRechargeConfigured } from "@/lib/recharge/client";
import { slackSignInStatus } from "@/lib/slack/connection";
import { isSlackOAuthConfigured } from "@/lib/slack/oauth";
import { IntegrationGrid } from "./integration-grid";

type IntegrationsPageProps = {
	searchParams: Promise<{ app?: string; slack?: string; reason?: string }>;
};

function slackNotice(
	status: string | undefined,
	reason: string | undefined,
): { tone: "ok" | "error"; text: string } | null {
	if (status === "connected") {
		return {
			tone: "ok",
			text: "Slack is connected. Ticket shares post into a channel you pick.",
		};
	}
	if (status !== "error") return null;
	const messages: Record<string, string> = {
		denied: "Slack sign-in was cancelled.",
		missing_config:
			"Add the Slack client ID and secret in Settings, then register this app’s redirect URL in Slack.",
		wrong_workspace:
			"Sign in to the Slack workspace already connected to Nooly.",
		state: "Slack sign-in expired. Try again.",
		exchange_failed: "Slack couldn’t finish sign-in. Try again.",
	};
	return {
		tone: "error",
		text: messages[reason ?? ""] ?? "Slack sign-in failed. Try again.",
	};
}

export default async function IntegrationsPage({
	searchParams,
}: IntegrationsPageProps) {
	const session = await auth();

	const params = await searchParams;
	const selected = params.app ?? null;
	const notice = slackNotice(params.slack, params.reason);

	if (!session?.hasAccess || !session.user?.id) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-surface">
				<p className="text-sm font-medium tracking-wide text-foreground">
					ACCESS DENIED
				</p>
			</div>
		);
	}

	const [slack, rechargeConnected, slackOAuthReady] = await Promise.all([
		slackSignInStatus(session.user.id),
		isRechargeConfigured(),
		isSlackOAuthConfigured(),
	]);

	return (
		<div className="flex h-dvh overflow-hidden bg-canvas font-sans">
			<Sidebar activeView="integrations" />

			<main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface">
				<div className="border-b border-zinc-200 px-4 py-4 sm:px-10">
					<div className="flex items-center gap-2">
						<MobileMenuButton />
						<h1 className="text-lg font-bold tracking-tight text-foreground">
							Integrations
						</h1>
					</div>
					<p className="mt-1 text-sm text-zinc-500 max-lg:pl-10">
						Connect third-party apps and sales channels so their messages land
						in the ticket queue.
					</p>
				</div>

				<div className="flex-1 overflow-y-auto px-6 py-6 sm:px-10">
					{notice && (
						<p
							className={`mb-4 max-w-5xl rounded-lg px-3 py-2 text-sm ${
								notice.tone === "ok"
									? "bg-accent-soft text-accent"
									: "bg-red-50 text-red-700"
							}`}>
							{notice.text}
						</p>
					)}
					<IntegrationGrid
						rechargeConnected={rechargeConnected}
						slackConnected={slack.connected}
						slackTeamName={slack.teamName}
						slackOAuthReady={slackOAuthReady}
						selected={selected}
					/>
				</div>
			</main>
		</div>
	);
}
