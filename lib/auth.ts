import NextAuth from "next-auth";
import { cache } from "react";
import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { authConfig } from "./auth.config";
import { createTtlCache } from "./ttl-cache";
import {
	bindRequestWorkspace,
	issueWorkspaceCookie,
	signedWorkspaceFromCookies,
} from "./workspace";

type Membership = {
	userId: string;
	workspaceId: string;
	role: "admin" | "agent";
	status: string;
	email: string;
	name: string | null;
};

const membershipCache = createTtlCache<Membership[]>(30_000, 100);

const nextAuth = NextAuth({
	...authConfig,
	callbacks: {
		...authConfig.callbacks,

		async signIn({ user, profile }) {
			const email = (profile?.email ?? user.email ?? "").toLowerCase();
			if (!email) return "/no-access";
			if (profile && profile.email_verified === false) return "/no-access";

			const rows = await loadMemberships(email);
			const row = rows[0];
			if (!row) return "/no-access";

			await db
				.update(users)
				.set({
					name: profile?.name ?? user.name ?? undefined,
					googleId: profile?.sub ?? undefined,
					avatarUrl: profile?.picture ?? user.image ?? undefined,
					status: "active",
					lastLoginAt: new Date(),
					updatedAt: new Date(),
				})
				.where(eq(users.id, row.userId));
			await db
				.update(memberships)
				.set({ status: "active", updatedAt: new Date() })
				.where(
					and(
						eq(memberships.userId, row.userId),
						eq(memberships.status, "invited"),
					),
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
});

async function loadMemberships(email: string): Promise<Membership[]> {
	return db
		.select({
			userId: users.id,
			workspaceId: memberships.workspaceId,
			role: memberships.role,
			status: memberships.status,
			email: users.email,
			name: users.name,
		})
		.from(memberships)
		.innerJoin(users, eq(users.id, memberships.userId))
		.where(
			and(
				eq(users.email, email),
				or(eq(memberships.status, "invited"), eq(memberships.status, "active")),
			),
		);
}

const readAuth = cache(nextAuth.auth);

export const handlers = nextAuth.handlers;
export const signIn = nextAuth.signIn;
export const signOut = nextAuth.signOut;
export const auth = cache(async () => {
	const session = await readAuth();
	if (session?.hasAccess && session.activeWorkspaceId && session.user?.id) {
		await bindRequestWorkspace(session.activeWorkspaceId);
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
	await bindRequestWorkspace(shop.workspaceId);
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
