import NextAuth from "next-auth";
import { cache } from "react";
import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { authConfig } from "./auth.config";
import { createTtlCache } from "./ttl-cache";

type Membership = {
	id: string;
	role: "admin" | "agent";
	status: string;
};

const membershipCache = createTtlCache<Membership | null>(30_000, 100);

const nextAuth = NextAuth({
	...authConfig,
	callbacks: {
		...authConfig.callbacks,

		async signIn({ user, profile }) {
			const email = (profile?.email ?? user.email ?? "").toLowerCase();
			if (!email) return "/no-access";
			if (profile && profile.email_verified === false) return "/no-access";

			const [row] = await db
				.select({
					id: users.id,
					status: users.status,
				})
				.from(users)
				.where(
					and(
						eq(users.email, email),
						or(eq(users.status, "invited"), eq(users.status, "active")),
					),
				)
				.limit(1);

			if (!row) return "/no-access";

			await db
				.update(users)
				.set({
					name: profile?.name ?? user.name ?? undefined,
					googleId: profile?.sub ?? undefined,
					avatarUrl: profile?.picture ?? user.image ?? undefined,
					status: row.status === "invited" ? "active" : row.status,
					presence: "online",
					presenceSeenAt: new Date(),
					lastLoginAt: new Date(),
					updatedAt: new Date(),
				})
				.where(eq(users.id, row.id));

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

			const row = await membershipCache.get(
				email,
				async () => {
					const [found] = await db
						.select({
							id: users.id,
							role: users.role,
							status: users.status,
						})
						.from(users)
						.where(
							and(
								eq(users.email, email),
								or(eq(users.status, "invited"), eq(users.status, "active")),
							),
						)
						.limit(1);
					return found ?? null;
				},
				{ bust: Boolean(user || profile) },
			);

			token.sub = row?.id ?? token.sub;
			token.email = email;
			token.role = row?.role ?? null;
			token.hasAccess = !!row;
			return token;
		},

		async session({ session, token }) {
			session.user.id = (token.sub as string) ?? session.user.id;
			session.user.email = (token.email as string) ?? session.user.email;
			session.role = (token.role as "admin" | "agent" | null) ?? null;
			session.hasAccess = token.hasAccess === true;
			return session;
		},
	},
});

export const handlers = nextAuth.handlers;
export const signIn = nextAuth.signIn;
export const signOut = nextAuth.signOut;
export const auth = cache(nextAuth.auth);
