import { headers } from "next/headers";
import { scanRecentInbox } from "./poll-inbox";

/**
 * Imports the newest Gmail messages before the inbox is read.
 * A browser refresh is a document request. Client navigations and
 * router.refresh() send `rsc: 1` and keep using mail already stored.
 */
export async function importNewMailOnRefresh(): Promise<void> {
	const requestHeaders = await headers();
	if (requestHeaders.get("rsc") === "1") return;

	try {
		const result = await scanRecentInbox();
		if (result.ingested > 0) {
			console.log(
				`[inbox] imported ${result.ingested} new message(s) on refresh`,
			);
		}
		if (result.errors.length > 0) {
			console.error("[inbox] refresh scan errors:", result.errors);
		}
	} catch (error) {
		console.error("[inbox] refresh scan failed:", error);
	}
}
