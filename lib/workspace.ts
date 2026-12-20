import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cookies } from "next/headers";
import { unscopedQuery } from "@/db";
import { CATALOG_SEED } from "@/app/create-order/catalog";
import {
	readSignedWorkspace,
	shopCookieName,
	signWorkspace,
	signedOutCookieName,
	workspaceCookieName,
	type SignedWorkspace,
} from "@/lib/shop-session";
import {
	parseAgentToolConfig,
	type AgentToolConfig,
} from "@/lib/triage/agent-tool";

export type FormBrand = {
	name: string;
	ink: string;
	cream: string;
	accent: string;
};

export type WorkspaceBrand = {
	id: string;
	slug: string;
	name: string;
	supportFromName: string;
	supportFromEmail: string;
	ticketPrefix: string;
	signature: string;
	playbook: string;
	agentTool: AgentToolConfig;
	catalog: unknown;
	formBrand: FormBrand;
	shopifyShopDomain: string | null;
	gmailMailbox: string | null;
	gmailConnected: boolean;
};

type WorkspaceStore = {
	workspaceId: string;
	userId?: string;
	brand?: WorkspaceBrand;
};

type WorkspaceRow = {
	id: string;
	slug: string;
	name: string;
	support_from_name: string;
	support_from_email: string;
	ticket_prefix: string;
	signature: string;
	playbook: string;
	agent_config: unknown;
	catalog: unknown;
	form_brand: unknown;
	shopify_shop_domain: string | null;
	gmail_mailbox: string | null;
	gmail_connected: boolean;
};

const storage = new AsyncLocalStorage<WorkspaceStore>();
const resolving = new AsyncLocalStorage<true>();
const legacyPrepared = new Set<string>();

const PUFFIN_FORM: FormBrand = {
	name: "puffin",
	ink: "#171512",
	cream: "#FAF7EF",
	accent: "#F5D949",
};

const GENERIC_PLAYBOOK = `Write like a person at this store, not a help desk.

Two or three short paragraphs: acknowledge the issue, say what is happening, then what happens next.
Sign with the workspace signature. Do not invent tracking numbers, refunds, or order details.
`;

export function currentBrand(): WorkspaceBrand | null {
	return storage.getStore()?.brand ?? null;
}

export function currentWorkspaceId(): string | null {
	return storage.getStore()?.workspaceId ?? null;
}

export function formatTicketNumber(id: string): string {
	const prefix = currentBrand()?.ticketPrefix || "ticket";
	return `${prefix}-${id.slice(0, 5)}`;
}

export function supportWrotePattern(): RegExp {
	const brand = currentBrand();
	if (!brand?.supportFromEmail) return /^On .+ wrote:\s*$/im;
	const name = escapeRegExp(brand.supportFromName);
	const email = escapeRegExp(brand.supportFromEmail);
	return new RegExp(`^On .+ ${name}\\s*<${email}>\\s*wrote:\\s*$`, "im");
}

export function isStoreAddress(email: string | null | undefined): boolean {
	if (!email) return false;
	const brand = currentBrand();
	const value = email.trim().toLowerCase();
	if (value === "mailer@shopify.com") return true;
	if (brand?.supportFromEmail && value === brand.supportFromEmail.toLowerCase()) {
		return true;
	}
	if (brand?.gmailMailbox && value === brand.gmailMailbox.toLowerCase()) return true;
	return false;
}

export function isStoreDisplayName(name: string | null | undefined): boolean {
	if (!name?.trim()) return true;
	const value = name.trim().toLowerCase();
	if (value === "shopify") return true;
	const brand = currentBrand();
	if (!brand) return false;
	return (
		value === brand.name.toLowerCase() ||
		value === `${brand.name.toLowerCase()} (shopify)` ||
		value === brand.supportFromName.toLowerCase()
	);
}

/** Used by the pool before a query. Cookie only — never calls auth or the pool. */
export async function workspaceIdForQuery(): Promise<string | null> {
	const current = storage.getStore()?.workspaceId;
	if (current) return current;
	if (resolving.getStore()) return null;
	return resolving.run(true, readWorkspaceIdFromCookies);
}

export async function runWithWorkspace<T>(
	workspaceId: string,
	fn: () => Promise<T>,
): Promise<T> {
	const brand = await prepareWorkspace(workspaceId);
	return storage.run({ workspaceId, brand }, fn);
}

export async function bindRequestWorkspace(
	workspaceId: string,
	userId?: string,
): Promise<WorkspaceBrand> {
	const brand = await prepareWorkspace(workspaceId);
	const current = storage.getStore();
	const actorId =
		userId ?? (current?.workspaceId === workspaceId ? current.userId : undefined);
	storage.enterWith({ workspaceId, userId: actorId, brand });
	return brand;
}

