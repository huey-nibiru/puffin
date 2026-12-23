import { NextResponse } from "next/server";
import { unscopedQuery } from "@/db";
import { ensureWholesaleSchema } from "@/lib/wholesale/ddl";
import {
	applyCustomerWebhook,
	applyOrderWebhook,
} from "@/lib/wholesale/sync";
import { disconnectShop, isShopDomain, verifyWebhookHmac } from "@/lib/shopify/install";
import { runWithWorkspace } from "@/lib/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CUSTOMER_TOPICS = new Set([
	"customers/create",
	"customers/update",
]);
const ORDER_TOPICS = new Set(["orders/create", "orders/updated"]);

/** Clears the stored token when the merchant uninstalls the app. */
export async function POST(request: Request) {
	const raw = await request.text();
	if (!verifyWebhookHmac(raw, request.headers.get("x-shopify-hmac-sha256"))) {
		return NextResponse.json({ error: "Invalid webhook" }, { status: 401 });
	}
	const topic = request.headers.get("x-shopify-topic");
	const shop = request.headers.get("x-shopify-shop-domain")?.trim().toLowerCase();
	if (topic === "app/uninstalled" && isShopDomain(shop)) {
		await disconnectShop(shop);
		return NextResponse.json({ ok: true });
	}
	if (!shop || !isShopDomain(shop) || !topic) {
		return NextResponse.json({ ok: true });
	}
	if (!CUSTOMER_TOPICS.has(topic) && !ORDER_TOPICS.has(topic)) {
		return NextResponse.json({ ok: true });
	}

	const [workspace] = await unscopedQuery<{ id: string }>(
		`SELECT id FROM workspaces WHERE shopify_shop_domain = $1 LIMIT 1`,
		[shop],
	);
	if (!workspace) return NextResponse.json({ ok: true });

	await ensureWholesaleSchema();
	const webhookId =
		request.headers.get("x-shopify-webhook-id") ||
		`${shop}:${topic}:${raw.length}:${Date.now()}`;
	const inserted = await unscopedQuery<{ id: string }>(
		`INSERT INTO wholesale_webhook_receipts (id, workspace_id, topic)
		 VALUES ($1, $2, $3)
		 ON CONFLICT (id) DO NOTHING
		 RETURNING id`,
		[webhookId, workspace.id, topic],
	);
	if (!inserted.length) return NextResponse.json({ ok: true });

	let payload: Record<string, unknown> = {};
	try {
		payload = JSON.parse(raw) as Record<string, unknown>;
	} catch {
		return NextResponse.json({ ok: true });
	}

	await runWithWorkspace(workspace.id, async () => {
		if (CUSTOMER_TOPICS.has(topic)) {
			await applyCustomerWebhook(payload);
		} else {
			await applyOrderWebhook(payload);
		}
	});
	return NextResponse.json({ ok: true });
}
