export type SlackChannel = {
	id: string;
	name: string;
	isPrivate: boolean;
};

export type SlackUser = {
	id: string;
	handle: string;
	displayName: string;
};

type SlackApiResponse = {
	ok?: boolean;
	error?: string;
	needed?: string;
	channels?: SlackConversation[];
	members?: SlackMember[];
	response_metadata?: { next_cursor?: string };
	ts?: string;
};

type SlackConversation = {
	id?: string;
	name?: string;
	is_channel?: boolean;
	is_group?: boolean;
	is_private?: boolean;
	is_archived?: boolean;
	is_im?: boolean;
	is_mpim?: boolean;
};

type SlackMember = {
	id?: string;
	name?: string;
	deleted?: boolean;
	is_bot?: boolean;
	is_app_user?: boolean;
	real_name?: string;
	profile?: {
		display_name?: string;
		real_name?: string;
	};
};

const CHANNEL_PAGE_SIZE = 200;
const MAX_PAGES = 10;
const CHANNEL_CACHE_MS = 60_000;

const USER_CACHE_MS = 5 * 60_000;

let channelCache: { at: number; token: string; channels: SlackChannel[] } | null =
	null;
let userCache: { at: number; token: string; users: SlackUser[] } | null = null;

export async function slackAuthIdentity(
	token: string,
): Promise<{ team: string | null; teamId: string | null } | null> {
	const response = await fetch("https://slack.com/api/auth.test", {
		method: "POST",
		headers: { Authorization: `Bearer ${token}` },
	});
	const payload = (await response.json()) as SlackApiResponse & {
		team?: string;
		team_id?: string;
	};
	if (!response.ok || !payload.ok) return null;
	return {
		team: payload.team?.trim() || null,
		teamId: payload.team_id?.trim() || null,
	};
}

export async function listSlackChannelsForToken(
	token: string,
): Promise<SlackChannel[]> {
	if (
		channelCache &&
		channelCache.token === token &&
		Date.now() - channelCache.at < CHANNEL_CACHE_MS
	) {
		return channelCache.channels;
	}
	const channels: SlackChannel[] = [];
	let cursor = "";

	for (let page = 0; page < MAX_PAGES; page += 1) {
		const params = new URLSearchParams({
			exclude_archived: "true",
			limit: String(CHANNEL_PAGE_SIZE),
			types: "public_channel,private_channel",
		});
		if (cursor) params.set("cursor", cursor);

		const payload = await slackApi("conversations.list", token, params);
		for (const row of payload.channels ?? []) {
			if (!row.id || !row.name) continue;
			if (row.is_archived || row.is_im || row.is_mpim) continue;
			channels.push({
				id: row.id,
				name: row.name,
				isPrivate: Boolean(row.is_private || row.is_group),
			});
		}

		const next = payload.response_metadata?.next_cursor?.trim() ?? "";
		if (!next) break;
		cursor = next;
	}

	channels.sort((left, right) =>
		left.name.localeCompare(right.name, undefined, { sensitivity: "base" }),
	);
	channelCache = { at: Date.now(), token, channels };
	return channels;
}

export async function listSlackUsersForToken(token: string): Promise<SlackUser[]> {
	if (
		userCache &&
		userCache.token === token &&
		Date.now() - userCache.at < USER_CACHE_MS
	) {
		return userCache.users;
	}
	const users: SlackUser[] = [];
	const seen = new Set<string>();
	let cursor = "";

	for (let page = 0; page < MAX_PAGES; page += 1) {
		const params = new URLSearchParams({ limit: String(CHANNEL_PAGE_SIZE) });
		if (cursor) params.set("cursor", cursor);

		const payload = await slackApi("users.list", token, params);
		for (const row of payload.members ?? []) {
			const user = toSlackUser(row);
			if (!user || seen.has(user.id)) continue;
			seen.add(user.id);
			users.push(user);
		}

		const next = payload.response_metadata?.next_cursor?.trim() ?? "";
		if (!next) break;
		cursor = next;
	}

	users.sort((left, right) =>
		left.displayName.localeCompare(right.displayName, undefined, {
			sensitivity: "base",
		}),
	);
	userCache = { at: Date.now(), token, users };
	return users;
}

export function slackErrorCode(error: unknown): string | null {
	return error instanceof SlackRequestError ? error.code : null;
}

export async function postChannelMessage(options: {
	token: string;
	channelId: string;
	text: string;
	blocks: Record<string, unknown>[];
}): Promise<void> {
	const params = new URLSearchParams({
		channel: options.channelId,
		text: options.text,
		blocks: JSON.stringify(options.blocks),
		unfurl_links: "false",
		unfurl_media: "false",
	});
	try {
		await slackApi("chat.postMessage", options.token, params);
	} catch (error) {
		if (!(error instanceof SlackRequestError) || error.code !== "not_in_channel") {
			throw error;
		}
		await slackApi(
			"conversations.join",
			options.token,
			new URLSearchParams({ channel: options.channelId }),
		);
		await slackApi("chat.postMessage", options.token, params);
	}
}

async function slackApi(
	method: string,
	token: string,
	params: URLSearchParams,
): Promise<SlackApiResponse> {
	const response = await fetch(`https://slack.com/api/${method}`, {
		method: "POST",
		headers: {
			Authorization: `Bearer ${token}`,
			"Content-Type": "application/x-www-form-urlencoded; charset=utf-8",
		},
		body: params,
	});
	const payload = (await response.json()) as SlackApiResponse;
	if (!response.ok || !payload.ok) {
		const code = payload.error ?? "unknown";
		throw new SlackRequestError(slackApiError(payload), code);
	}
	return payload;
}

class SlackRequestError extends Error {
	code: string;

	constructor(message: string, code: string) {
		super(message);
		this.name = "SlackRequestError";
		this.code = code;
	}
}

function toSlackUser(row: SlackMember): SlackUser | null {
	const id = row.id?.trim() ?? "";
	const handle = row.name?.trim() ?? "";
	if (!/^[UW][A-Z0-9]+$/i.test(id) || !handle) return null;
	if (row.deleted || row.is_bot || row.is_app_user || id === "USLACKBOT") return null;
	const displayName =
		row.profile?.display_name?.trim() ||
		row.profile?.real_name?.trim() ||
		row.real_name?.trim() ||
		handle;
	return { id, handle, displayName };
}

function slackApiError(payload: SlackApiResponse): string {
	const code = payload.error;
	if (code === "channel_not_found") {
		return "That Slack channel wasn't found. Sign in with Slack and try again.";
	}
	if (
		code === "invalid_auth" ||
		code === "not_authed" ||
		code === "token_revoked" ||
		code === "token_expired"
	) {
		return "Slack rejected this sign-in. Sign in with Slack again.";
	}
	if (code === "missing_scope") {
		const needed = payload.needed?.trim();
		if (needed === "users:read") {
			return "The Slack bot needs the users:read permission. Add that scope in Slack, reinstall the app, and update the bot token in Settings.";
		}
		return needed
			? `Slack needs the ${needed} permission. Sign in with Slack again.`
			: "Slack is missing a required permission. Sign in with Slack again.";
	}
	if (code === "not_in_channel") {
		return "Join that Slack channel, then try again.";
	}
	if (code === "is_archived") {
		return "That Slack channel is archived.";
	}
	if (code) return `Slack error: ${code}`;
	return "Couldn't reach Slack.";
}