/** Signed-in user for the pool. Background work has none, so it cannot grant agent access. */
export async function actorIdForQuery(): Promise<string | null> {
	const current = storage.getStore();
	if (current?.userId) return current.userId;
	if (resolving.getStore()) return null;
	return resolving.run(true, async () => {
		const signed = await signedWorkspaceFromCookies();
		if (!signed) return null;
		if (current?.workspaceId && signed.workspaceId !== current.workspaceId) return null;
		return signed.userId;
	});
}

export async function issueWorkspaceCookie(input: {
	workspaceId: string;
	userId: string;
	email: string;
	name: string | null;
	role: "admin" | "agent";
	shop?: string | null;
}): Promise<string> {
	const token = signWorkspace({
		workspaceId: input.workspaceId,
		userId: input.userId,
		email: input.email,
		name: input.name,
		role: input.role,
		shop: input.shop ?? null,
		exp: Math.floor(Date.now() / 1000) + 60 * 60 * 12,
	});
	const jar = await cookies();
	const options = workspaceCookieOptions();
	jar.set(workspaceCookieName(), token, options);
	if (input.shop) jar.set(shopCookieName(), token, options);
	return token;
}

function workspaceCookieOptions() {
	const secure = process.env.NODE_ENV === "production";
	return {
		httpOnly: true,
		sameSite: "lax" as const,
		secure,
		path: "/",
		maxAge: 60 * 60 * 12,
	};
}

function expirePartitionedCookie(
	jar: Awaited<ReturnType<typeof cookies>>,
	name: string,
) {
	if (process.env.NODE_ENV !== "production") return;
	jar.set(name, "", {
		httpOnly: true,
		sameSite: "none",
		secure: true,
		path: "/",
		maxAge: 0,
		partitioned: true,
	});
}

/** Logout must stick so a leftover desk cookie cannot sign the browser back in. */
export async function markSignedOut(): Promise<void> {
	const jar = await cookies();
	const options = workspaceCookieOptions();
	jar.set(signedOutCookieName(), "1", options);
	const expired = { ...options, maxAge: 0 };
	for (const name of [workspaceCookieName(), shopCookieName()]) {
		jar.set(name, "", expired);
		expirePartitionedCookie(jar, name);
	}
}

export async function clearSignedOut(): Promise<void> {
	const jar = await cookies();
	const base = workspaceCookieOptions();
	const expired = { ...base, maxAge: 0, expires: new Date(0) };
	jar.set(signedOutCookieName(), "", expired);
	expirePartitionedCookie(jar, signedOutCookieName());
}

export async function isSignedOut(): Promise<boolean> {
	try {
		const jar = await cookies();
		return jar.get(signedOutCookieName())?.value === "1";
	} catch {
		return false;
	}
}

export async function workspaceBySlug(slug: string): Promise<WorkspaceBrand | null> {
	const rows = await unscopedQuery<WorkspaceRow>(
		`SELECT ${WORKSPACE_COLUMNS} FROM workspaces WHERE slug = $1 LIMIT 1`,
		[slug],
	);
	return rows[0] ? toBrand(rows[0]) : null;
}

export async function workspaceByShop(shop: string): Promise<WorkspaceBrand | null> {
	const rows = await unscopedQuery<WorkspaceRow>(
		`SELECT ${WORKSPACE_COLUMNS} FROM workspaces WHERE shopify_shop_domain = $1 LIMIT 1`,
		[shop],
	);
	return rows[0] ? toBrand(rows[0]) : null;
}

export async function listGmailWorkspaceIds(): Promise<string[]> {
	const rows = await unscopedQuery<{ id: string }>(
		`SELECT id FROM workspaces WHERE gmail_connected = true ORDER BY slug`,
	);
	if (rows.length > 0) return rows.map((row) => row.id);
	if (!process.env.GOOGLE_GMAIL_REFRESH_TOKEN?.trim()) return [];
	const legacy = await unscopedQuery<{ id: string }>(
		`SELECT id FROM workspaces WHERE slug = 'puffin' LIMIT 1`,
	);
	return legacy[0] ? [legacy[0].id] : [];
}

export async function membershipsForUser(userId: string): Promise<
	Array<{ workspaceId: string; slug: string; name: string; role: "admin" | "agent" }>
> {
	return unscopedQuery(
		`SELECT m.workspace_id AS "workspaceId", w.slug, w.name, m.role
		 FROM memberships m
		 JOIN workspaces w ON w.id = m.workspace_id
		 WHERE m.user_id = $1 AND m.status IN ('invited', 'active')
		 ORDER BY w.name`,
		[userId],
	);
}

const WORKSPACE_COLUMNS = `id, slug, name, support_from_name, support_from_email, ticket_prefix, signature, playbook, agent_config, catalog, form_brand, shopify_shop_domain, gmail_mailbox, gmail_connected`;

async function prepareWorkspace(workspaceId: string): Promise<WorkspaceBrand> {
	const row = await fetchRow(workspaceId);
	const brand = toBrand(row);
	await storage.run({ workspaceId, brand }, () => ensureLegacyDefaults(row));
	return toBrand(await fetchRow(workspaceId));
}

