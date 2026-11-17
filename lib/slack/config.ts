import { integrationEnvValue } from "@/lib/integration-env";

/** Bot token (`xoxb`). Posts and channel lists use this workspace credential. */
export async function slackBotToken(): Promise<string | null> {
	return integrationEnvValue("SLACK_BOT_TOKEN");
}

/** Workspace credential for sharing tickets and listing channels. */
export async function slackWorkspaceToken(): Promise<string | null> {
	return slackBotToken();
}
