import { config } from "dotenv";
config({ path: ".env" });

async function main() {
	// Deferred import so dotenv has already populated process.env before
	// lib/shopify/client.ts reads SHOPIFY_SHOP_DOMAIN / SHOPIFY_ACCESS_TOKEN
	// at module load time. Kept inside main() rather than a top-level
	// await, since that requires the script to run as an ES module.
	const { syncOrders } = await import("@/lib/shopify/sync-orders");

	console.log("Starting full Shopify order backfill...");
	const result = await syncOrders({ mode: "full" });
	console.log(
		`Done — ${result.pagesFetched} page(s) fetched, ${result.ordersUpserted} orders upserted into orders_cache.`,
	);
}

main()
	.then(() => process.exit(0))
	.catch((err) => {
		console.error("Backfill failed:", err);
		process.exit(1);
	});
