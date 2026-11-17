import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { slackAuthIdentity } from "./client";
import { slackWorkspaceToken } from "./config";
import { getSlackInstallation } from "./oauth";

export type SlackAccess = {
	token: string;
	/** True when this agent completed Sign in with Slack. */
	signedIn: boolean;
};

/** The agent's Slack sign-in wins. Otherwise the workspace bot or env token. */
export async function slackAccessForUser(
	userId: string,
): Promise<SlackAccess | null> {
	const [user] = await db
		.select({ token: users.slackAccessToken })
		.from(users)
		.where(eq(users.id, userId))
		.limit(1);
	const installation = await getSlackInstallation();
	if (installation?.disconnected) return null;
	if (user?.token) return { token: user.token, signedIn: true };

	if (installation?.botAccessToken) {
		return { token: installation.botAccessToken, signedIn: true };
	}
	const envToken = await slackWorkspaceToken();
	if (envToken) return { token: envToken, signedIn: true };
	return null;
}

export async function slackSignInStatus(userId: string): Promise<{
	connected: boolean;
	personal: boolean;
	teamName: string | null;
}> {
	const [[user], installation] = await Promise.all([
		db
			.select({ token: users.slackAccessToken })
			.from(users)
			.where(eq(users.id, userId))
			.limit(1),
		getSlackInstallation(),
	]);
	const disconnected = Boolean(installation?.disconnected);
	const workspaceToken = disconnected ? null : await slackWorkspaceToken();
	let teamName = installation?.teamName ?? null;
	if (!teamName && workspaceToken) {
		teamName = (await slackAuthIdentity(workspaceToken))?.team ?? null;
	}
	return {
		connected: !disconnected && Boolean(user?.token || workspaceToken),
		personal: Boolean(user?.token),
		teamName,
	};
}
