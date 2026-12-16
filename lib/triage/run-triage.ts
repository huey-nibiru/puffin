import { eq } from "drizzle-orm";
import { db } from "@/db";
import { emails } from "@/db/schema";
import {
	backfillCustomerContexts,
	customersRecordedThisRun,
	runWithCustomerContextRecording,
} from "@/lib/customer-context/record";
import { refreshCustomerPortraits } from "@/lib/customer-context/portrait";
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
	reclaimed: number;
}> {
	return runWithCustomerContextRecording(() => runTriageOnce());
}

async function runTriageOnce(): Promise<{
	processed: number;
	failed: number;
	reclaimed: number;
}> {
	const reclaimed = await reclaimStuckProcessing();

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
			await db
				.update(emails)
				.set({
					classificationStatus: "unclassified",
					updatedAt: new Date(),
				})
				.where(eq(emails.id, id));
		}
	}

	try {
		await backfillCustomerContexts();
	} catch (error) {
		console.error("Customer context backfill failed:", error);
	}

	try {
		await refreshCustomerPortraits(customersRecordedThisRun());
	} catch (error) {
		console.error("Customer portrait refresh failed:", error);
	}

	return { processed, failed, reclaimed };
}

async function reclaimStuckProcessing(): Promise<number> {
	const rows = await db
		.update(emails)
		.set({
			classificationStatus: "unclassified",
			updatedAt: new Date(),
		})
		.where(eq(emails.classificationStatus, "processing"))
		.returning({ id: emails.id });
	return rows.length;
}
