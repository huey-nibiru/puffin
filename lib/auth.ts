import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { cookies } from "next/headers";
import { cache } from "react";
import { unscopedQuery } from "@/db";
import {
	readSignedWorkspace,
	shopCookieName,
	workspaceCookieName,
} from "./shop-session";
import { authConfig } from "./auth.config";
import { verifyPassword } from "./password";
import { shopConnectionForWorkspace } from "./store-access";
import { createTtlCache } from "./ttl-cache";
import {
	bindRequestWorkspace,
	clearSignedOut,
	forgetMembershipsForUser,
	isSignedOut,
	issueWorkspaceCookie,
	markSignedOut,
	membershipsForUser,
	signedWorkspaceFromCookies,
} from "./workspace";

class InvalidCredentials extends CredentialsSignin {
	code = "invalid_credentials";
}

class PasswordNotSet extends CredentialsSignin {
	code = "password_not_set";
}

type Membership = {
	userId: string;
	workspaceId: string;
	role: "admin" | "agent";
	status: string;
	email: string;
	name: string | null;
};

const membershipCache = createTtlCache<Membership[]>(5 * 60_000, 100);
const userIdCache = createTtlCache<string | null>(5 * 60_000, 100);

async function userIdForEmail(email: string): Promise<string | null> {
	return userIdCache.get(email, async () => {
		const [account] = await unscopedQuery<{ id: string }>(
			`SELECT id FROM users WHERE email = $1 LIMIT 1`,
			[email],
		);
		return account?.id ?? null;
	});
}

/** Drop the short-lived membership list so the next request sees a new desk. */
export function forgetMemberships(email: string) {
	const key = email.trim().toLowerCase();
	membershipCache.drop(key);
	userIdCache.drop(key);
	forgetMembershipsForUser();
}

