"use server";

import { auth } from "@/lib/auth";
import { listSlackChannelsForToken, type SlackChannel } from "@/lib/slack/client";
import { slackAccessForUser } from "@/lib/slack/connection";

export type ListSlackChannelsResult =
	| { ok: true; channels: SlackChannel[]; signedIn: boolean }
	| { ok: false; error: string; code?: "not_connected" };

export async function listSlackChannels(): Promise<ListSlackChannelsResult> {
	const session = await auth();
	if (!session?.shopConnected || !session.user?.id) {
		throw new Error("Unauthorized");
	}

	const access = await slackAccessForUser(session.user.id);
	if (!access) {
		return {
			ok: false,
			code: "not_connected",
			error: "Sign in with Slack to see your channels.",
		};
	}

	try {
		const channels = await listSlackChannelsForToken(access.token);
		return { ok: true, channels, signedIn: access.signedIn };
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Couldn't load Slack channels.";
		return { ok: false, error: message };
	}
}
