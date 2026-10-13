import { headers } from "next/headers";

/** Absolute `/main?ticket=` URL for email and Slack shares. */
export async function ticketQueueUrl(ticketId: string): Promise<string | null> {
	const envUrl =
		process.env.AUTH_URL?.trim() || process.env.NEXTAUTH_URL?.trim();
	if (envUrl) {
		return `${envUrl.replace(/\/$/, "")}/main?ticket=${ticketId}`;
	}
	const vercelHost =
		process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
		process.env.VERCEL_URL?.trim();
	if (vercelHost) {
		const host = vercelHost.replace(/^https?:\/\//, "");
		return `https://${host}/main?ticket=${ticketId}`;
	}
	try {
		const requestHeaders = await headers();
		const host =
			requestHeaders.get("x-forwarded-host") || requestHeaders.get("host");
		const proto = requestHeaders.get("x-forwarded-proto") || "http";
		if (host) return `${proto}://${host}/main?ticket=${ticketId}`;
	} catch {
		// Server action without a request origin — omit the link.
	}
	return null;
}
