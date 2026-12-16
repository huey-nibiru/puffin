import { config } from "dotenv";
import { randomUUID } from "node:crypto";

config({ path: ".env" });

const REASONS = [
	"Shipping",
	"Returns & exchanges",
	"Product question",
	"Order issue",
	"Billing & payments",
	"Subscription",
];
const LABELS = ["VIP", "Urgent", "Wholesale"];
const AGENTS = [
	["analytics-avery@puffin.local", "Avery Chen"],
	["analytics-jordan@puffin.local", "Jordan Blake"],
	["analytics-sam@puffin.local", "Sam Okonkwo"],
	["analytics-riley@puffin.local", "Riley Shah"],
];

function mulberry32(seed: number) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

async function main() {
	const { unscopedQuery } = await import("@/db");
	const { ensureAnalyticsSchema } = await import("@/lib/analytics/ddl");
	const { DEFAULT_SCHEDULE } = await import("@/lib/analytics/business-hours");
	await ensureAnalyticsSchema();

	const workspaces = await unscopedQuery<{ id: string }>(
		`SELECT id FROM workspaces ORDER BY created_at LIMIT 1`,
	);
	const accountId = workspaces[0]?.id;
	if (!accountId) {
		console.error("Create a workspace before seeding analytics.");
		process.exit(1);
	}

	const [admin] = await unscopedQuery<{ id: string }>(
		`SELECT user_id AS id
		 FROM memberships
		 WHERE workspace_id = $1 AND role = 'admin' AND status = 'active'
		 LIMIT 1`,
		[accountId],
	);
	if (!admin) {
		console.error("An active administrator is required before seeding agents.");
		process.exit(1);
	}

	const rand = mulberry32(90);
	const agents: string[] = [];
	for (const [email, name] of AGENTS) {
		const existing = await unscopedQuery<{ id: string }>(
			`SELECT id FROM users WHERE email = $1`,
			[email],
		);
		let userId = existing[0]?.id;
		if (!userId) {
			const inserted = await unscopedQuery<{ id: string }>(
				`INSERT INTO users (email, name, role, status) VALUES ($1, $2, 'agent', 'active') RETURNING id`,
				[email, name],
			);
			userId = inserted[0]?.id;
		}
		if (!userId) continue;
		agents.push(userId);
	}
	const { withUnscopedTransaction } = await import("@/db");
	await withUnscopedTransaction(async (query) => {
		await query(`SELECT set_config('app.user_id', $1, true)`, [admin.id]);
		for (const userId of agents) {
			await query(
				`INSERT INTO memberships (workspace_id, user_id, role, status, approved_at)
				 VALUES ($1, $2, 'agent', 'active', now())
				 ON CONFLICT (workspace_id, user_id) DO NOTHING`,
				[accountId, userId],
			);
		}
	});

	await unscopedQuery(`DELETE FROM csat_ratings WHERE account_id = $1`, [accountId]);
	await unscopedQuery(`DELETE FROM messages WHERE account_id = $1`, [accountId]);
	await unscopedQuery(
		`DELETE FROM conversation_labels WHERE conversation_id IN (SELECT id FROM conversations WHERE account_id = $1)`,
		[accountId],
	);
	await unscopedQuery(`DELETE FROM conversations WHERE account_id = $1`, [accountId]);

	const reasonIds: string[] = [];
	for (const [index, name] of REASONS.entries()) {
		const rows = await unscopedQuery<{ id: string }>(
			`INSERT INTO contact_reasons (account_id, name, position)
			 VALUES ($1, $2, $3)
			 ON CONFLICT (account_id, name) DO UPDATE SET position = EXCLUDED.position
			 RETURNING id`,
			[accountId, name, index],
		);
		if (rows[0]) reasonIds.push(rows[0].id);
	}
	const labelIds: string[] = [];
	for (const name of LABELS) {
		const rows = await unscopedQuery<{ id: string }>(
			`INSERT INTO labels (account_id, name) VALUES ($1, $2)
			 ON CONFLICT (account_id, name) DO UPDATE SET name = EXCLUDED.name
			 RETURNING id`,
			[accountId, name],
		);
		if (rows[0]) labelIds.push(rows[0].id);
	}
	const team = await unscopedQuery<{ id: string }>(
		`INSERT INTO teams (account_id, name)
		 SELECT $1, 'Support'
		 WHERE NOT EXISTS (SELECT 1 FROM teams WHERE account_id = $1 AND name = 'Support')
		 RETURNING id`,
		[accountId],
	);
	const teamId =
		team[0]?.id ??
		(
			await unscopedQuery<{ id: string }>(
				`SELECT id FROM teams WHERE account_id = $1 AND name = 'Support' LIMIT 1`,
				[accountId],
			)
		)[0]?.id;
	if (teamId) {
		for (const userId of agents) {
			await unscopedQuery(
				`INSERT INTO team_members (team_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
				[teamId, userId],
			);
		}
	}
	await unscopedQuery(
		`INSERT INTO business_hours (account_id, timezone, schedule, holidays)
		 VALUES ($1, 'America/New_York', $2::jsonb, '[]'::jsonb)
		 ON CONFLICT (account_id) DO UPDATE SET timezone = EXCLUDED.timezone, schedule = EXCLUDED.schedule`,
		[accountId, JSON.stringify(DEFAULT_SCHEDULE)],
	);

	const now = Date.now();
	let messages = 0;
	let ratings = 0;
	for (let index = 0; index < 500; index += 1) {
		const id = randomUUID();
		const agent = agents[Math.floor(rand() * agents.length)] ?? null;
		const ageDays = Math.floor(rand() * 90);
		const created = new Date(now - ageDays * 86_400_000 - Math.floor(rand() * 10) * 3_600_000);
		const imported = rand() < 0.08;
		const statusRoll = rand();
		const status =
			statusRoll < 0.56 ? "resolved" : statusRoll < 0.78 ? "open" : statusRoll < 0.9 ? "pending" : "snoozed";
		const ai = rand() < 0.4;
		const replyCount = status === "resolved" ? (rand() < 0.38 ? 1 : 1 + Math.floor(rand() * 4)) : rand() < 0.5 ? 0 : 1;
		const resolvedAt =
			status === "resolved" ? new Date(created.getTime() + (4 + rand() * 60) * 3_600_000) : null;
		await unscopedQuery(
			`INSERT INTO conversations (
				id, account_id, inbox_id, assignee_id, status, contact_reason_id, created_at,
				handled_by_ai, imported
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
			[
				id,
				accountId,
				null,
				agent,
				status,
				reasonIds[index % reasonIds.length] ?? null,
				created,
				ai,
				imported,
			],
		);
		await unscopedQuery(
			`INSERT INTO messages (conversation_id, account_id, direction, sender_type, sender_id, is_internal_note, created_at)
			 VALUES ($1,$2,'incoming','customer',NULL,false,$3)`,
			[id, accountId, created],
		);
		messages += 1;
		for (let reply = 0; reply < replyCount; reply += 1) {
			const at = new Date(created.getTime() + (20 + rand() * 600 + reply * 30) * 60_000);
			const human = !ai || reply > 0;
			await unscopedQuery(
				`INSERT INTO messages (conversation_id, account_id, direction, sender_type, sender_id, is_internal_note, created_at)
				 VALUES ($1,$2,'outgoing',$3,$4,false,$5)`,
				[id, accountId, human ? "agent" : "ai", human ? agent : null, at],
			);
			messages += 1;
		}
		if (rand() < 0.25 && labelIds.length) {
			await unscopedQuery(
				`INSERT INTO conversation_labels (conversation_id, label_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
				[id, labelIds[index % labelIds.length]],
			);
		}
		if (status === "resolved" && resolvedAt) {
			await unscopedQuery(`UPDATE conversations SET status = 'resolved', resolved_at = $2 WHERE id = $1`, [
				id,
				resolvedAt,
			]);
			if (rand() < 0.7 && agent) {
				const rating = 1 + Math.floor(rand() * 5);
				await unscopedQuery(
					`INSERT INTO csat_ratings (conversation_id, account_id, agent_id, rating, created_at)
					 VALUES ($1,$2,$3,$4,$5)`,
					[id, accountId, agent, rating, resolvedAt],
				);
				ratings += 1;
			}
		}
	}

	console.log(`Seeded 500 conversations, ${messages} messages, and ${ratings} ratings on ${accountId}.`);
}

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
