import NextAuth from "next-auth";
import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { authConfig } from "./auth.config";

export const { handlers, signIn, signOut, auth } = NextAuth({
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

			const [row] = await db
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
