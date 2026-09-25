import { config } from "dotenv";

config({ path: ".env" });

async function main() {
	const { asc, eq } = await import("drizzle-orm");
	const { db } = await import("@/db");
	const { emails } = await import("@/db/schema");
	const { classifyEmail } = await import("@/lib/triage/classify-email");

	const pending = await db
		.select({
			id: emails.id,
			subject: emails.subject,
			fromEmail: emails.fromEmail,
			ignoreReason: emails.ignoreReason,
		})
		.from(emails)
		.where(eq(emails.classificationStatus, "ignored"))
		.orderBy(asc(emails.receivedAt));

	console.log(`Re-triaging ${pending.length} ignored emails`);

	const counts = { ticket: 0, ignored: 0, review: 0, failed: 0 };

	for (let index = 0; index < pending.length; index++) {
		const row = pending[index];
		const label = `[${index + 1}/${pending.length}]`;
		let lastError: unknown;

		for (let attempt = 1; attempt <= 3; attempt++) {
			try {
				const { email, classification } = await classifyEmail(row.id);
				const status = email.classificationStatus;
				if (status === "linked_to_ticket") counts.ticket++;
				else if (status === "needs_review") counts.review++;
				else counts.ignored++;
				console.log(
					`${label} ${status} was=${row.ignoreReason ?? "none"} from=${row.fromEmail} subject=${JSON.stringify(row.subject ?? "")} ${classification.reasoning}`,
				);
				lastError = undefined;
				break;
			} catch (err) {
				lastError = err;
				const message = err instanceof Error ? err.message : String(err);
				console.error(`${label} attempt ${attempt} failed: ${message}`);
				if (attempt < 3) {
					await new Promise((resolve) => setTimeout(resolve, 15_000 * attempt));
				}
			}
		}

		if (!lastError) continue;

		counts.failed++;
		const [current] = await db
			.select({
				ticketId: emails.ticketId,
				classificationStatus: emails.classificationStatus,
			})
			.from(emails)
			.where(eq(emails.id, row.id))
			.limit(1);

		if (
			current &&
			!current.ticketId &&
			current.classificationStatus !== "linked_to_ticket"
		) {
			await db
				.update(emails)
				.set({
					classificationStatus: "ignored",
					ignoreReason: row.ignoreReason,
					updatedAt: new Date(),
				})
				.where(eq(emails.id, row.id));
		}
	}

	console.log(
		`SUMMARY ticket=${counts.ticket} ignored=${counts.ignored} review=${counts.review} failed=${counts.failed}`,
	);
}

main()
	.then(() => process.exit(0))
	.catch((err) => {
		console.error("Re-triage failed:", err);
		process.exit(1);
	});
