import { unscopedQuery } from "@/db";
import { genericPlaybook } from "@/lib/workspace";
import { passwordError, verifyPassword, hashPassword } from "@/lib/password";

export function deskCreationEnabled(): boolean {
	return process.env.NODE_ENV !== "production";
}

export type CreatedDesk = {
	userId: string;
	email: string;
	name: string | null;
	workspaceId: string;
	role: "admin";
};

type DeskFailure = { ok: false; error: string };
type DeskSuccess = { ok: true; desk: CreatedDesk };

function storeNameError(name: string): string | null {
	if (!name) return "Name the store.";
	if (name.length > 255) return "That store name is too long.";
	return null;
}

function emailError(email: string): string | null {
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
		return "Enter a valid email address.";
	}
	return null;
}

async function uniqueSlug(raw: string): Promise<string> {
	const base =
		raw
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-|-$/g, "")
			.slice(0, 48) || "store";
	const taken = await unscopedQuery<{ slug: string }>(
		`SELECT slug FROM workspaces WHERE slug = $1 OR slug LIKE $2`,
		[base, `${base}-%`],
	);
	const slugs = new Set(taken.map((row) => row.slug));
	if (!slugs.has(base)) return base;
	for (let n = 2; n < 100; n++) {
		const next = `${base}-${n}`;
		if (!slugs.has(next)) return next;
	}
	return `${base}-${Date.now().toString(36)}`.slice(0, 64);
}

async function insertWorkspace(input: {
	name: string;
	email: string;
}): Promise<{ id: string }> {
	const slug = await uniqueSlug(input.name);
	const rows = await unscopedQuery<{ id: string }>(
		`INSERT INTO workspaces (
			slug, name, support_from_name, support_from_email, ticket_prefix, signature, playbook
		) VALUES ($1, $2, $2, $3, $4, $5, $6)
		RETURNING id`,
		[
			slug,
			input.name,
			input.email,
			slug.slice(0, 32),
			input.name,
			genericPlaybook(input.name, input.name),
		],
	);
	const created = rows[0];
	if (!created) throw new Error("Could not create the desk");
	return created;
}

async function insertAdminMembership(
	workspaceId: string,
	userId: string,
): Promise<void> {
	await unscopedQuery(
		`INSERT INTO memberships (workspace_id, user_id, role, status, approved_at)
		 VALUES ($1, $2, 'admin', 'active', now())`,
		[workspaceId, userId],
	);
}

/** A shop-less desk for the person creating it. Development testing only. */
export async function createDeskAccount(input: {
	storeName: string;
	email: string;
	password: string;
}): Promise<DeskFailure | DeskSuccess> {
	if (!deskCreationEnabled()) {
		return { ok: false, error: "Creating a desk here is only available in development." };
	}
	const name = input.storeName.trim();
	const email = input.email.trim().toLowerCase();
	const invalidName = storeNameError(name);
	if (invalidName) return { ok: false, error: invalidName };
	const invalidEmail = emailError(email);
	if (invalidEmail) return { ok: false, error: invalidEmail };
	const invalidPassword = passwordError(input.password);
	if (invalidPassword) return { ok: false, error: invalidPassword };

	const [existing] = await unscopedQuery<{
		id: string;
		name: string | null;
		passwordHash: string | null;
	}>(
		`SELECT id, name, password_hash AS "passwordHash" FROM users WHERE email = $1 LIMIT 1`,
		[email],
	);

	let userId = existing?.id;
	const personName = existing?.name ?? null;
	if (existing?.passwordHash) {
		const matches = await verifyPassword(input.password, existing.passwordHash);
		if (!matches) {
			return {
				ok: false,
				error: "That email already has a password. Use the one you set.",
			};
		}
	} else if (existing) {
		const passwordHash = await hashPassword(input.password);
		await unscopedQuery(
			`UPDATE users
			 SET password_hash = $2, status = 'active', approved_at = COALESCE(approved_at, now()), updated_at = now()
			 WHERE id = $1`,
			[existing.id, passwordHash],
		);
	} else {
		const passwordHash = await hashPassword(input.password);
		const created = await unscopedQuery<{ id: string }>(
			`INSERT INTO users (email, password_hash, status, approved_at)
			 VALUES ($1, $2, 'active', now())
			 RETURNING id`,
			[email, passwordHash],
		);
		userId = created[0]?.id;
	}
	if (!userId) return { ok: false, error: "Could not save this account." };

	const workspace = await insertWorkspace({ name, email });
	await insertAdminMembership(workspace.id, userId);
	return {
		ok: true,
		desk: {
			userId,
			email,
			name: personName,
			workspaceId: workspace.id,
			role: "admin",
		},
	};
}

/** Another empty store for someone who is already signed in. */
export async function addDeskForUser(input: {
	userId: string;
	email: string;
	name: string | null;
	storeName: string;
}): Promise<DeskFailure | DeskSuccess> {
	if (!deskCreationEnabled()) {
		return { ok: false, error: "Creating a desk here is only available in development." };
	}
	const name = input.storeName.trim();
	const invalidName = storeNameError(name);
	if (invalidName) return { ok: false, error: invalidName };
	const workspace = await insertWorkspace({ name, email: input.email });
	await insertAdminMembership(workspace.id, input.userId);
	return {
		ok: true,
		desk: {
			userId: input.userId,
			email: input.email,
			name: input.name,
			workspaceId: workspace.id,
			role: "admin",
		},
	};
}
