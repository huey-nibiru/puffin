import { google } from "googleapis";
import { formatMailbox } from "@/lib/gmail/send-reply";

const FROM = { name: "Puffin", email: "hello@drinknooly.com" };

/** Mail from the Puffin mailbox, before a store inbox exists. */
export async function sendPlatformEmail(options: {
	toEmail: string;
	subject: string;
	bodyText: string;
}): Promise<void> {
	const refreshToken = process.env.GOOGLE_GMAIL_REFRESH_TOKEN?.trim();
	const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
	const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
	if (!refreshToken || !clientId || !clientSecret) {
		throw new Error("Missing Gmail credentials");
	}

	const oauth2 = new google.auth.OAuth2(clientId, clientSecret);
	oauth2.setCredentials({ refresh_token: refreshToken });
	const gmail = google.gmail({ version: "v1", auth: oauth2 });
	const raw = Buffer.from(
		[
			`From: ${formatMailbox(FROM.email, FROM.name)}`,
			`To: ${formatMailbox(options.toEmail)}`,
			`Subject: ${options.subject}`,
			"MIME-Version: 1.0",
			"Content-Type: text/plain; charset=utf-8",
			"",
			options.bodyText,
		].join("\r\n"),
		"utf8",
	)
		.toString("base64")
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");

	await gmail.users.messages.send({
		userId: "me",
		requestBody: { raw },
	});
}
