import { google } from "googleapis";

function requireEnv(name: string): string {
	const value = process.env[name];
	if (!value) {
		throw new Error(`Missing required environment variable: ${name}`);
	}
	return value;
}

export function getGmailClient() {
	const clientId = requireEnv("GOOGLE_CLIENT_ID");
	const clientSecret = requireEnv("GOOGLE_CLIENT_SECRET");
	const refreshToken = requireEnv("GOOGLE_GMAIL_REFRESH_TOKEN");

	const oauth2 = new google.auth.OAuth2(clientId, clientSecret);
	oauth2.setCredentials({ refresh_token: refreshToken });

	return google.gmail({ version: "v1", auth: oauth2 });
}
