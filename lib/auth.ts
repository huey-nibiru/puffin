import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { cookies } from "next/headers";
import { cache } from "react";
import { unscopedQuery } from "@/db";
import { shopCookieName, workspaceCookieName } from "./shop-session";
import { authConfig } from "./auth.config";
import { verifyPassword } from "./password";
import { createTtlCache } from "./ttl-cache";
import {
	bindRequestWorkspace,
	issueWorkspaceCookie,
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

const membershipCache = createTtlCache<Membership[]>(30_000, 100);

/** Drop the short-lived membership list so the next request sees a new desk. */
export function forgetMemberships(email: string) {
	membershipCache.drop(email.trim().toLowerCase());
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

			const rows = await loadMemberships(email);
			const row = rows[0];
			if (!row) return "/login?error=no-access";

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
					row.userId,
					profile?.name ?? user.name ?? null,
					profile?.sub ?? null,
					(profile?.picture as string | undefined) ?? user.image ?? null,
				],
			);
			await unscopedQuery(
				`UPDATE memberships
				 SET status = 'active', approved_at = COALESCE(approved_at, now()), updated_at = now()
				 WHERE user_id = $1 AND status = 'invited'`,
				[row.userId],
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

			const rows = await membershipCache.get(email, () => loadMemberships(email), {
				bust: Boolean(user || profile),
			});
			const signed = await signedWorkspaceFromCookies();
			const preferred =
				signed && signed.email === email
					? signed.workspaceId
					: token.activeWorkspaceId;
			const row =
				rows.find((membership) => membership.workspaceId === preferred) ??
				rows[0] ??
				null;

			token.sub = row?.userId ?? token.sub;
			token.email = email;
			token.role = row?.role ?? null;
			token.hasAccess = !!row;
			token.activeWorkspaceId = row?.workspaceId ?? null;
			return token;
		},

		async session({ session, token }) {
			session.user.id = (token.sub as string) ?? session.user.id;
			session.user.email = (token.email as string) ?? session.user.email;
			session.role = (token.role as "admin" | "agent" | null) ?? null;
			session.hasAccess = token.hasAccess === true;
			session.activeWorkspaceId =
				(token.activeWorkspaceId as string | null) ?? null;
			return session;
		},
	},
	events: {
		async signOut() {
			const jar = await cookies();
			jar.delete(workspaceCookieName());
			jar.delete(shopCookieName());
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
export const auth = cache(async () => {
	const session = await readAuth();
	if (session?.hasAccess && session.activeWorkspaceId && session.user?.id) {
		await bindRequestWorkspace(session.activeWorkspaceId, session.user.id);
		await issueWorkspaceCookie({
			workspaceId: session.activeWorkspaceId,
			userId: session.user.id,
			email: session.user.email ?? "",
			name: session.user.name ?? null,
			role: session.role === "admin" ? "admin" : "agent",
		}).catch(() => {
			// Rendering can refuse cookie writes. The request is already bound.
		});
		return session;
	}
	const shop = await signedWorkspaceFromCookies();
	if (!shop) return session;
	await bindRequestWorkspace(shop.workspaceId, shop.userId);
	return {
		user: {
			id: shop.userId,
			email: shop.email,
			name: shop.name ?? undefined,
		},
		role: shop.role,
		hasAccess: true,
		activeWorkspaceId: shop.workspaceId,
		expires: new Date(shop.exp * 1000).toISOString(),
	};
});