const nextAuth = NextAuth({
	...authConfig,
	providers: [
		...authConfig.providers,
		Credentials({
			credentials: {
				email: { label: "Email", type: "email" },
				password: { label: "Password", type: "password" },
			},
			authorize: async (credentials) => {
				const email = String(credentials.email ?? "")
					.trim()
					.toLowerCase();
				const password = String(credentials.password ?? "");
				if (!email || !password) throw new InvalidCredentials();

				const [row] = await unscopedQuery<{
					id: string;
					email: string;
					name: string | null;
					passwordHash: string | null;
				}>(
					`SELECT id, email, name, password_hash AS "passwordHash"
					 FROM users WHERE email = $1 LIMIT 1`,
					[email],
				);

				if (!row?.passwordHash) {
					if (row && (await loadMemberships(email)).length > 0) {
						throw new PasswordNotSet();
					}
					throw new InvalidCredentials();
				}

				const matches = await verifyPassword(password, row.passwordHash);
				if (!matches) throw new InvalidCredentials();
				return { id: row.id, email: row.email, name: row.name };
			},
		}),
	],
	callbacks: {
		...authConfig.callbacks,

		async signIn({ user, profile }) {
			const email = (profile?.email ?? user.email ?? "").toLowerCase();
			if (!email) return "/login?error=no-access";
			if (profile && profile.email_verified === false) return "/login?error=no-access";

			let [account] = await unscopedQuery<{ id: string }>(
				`SELECT id FROM users WHERE email = $1 LIMIT 1`,
				[email],
			);
			if (!account && profile?.email) {
				const created = await unscopedQuery<{ id: string }>(
					`INSERT INTO users (email, name, google_id, avatar_url, role, status, approved_at)
					 VALUES ($1, $2, $3, $4, 'agent', 'active', now())
					 RETURNING id`,
					[
						email,
						profile.name ?? user.name ?? null,
						profile.sub ?? null,
						(profile.picture as string | undefined) ?? user.image ?? null,
					],
				);
				account = created[0];
			}
			if (!account) return "/login?error=no-access";

			await clearSignedOut();
			const row = (await loadMemberships(email))[0];
			if (row) {
				await issueWorkspaceCookie({
					workspaceId: row.workspaceId,
					userId: row.userId,
					email: row.email,
					name: row.name,
					role: row.role,
				});
				await unscopedQuery(
					`UPDATE memberships
					 SET status = 'active', approved_at = COALESCE(approved_at, now()), updated_at = now()
					 WHERE user_id = $1 AND status = 'invited'`,
					[row.userId],
				);
			}

			await unscopedQuery(
				`UPDATE users
				 SET name = COALESCE($2, name),
				     google_id = COALESCE($3, google_id),
				     avatar_url = COALESCE($4, avatar_url),
				     status = 'active',
				     last_login_at = now(),
				     updated_at = now()
				 WHERE id = $1`,
				[
					account.id,
					profile?.name ?? user.name ?? null,
					profile?.sub ?? null,
					(profile?.picture as string | undefined) ?? user.image ?? null,
				],
			);

			return true;
		},

		async jwt({ token, user, profile }) {
			const email = (
				user?.email ??
				profile?.email ??
				token.email ??
				""
			).toLowerCase();
			if (!email) return token;

			const accountId = await userIdForEmail(email);
			const account = accountId ? { id: accountId } : null;
			const rows = account
				? await membershipCache.get(email, () => loadMemberships(email), {
						bust: Boolean(user || profile),
					})
				: [];
			const signed = await signedWorkspaceFromCookies();
			const preferred =
				signed && signed.email === email
					? signed.workspaceId
					: token.activeWorkspaceId;
			const row =
				rows.find((membership) => membership.workspaceId === preferred) ??
				rows[0] ??
				null;

			token.sub = row?.userId ?? account?.id ?? token.sub;
			token.email = email;
			token.role = row?.role ?? null;
			token.hasAccess = Boolean(account);
			token.activeWorkspaceId = row?.workspaceId ?? null;
			token.shopConnected = Boolean(row);
			return token;
		},

		async session({ session, token }) {
			session.user.id = (token.sub as string) ?? session.user.id;
			session.user.email = (token.email as string) ?? session.user.email;
			session.role = (token.role as "admin" | "agent" | null) ?? null;
			session.hasAccess = token.hasAccess === true;
			session.shopConnected = token.shopConnected === true;
			session.activeWorkspaceId =
				(token.activeWorkspaceId as string | null) ?? null;
			return session;
		},
	},
	events: {
		async signOut() {
			await markSignedOut();
		},
	},
});

async function loadMemberships(email: string): Promise<Membership[]> {
	return unscopedQuery<Membership>(
		`SELECT u.id AS "userId",
		        m.workspace_id AS "workspaceId",
		        m.role,
		        m.status,
		        u.email,
		        u.name
		 FROM memberships m
		 INNER JOIN users u ON u.id = m.user_id
		 WHERE u.email = $1 AND m.status IN ('invited', 'active')`,
		[email],
	);
}

const readAuth = cache(nextAuth.auth);

export const handlers = nextAuth.handlers;
export const signIn = nextAuth.signIn;
export const signOut = nextAuth.signOut;
function missingWorkspace(error: unknown): boolean {
	return error instanceof Error && error.message === "Workspace not found";
}

/** The signed-in desk was deleted. Open another one, or drop access. */
async function sessionAfterMissingWorkspace<T extends {
	user?: { id?: string; email?: string | null; name?: string | null };
	expires?: string;
}>(session: T) {
	const userId = session.user?.id;
	if (session.user?.email) forgetMemberships(session.user.email);
	const live = userId ? await membershipsForUser(userId) : [];
	let deskId: string | null = null;
	try {
		const jar = await cookies();
		const shop = readSignedWorkspace(jar.get(shopCookieName())?.value);
		const desk = readSignedWorkspace(jar.get(workspaceCookieName())?.value);
		if (shop && !live.some((item) => item.workspaceId === shop.workspaceId)) {
			jar.delete(shopCookieName());
		}
		if (desk && live.some((item) => item.workspaceId === desk.workspaceId)) {
			deskId = desk.workspaceId;
		} else if (desk) {
			jar.delete(workspaceCookieName());
		}
	} catch {
		// Rendering can refuse cookie writes. The next desk is chosen from the database.
	}
	const next = live.find((item) => item.workspaceId === deskId) ?? live[0] ?? null;
	if (!next || !userId) {
		return {
			...session,
			role: null,
			hasAccess: true,
			shopConnected: false,
			activeWorkspaceId: null,
		};
	}
	await bindRequestWorkspace(next.workspaceId, userId);
	await issueWorkspaceCookie({
		workspaceId: next.workspaceId,
		userId,
		email: session.user?.email ?? "",
		name: session.user?.name ?? null,
		role: next.role,
	}).catch(() => {});
	return {
		...session,
		role: next.role,
		hasAccess: true,
		shopConnected: await shopConnectionForWorkspace(next.workspaceId),
		activeWorkspaceId: next.workspaceId,
	};
}

