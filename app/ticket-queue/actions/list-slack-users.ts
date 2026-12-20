"use server";

import { auth } from "@/lib/auth";
import {
	listSlackUsersForToken,
	slackErrorCode,
	type SlackUser,
} from "@/lib/slack/client";
import { slackAccessForUser } from "@/lib/slack/connection";

export type ListSlackUsersResult =
	| { ok: true; users: SlackUser[] }
	| { ok: false; error: string; code?: "not_connected" | "missing_scope" };

export async function listSlackUsers(): Promise<ListSlackUsersResult> {
	const session = await auth();
	if (!session?.shopConnected || !session.user?.id) {
		throw new Error("Unauthorized");
	}

	const access = await slackAccessForUser(session.user.id);
	if (!access) {
		return {
			ok: false,
			code: "not_connected",
			error: "Sign in with Slack to tag people.",
		};
	}

	try {
		const users = await listSlackUsersForToken(access.token);
		return { ok: true, users };
	} catch (error) {
		const code = slackErrorCode(error);
		const message =
			error instanceof Error ? error.message : "Couldn't load Slack people.";
		return {
			ok: false,
			error: message,
			code: code === "missing_scope" ? "missing_scope" : undefined,
		};
	}
}
