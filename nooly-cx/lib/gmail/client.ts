import { google } from "googleapis";
import type { gmail_v1 } from "googleapis";

function requireEnv(name: string): string {
	const value = process.env[name];
	if (!value) {
		throw new Error(`Missing required environment variable: ${name}`);
	}
	return value;
}

let cachedClient: gmail_v1.Gmail | null = null;

export function getGmailClient() {
	if (cachedClient) return cachedClient;

	const oauth2 = new google.auth.OAuth2(
		requireEnv("GOOGLE_CLIENT_ID"),
		requireEnv("GOOGLE_CLIENT_SECRET"),
	);
	oauth2.setCredentials({ refresh_token: requireEnv("GOOGLE_GMAIL_REFRESH_TOKEN") });
	cachedClient = google.gmail({ version: "v1", auth: oauth2 });
	return cachedClient;
}