async function fetchRow(workspaceId: string): Promise<WorkspaceRow> {
	const rows = await unscopedQuery<WorkspaceRow>(
		`SELECT ${WORKSPACE_COLUMNS} FROM workspaces WHERE id = $1 LIMIT 1`,
		[workspaceId],
	);
	const row = rows[0];
	if (!row) throw new Error("Workspace not found");
	return row;
}

async function readWorkspaceIdFromCookies(): Promise<string | null> {
	try {
		const jar = await cookies();
		const token =
			readSignedWorkspace(jar.get(shopCookieName())?.value) ??
			readSignedWorkspace(jar.get(workspaceCookieName())?.value);
		return token?.workspaceId ?? null;
	} catch {
		return null;
	}
}

export async function signedWorkspaceFromCookies(): Promise<SignedWorkspace | null> {
	try {
		const jar = await cookies();
		return (
			readSignedWorkspace(jar.get(shopCookieName())?.value) ??
			readSignedWorkspace(jar.get(workspaceCookieName())?.value)
		);
	} catch {
		return null;
	}
}

async function ensureLegacyDefaults(row: WorkspaceRow): Promise<void> {
	if (row.slug !== "puffin" || legacyPrepared.has(row.id)) return;
	const sets: string[] = [];
	const values: unknown[] = [];
	const push = (column: string, value: unknown) => {
		values.push(value);
		sets.push(`${column} = $${values.length}`);
	};
	if (!row.playbook.trim()) push("playbook", readSeedPlaybook());
	if (!row.catalog) push("catalog", JSON.stringify(CATALOG_SEED));
	if (!row.form_brand) push("form_brand", JSON.stringify(PUFFIN_FORM));
	if (!row.shopify_shop_domain && process.env.SHOPIFY_SHOP_DOMAIN?.trim()) {
		push("shopify_shop_domain", process.env.SHOPIFY_SHOP_DOMAIN.trim());
	}
	const { INTEGRATION_ENV_FIELDS } = await import("@/lib/integration-env-fields");
	const { db } = await import("@/db");
	const { integrationEnv } = await import("@/db/schema");
	for (const field of INTEGRATION_ENV_FIELDS) {
		const value = process.env[field.key]?.trim();
		if (!value) continue;
		await db
			.insert(integrationEnv)
			.values({ workspaceId: row.id, key: field.key, value })
			.onConflictDoNothing();
		if (field.key === "GOOGLE_GMAIL_REFRESH_TOKEN" && !row.gmail_connected) {
			push("gmail_connected", true);
		}
	}
	if (sets.length === 0) {
		legacyPrepared.add(row.id);
		return;
	}
	values.push(row.id);
	const assignments = sets.map((assignment, index) => {
		const column = assignment.split(" ")[0];
		if (column === "catalog" || column === "form_brand") {
			return `${column} = $${index + 1}::jsonb`;
		}
		return assignment;
	});
	await unscopedQuery(
		`UPDATE workspaces SET ${assignments.join(", ")}, updated_at = now() WHERE id = $${values.length}`,
		values,
	);
	legacyPrepared.add(row.id);
}

function readSeedPlaybook(): string {
	const dir = join(process.cwd(), "lib/triage");
	for (const name of [
		"puffin-response-playbook.txt",
		"nooly-response-playbook.txt",
	]) {
		try {
			return readFileSync(join(dir, name), "utf8");
		} catch {
			// The other filename is the one on disk.
		}
	}
	return GENERIC_PLAYBOOK;
}

function toBrand(row: WorkspaceRow): WorkspaceBrand {
	return {
		id: row.id,
		slug: row.slug,
		name: row.name,
		supportFromName: row.support_from_name,
		supportFromEmail: row.support_from_email,
		ticketPrefix: row.ticket_prefix,
		signature: row.signature,
		playbook: row.playbook,
		agentTool: parseAgentToolConfig(row.agent_config),
		catalog: row.catalog,
		formBrand: formBrandOf(row),
		shopifyShopDomain: row.shopify_shop_domain,
		gmailMailbox: row.gmail_mailbox,
		gmailConnected: row.gmail_connected,
	};
}

function formBrandOf(row: WorkspaceRow): FormBrand {
	const value = row.form_brand;
	if (value && typeof value === "object") {
		const brand = value as Partial<FormBrand>;
		if (brand.ink && brand.cream && brand.accent) {
			return {
				name: brand.name || row.name,
				ink: brand.ink,
				cream: brand.cream,
				accent: brand.accent,
			};
		}
	}
	return {
		name: row.name,
		ink: "#18181b",
		cream: "#fafafa",
		accent: "#18181b",
	};
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function genericPlaybook(name: string, signature: string): string {
	return GENERIC_PLAYBOOK.replace("this store", name).concat(
		`\nSignature: ${signature}\n`,
	);
}
