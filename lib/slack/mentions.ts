import type { SlackUser } from "./client";

const MENTION_PATTERN = /(^|[\s([{])@([a-z0-9][a-z0-9._-]{0,40})/gi;

/** Turn `@handle` into a Slack mention, escaping the rest for mrkdwn. */
export function slackNoteMrkdwn(note: string, users: SlackUser[]): string {
	return walkMentions(note, users, escapeMrkdwn);
}

/** Same mentions, left unescaped for the notification fallback. */
export function slackNoteFallback(note: string, users: SlackUser[]): string {
	return walkMentions(note, users, (text) => text);
}

function walkMentions(
	note: string,
	users: SlackUser[],
	formatText: (text: string) => string,
): string {
	const byHandle = new Map<string, string>();
	for (const user of users) {
		if (!/^[UW][A-Z0-9]+$/i.test(user.id)) continue;
		byHandle.set(user.handle.toLowerCase(), user.id);
	}

	let result = "";
	let last = 0;
	for (const match of note.matchAll(MENTION_PATTERN)) {
		const handle = match[2] ?? "";
		const userId = byHandle.get(handle.toLowerCase());
		if (!userId) continue;
		const lead = match[1] ?? "";
		const at = (match.index ?? 0) + lead.length;
		result += formatText(note.slice(last, at));
		result += `<@${userId}>`;
		last = at + handle.length + 1;
	}
	result += formatText(note.slice(last));
	return result;
}

function escapeMrkdwn(value: string): string {
	return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
