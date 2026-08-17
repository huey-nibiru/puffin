import { eq } from "drizzle-orm";
import { db } from "@/db";
import { emails } from "@/db/schema";
import { classifyEmail } from "./classify-email";

/**
 * Runs triage over every email still sitting in "unclassified". Meant to be
 * called from your ingestion cron right after new emails are fetched, or
 * on its own schedule if you want ingestion and triage decoupled.
 *
 * Classifies sequentially rather than in parallel to stay well under
 * Anthropic API rate limits and keep this cheap to reason about — revisit
 * with batching/concurrency once volume actually demands it (this is a
 * good candidate for the later optimization pass, not now).
 */
export async function runTriage(): Promise<{
	processed: number;
	failed: number;
}> {
	const pending = await db
		.select({ id: emails.id })
		.from(emails)
		.where(eq(emails.classificationStatus, "unclassified"));

	let processed = 0;
	let failed = 0;

	for (const { id } of pending) {
		try {
			const { classification } = await classifyEmail(id);
			processed++;
			console.log(
				`Triage successful for email ${id}, isSupportRequest:`,
				classification.isSupportRequest,
			);
		} catch (err) {
			failed++;
			console.error(`Triage failed for email ${id}:`, err);
			// Leave classificationStatus as "processing" so it's visible as
			// stuck rather than silently retried forever — surface these in
			// the admin console rather than swallowing the failure.
		}
	}

	return { processed, failed };
}
