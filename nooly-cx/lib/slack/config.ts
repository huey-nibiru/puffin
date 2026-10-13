function envToken(name: string): string | null {
	const token = process.env[name]?.trim();
	return token || null;
}

/** User token (`xoxp`). Posts and channel lists run as this Slack user. */
export function slackUserToken(): string | null {
	return envToken("SLACK_USER_TOKEN");
}

/** Bot token (`xoxb`). Used when no user token is set. */
export function slackBotToken(): string | null {
	return envToken("SLACK_BOT_TOKEN");
}

/**
 * Workspace credential from the environment. The user token wins so shares
 * post as that person and the channel list is the channels they belong to.
 * `SLACK_APP_TOKEN` (`xapp`) is for Socket Mode only and is not used here.
 */
export function slackWorkspaceToken(): string | null {
	return slackUserToken() || slackBotToken();
}
