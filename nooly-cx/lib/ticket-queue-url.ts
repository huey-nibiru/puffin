import { headers } from "next/headers";

const PUBLIC_APP_ORIGIN = "https://nooly-cx.vercel.app";

/** Absolute `/main?ticket=` URL for email and Slack shares. */
export async function ticketQueueUrl(ticketId: string): Promise<string | null> {
	const origin = await shareOrigin();
	return `${origin}/main?ticket=${ticketId}`;
}

async function shareOrigin(): Promise<string> {
	const envUrl =
		process.env.AUTH_URL?.trim() || process.env.NEXTAUTH_URL?.trim();
	if (envUrl && !isLocalOrigin(envUrl)) {
		return envUrl.replace(/\/$/, "");
	}

	const vercelHost =
		process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
		process.env.VERCEL_URL?.trim();
	if (vercelHost && !isLocalOrigin(vercelHost)) {
		const host = vercelHost.replace(/^https?:\/\//, "").replace(/\/$/, "");
		return `https://${host}`;
	}

	try {
		const requestHeaders = await headers();
		const host =
			requestHeaders.get("x-forwarded-host") || requestHeaders.get("host");
		const proto = requestHeaders.get("x-forwarded-proto") || "http";
		if (host && !isLocalOrigin(host)) return `${proto}://${host}`;
	} catch {
		// Server action without a request origin — use the public app.
	}

	return PUBLIC_APP_ORIGIN;
}

function isLocalOrigin(value: string): boolean {
	const host = value
		.trim()
		.replace(/^https?:\/\//, "")
		.split("/")[0]
		.split(":")[0]
		.toLowerCase();
	return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}
