import { auth } from "@/lib/auth";
import { DeskFrame } from "@/app/home/desk/frame";
import { MobileMenuButton } from "@/app/ticket-queue/shell/sidebar";
import { integrationEnvPresence } from "@/lib/integration-env";
import { listShopifyStoreApps } from "@/lib/shopify/installed-apps";
import { listSelectedShopifyApps } from "@/lib/shopify/selected-apps";
import type { ShopifyStoreApp } from "@/lib/shopify/store-app";
import { slackSignInStatus } from "@/lib/slack/connection";
import {
	getSlackInstallation,
	isSlackOAuthConfigured,
} from "@/lib/slack/oauth";
import { currentBrand } from "@/lib/workspace";
import { buildIntegrationCards, credentialKeysFor } from "./cards";
import { AppsSection } from "./shopify-apps-section";

function mergePickedApps(
	live: ShopifyStoreApp[],
	picked: ShopifyStoreApp[],
): ShopifyStoreApp[] {
	const byId = new Map(live.map((app) => [app.id, app]));
	for (const app of picked) {
		if (!byId.has(app.id)) byId.set(app.id, app);
	}
	return [...byId.values()].sort((a, b) => a.title.localeCompare(b.title));
}

type IntegrationsPageProps = {
	searchParams: Promise<{
		app?: string;
		slack?: string;
		gmail?: string;
		reason?: string;
	}>;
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
			"Sign in to the Slack workspace already connected to puffin.",
		state: "Slack sign-in expired. Try again.",
		exchange_failed: "Slack couldn’t finish sign-in. Try again.",
	};
	return {
		tone: "error",
		text: messages[reason ?? ""] ?? "Slack sign-in failed. Try again.",
	};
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
		exchange_failed:
			"Gmail couldn’t finish sign-in. Add this app’s /api/gmail/callback URL to the Google OAuth client, then try again.",
		no_refresh:
			"Google did not return a new refresh token. Remove this app’s Gmail access in the Google account permissions and try again.",
		wrong_account: "Google did not return the mailbox address.",
		no_workspace: "Open a workspace before connecting Gmail.",
	};
	return {
		tone: "error",
		text: messages[reason ?? ""] ?? "Gmail sign-in failed. Try again.",
	};
}

export default async function IntegrationsPage({
	searchParams,
}: IntegrationsPageProps) {
	const session = await auth();

	const params = await searchParams;
	const selected = params.app ?? null;
	const mailbox = currentBrand()?.gmailMailbox ?? null;
	const notice =
		gmailNotice(params.gmail, params.reason, mailbox) ??
		slackNotice(params.slack, params.reason);

	if (!session?.user?.id) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-surface">
				<p className="text-sm font-medium tracking-wide text-foreground">
					ACCESS DENIED
				</p>
			</div>
		);
	}

	const [slack, slackOAuthReady, shopifyApps, pickedApps, installation] =
		await Promise.all([
			slackSignInStatus(session.user.id),
			isSlackOAuthConfigured(),
			listShopifyStoreApps(),
			listSelectedShopifyApps(),
			getSlackInstallation(),
		]);
	const apps = mergePickedApps(shopifyApps.apps, pickedApps);
	const presence = await integrationEnvPresence(credentialKeysFor(apps));
	const cards = buildIntegrationCards({
		apps,
		presence,
		slack: {
			oauthConnected: Boolean(
				slack.personal ||
				(installation &&
					!installation.disconnected &&
					installation.botAccessToken),
			),
			teamName: slack.teamName,
			oauthReady: slackOAuthReady,
		},
		gmailCanReconnect: true,
		gmailMailbox: mailbox,
	});

	return (
		<DeskFrame title="Integrations" active="integrations" fill requiresStore={false} showHeader={false}>
			<main className="settings-ui flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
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
					<AppsSection
						cards={cards}
						selected={selected}
						fullList={shopifyApps.fullList}
						error={shopifyApps.error}
					/>
				</div>
			</main>
		</DeskFrame>
	);
}
