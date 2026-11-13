// One-time script: run the Gmail OAuth consent flow for hello@drinknooly.com
// and print a refresh token for GOOGLE_GMAIL_REFRESH_TOKEN.
//
//   node scripts/get-gmail-refresh-token.mjs
//
// Prereqs:
//   • GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in nooly-cx/.env
//   • The OAuth client must list http://localhost:3000/api/auth/callback/google
//     as an authorized redirect URI. Stop `next dev` first so this script
//     can bind port 3000.

import "dotenv/config";
import http from "node:http";
import { exec } from "node:child_process";
import { google } from "googleapis";

const MAILBOX = "hello@drinknooly.com";
const REDIRECT_URI =
	process.env.GMAIL_OAUTH_REDIRECT_URI ??
	"http://localhost:3000/api/auth/callback/google";
const PORT = Number(process.env.GMAIL_OAUTH_PORT ?? new URL(REDIRECT_URI).port);
const SCOPES = [
	"https://www.googleapis.com/auth/gmail.readonly",
	"https://www.googleapis.com/auth/gmail.modify",
];

const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
	console.error(
		"Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET. Fill them in .env and re-run.",
	);
	process.exit(1);
}

const oauth2 = new google.auth.OAuth2(
	GOOGLE_CLIENT_ID,
	GOOGLE_CLIENT_SECRET,
	REDIRECT_URI,
);

const authUrl = oauth2.generateAuthUrl({
	access_type: "offline",
	prompt: "select_account consent",
	login_hint: MAILBOX,
	scope: SCOPES,
	include_granted_scopes: true,
});

console.log(`\nOpen this URL and sign in as ${MAILBOX}:\n`);
console.log(`${authUrl}\n`);

exec(`open "${authUrl}"`, () => {});

const server = http.createServer(async (req, res) => {
	const callbackPath = new URL(REDIRECT_URI).pathname;
	if (!req.url?.startsWith(callbackPath)) {
		res.writeHead(404);
		res.end("Not found");
		return;
	}

	const url = new URL(req.url, `http://localhost:${PORT}`);
	const code = url.searchParams.get("code");
	const err = url.searchParams.get("error");

	if (err) {
		res.writeHead(400, { "content-type": "text/plain" });
		res.end(`OAuth error: ${err}`);
		console.error(`OAuth error: ${err}`);
		shutdown(1);
		return;
	}

	if (!code) {
		res.writeHead(400, { "content-type": "text/plain" });
		res.end('Missing "code" query parameter.');
		shutdown(1);
		return;
	}

	try {
		const { tokens } = await oauth2.getToken(code);
		oauth2.setCredentials(tokens);

		if (!tokens.refresh_token) {
			const msg =
				"No refresh_token returned. Revoke access at " +
				"https://myaccount.google.com/permissions and try again.";
			res.writeHead(200, { "content-type": "text/plain" });
			res.end(msg);
			console.error(`\n${msg}`);
			shutdown(1);
			return;
		}

		const gmail = google.gmail({ version: "v1", auth: oauth2 });
		const profile = await gmail.users.getProfile({ userId: "me" });

		console.log("\n──────────────────────────────────────────────────");
		console.log("Add this to nooly-cx/.env as GOOGLE_GMAIL_REFRESH_TOKEN:\n");
		console.log(tokens.refresh_token);
		console.log("──────────────────────────────────────────────────\n");
		console.log("Signed in as:", profile.data.emailAddress);

		res.writeHead(200, { "content-type": "text/plain" });
		res.end("Refresh token issued. Check the terminal.");
		shutdown(0);
	} catch (e) {
		res.writeHead(500, { "content-type": "text/plain" });
		res.end("Token exchange failed. Check the terminal.");
		console.error("\nToken exchange failed:", e.message);
		shutdown(1);
	}
});

server.listen(PORT, () => {
	console.log(`Listening on ${REDIRECT_URI} — waiting for OAuth redirect...`);
});

function shutdown(code) {
	server.close(() => process.exit(code));
	setTimeout(() => process.exit(code), 1500).unref();
}