function browsing<T extends {
	role?: "admin" | "agent" | null;
	hasAccess?: boolean;
	shopConnected?: boolean;
	activeWorkspaceId?: string | null;
}>(session: T) {
	return {
		...session,
		role: null,
		hasAccess: true,
		shopConnected: false,
		activeWorkspaceId: null,
	};
}

async function bindLiveDesk(
	workspaceId: string,
	userId: string,
	email: string,
	name: string | null,
	role: "admin" | "agent",
) {
	await bindRequestWorkspace(workspaceId, userId);
	const signed = await signedWorkspaceFromCookies();
	if (
		signed &&
		signed.workspaceId === workspaceId &&
		signed.userId === userId &&
		signed.role === role
	) {
		return;
	}
	await issueWorkspaceCookie({
		workspaceId,
		userId,
		email,
		name,
		role,
	}).catch(() => {
		// Rendering can refuse cookie writes. The request is already bound.
	});
}

export const auth = cache(async () => {
	const session = await readAuth();
	if (await isSignedOut()) {
		if (!session?.user) return null;
		await clearSignedOut().catch(() => {});
	}
	if (session?.user?.email) {
		const email = session.user.email.trim().toLowerCase();
		const accountId = await userIdForEmail(email);
		// The account was removed. Drop the leftover session so login can start again.
		if (!accountId) return null;
	}
	if (session?.user?.id) {
		const live = await membershipsForUser(session.user.id);
		const signed = await signedWorkspaceFromCookies();
		const preferred =
			signed && signed.userId === session.user.id
				? signed.workspaceId
				: session.activeWorkspaceId;
		const member =
			live.find((item) => item.workspaceId === preferred) ?? live[0] ?? null;
		if (member) {
			try {
				await bindLiveDesk(
					member.workspaceId,
					session.user.id,
					session.user.email ?? "",
					session.user.name ?? null,
					member.role,
				);
			} catch (error) {
				if (!missingWorkspace(error)) throw error;
				return sessionAfterMissingWorkspace(session);
			}
			return {
				...session,
				role: member.role,
				hasAccess: true,
				shopConnected: await shopConnectionForWorkspace(member.workspaceId),
				activeWorkspaceId: member.workspaceId,
			};
		}
		if (session.user.email) forgetMemberships(session.user.email);
		return browsing(session);
	}
	const shop = await signedWorkspaceFromCookies();
	if (!shop) return session;
	const live = await membershipsForUser(shop.userId);
	const member = live.find((item) => item.workspaceId === shop.workspaceId) ?? null;
	if (!member) return session ?? null;
	try {
		await bindRequestWorkspace(shop.workspaceId, shop.userId);
	} catch (error) {
		if (!missingWorkspace(error)) throw error;
		return session ?? null;
	}
	return {
		user: {
			id: shop.userId,
			email: shop.email,
			name: shop.name ?? undefined,
		},
		role: member.role,
		hasAccess: true,
		shopConnected: await shopConnectionForWorkspace(shop.workspaceId),
		activeWorkspaceId: shop.workspaceId,
		expires: new Date(shop.exp * 1000).toISOString(),
	};
});
