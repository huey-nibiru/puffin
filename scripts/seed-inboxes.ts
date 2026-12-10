import { config } from "dotenv";

config({ path: ".env" });

const LABELS = [
	"auto-responder",
	"back-in-stock",
	"cancel-order",
	"damaged-item",
	"discount-code",
	"marketing-sales",
	"order-status",
	"payment-issue",
	"product-question",
	"refund-request",
	"return-exchange",
	"shipping-issue",
	"spam",
	"subscription",
	"wholesale",
];

async function main() {
	const { unscopedQuery } = await import("@/db");
	const { ensureAnalyticsSchema } = await import("@/lib/analytics/ddl");
	await ensureAnalyticsSchema();

	let [account] = await unscopedQuery<{ id: string }>(
		`SELECT id FROM workspaces ORDER BY created_at LIMIT 1`,
	);
	if (!account) {
		[account] = await unscopedQuery<{ id: string }>(
			`INSERT INTO workspaces (
				slug, name, support_from_name, support_from_email, ticket_prefix, signature
			 ) VALUES (
				'nibiru-studio', 'nibiru-studio', 'nibiru-studio', 'yousefmacer@gmail.com', 'nib', ''
			 )
			 RETURNING id`,
		);
	}
	if (!account) throw new Error("Could not find or create an account");

	await unscopedQuery(
		`INSERT INTO stores (account_id, name, domain)
		 VALUES ($1, 'nibiru-studio', 'nibiru-studio.myshopify.com')
		 ON CONFLICT (account_id, domain) DO UPDATE SET name = EXCLUDED.name`,
		[account.id],
	);

	for (const name of LABELS) {
		await unscopedQuery(
			`INSERT INTO labels (account_id, name) VALUES ($1, $2)
			 ON CONFLICT (account_id, name) DO NOTHING`,
			[account.id, name],
		);
	}

	let [admin] = await unscopedQuery<{ id: string }>(
		`SELECT u.id
		 FROM memberships m
		 JOIN users u ON u.id = m.user_id
		 WHERE m.workspace_id = $1 AND m.role = 'admin'
		 ORDER BY m.approved_at NULLS LAST
		 LIMIT 1`,
		[account.id],
	);
	if (!admin) {
		[admin] = await unscopedQuery<{ id: string }>(
			`INSERT INTO users (email, name, role, status)
			 VALUES ('yousefmacer@gmail.com', 'Yousef Macer', 'admin', 'active')
			 ON CONFLICT (email) DO UPDATE SET name = COALESCE(users.name, EXCLUDED.name)
			 RETURNING id`,
			[],
		);
		if (admin) {
			await unscopedQuery(
				`INSERT INTO memberships (workspace_id, user_id, role, status, approved_at)
				 VALUES ($1, $2, 'admin', 'active', now())
				 ON CONFLICT (workspace_id, user_id) DO NOTHING`,
				[account.id, admin.id],
			);
		}
	}

	const [store] = await unscopedQuery<{ id: string }>(
		`SELECT id FROM stores WHERE account_id = $1 AND domain = 'nibiru-studio.myshopify.com'`,
		[account.id],
	);
	const [inbox] = await unscopedQuery<{ id: string }>(
		`INSERT INTO inboxes (
			account_id, name, channel_type, email_address, status, store_id,
			sender_name_type, agent_signatures_enabled, ai_signature_enabled
		 ) VALUES ($1, 'yousefmacer inbox', 'email', 'yousefmacer@gmail.com', 'connected', $2, 'friendly', true, true)
		 ON CONFLICT (account_id, name) DO UPDATE SET
		   email_address = EXCLUDED.email_address,
		   status = 'connected',
		   store_id = COALESCE(inboxes.store_id, EXCLUDED.store_id)
		 RETURNING id`,
		[account.id, store?.id ?? null],
	);
	if (inbox && admin) {
		await unscopedQuery(
			`INSERT INTO inbox_members (inbox_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
			[inbox.id, admin.id],
		);
	}
	console.log(`Seeded inboxes for account ${account.id}`);
}

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
