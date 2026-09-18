import { config } from "dotenv";
config({ path: ".env" });

async function main() {
	// Deferred import so dotenv has already populated process.env before
	// lib/triage/classify-email.ts reads ANTHROPIC_API_KEY at module load
	// time. Kept inside main() rather than a top-level await.
	const { runTriage } = await import("@/lib/triage/run-triage");

	console.log("Running email triage...");
	const result = await runTriage();
	console.log(
		`Done — ${result.processed} classified, ${result.failed} failed, ${result.reclaimed} reclaimed from processing.`,
	);
}

main()
	.then(() => process.exit(0))
	.catch((err) => {
		console.error("Triage run failed:", err);
		process.exit(1);
	});