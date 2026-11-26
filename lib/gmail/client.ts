import { google } from "googleapis";
import type { gmail_v1 } from "googleapis";
import { integrationEnvValue } from "@/lib/integration-env";

const REFRESH_TOKEN_KEY = "GOOGLE_GMAIL_REFRESH_TOKEN";

let cached: { refreshToken: string; client: gmail_v1.Gmail } | null = null;

export function clearGmailClient() {
	cached = null;
}

/** Mailbox client. A token saved in the app wins over the server environment. */
export async function getGmailClient(): Promise<gmail_v1.Gmail> {
	const refreshToken = (await integrationEnvValue(REFRESH_TOKEN_KEY))?.trim();
	const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
	const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
	if (!refreshToken || !clientId || !clientSecret) {
		throw new Error("Missing Gmail credentials");
	}
	if (cached?.refreshToken === refreshToken) return cached.client;

	const oauth2 = new google.auth.OAuth2(clientId, clientSecret);
	oauth2.setCredentials({ refresh_token: refreshToken });
	const client = google.gmail({ version: "v1", auth: oauth2 });
	cached = { refreshToken, client };
	return client;
}
