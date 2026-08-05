import NextAuth from "next-auth";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "./db";
import { authConfig } from "./auth.config";
import {
  accounts,
  memberships,
  pendingInvites,
  sessions,
  users,
  verificationTokens,
} from "./schema";

/* Full Auth.js instance — Node runtime. Extends the Edge-safe config
   in ./auth.config.ts with the Drizzle adapter and DB-touching
   callbacks. Middleware never imports this file. */
export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  adapter: DrizzleAdapter(db, {
    usersTable: users,
    accountsTable: accounts,
    sessionsTable: sessions,
    verificationTokensTable: verificationTokens,
  }),
  callbacks: {
    ...authConfig.callbacks,

    async signIn({ user, profile }) {
      const email = (profile?.email ?? user.email ?? "").toLowerCase();
      if (!email) return "/signin?error=auth";
      if (profile && profile.email_verified === false) return "/signin?error=auth";

      // Active membership? Sign-in allowed.
      const membershipRow = await db
        .select({ userId: memberships.userId, revokedAt: memberships.revokedAt })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(eq(users.email, email))
        .limit(1);

      if (membershipRow.length) {
        if (membershipRow[0].revokedAt) return "/signin?error=revoked";
        return true;
      }

      // Pending invite? Allow — the event hook below promotes it to a
      // real membership once Auth.js has minted the user row.
      const invite = await db
        .select()
        .from(pendingInvites)
        .where(eq(pendingInvites.email, email))
        .limit(1);
      if (invite.length) return true;

      // Signed in, no invite. Kick to /no-access rather than /signin —
      // the message there tells them which Google account they used.
      return "/no-access";
    },

    /* With JWT sessions the token is the single source of truth for
       middleware. Look up membership + revocation status on every
       token refresh so a revoked user loses access on their next
       request, not at token expiry. Runs in Node, so DB access is fine. */
    async jwt({ token, user }) {
      const userId = (user?.id as string | undefined) ?? (token.sub as string | undefined);
      if (!userId) return token;

      const rows = await db
        .select({
          tenantId: memberships.tenantId,
          role: memberships.role,
          approvalLimitCents: memberships.approvalLimitCents,
          revokedAt: memberships.revokedAt,
        })
        .from(memberships)
        .where(eq(memberships.userId, userId))
        .limit(1);

      const active = rows.find((r) => !r.revokedAt);
      token.sub = userId;
      token.tenantId = active?.tenantId ?? null;
      token.role = (active?.role as "owner" | "agent" | null) ?? null;
      token.approvalLimitCents = active?.approvalLimitCents ?? null;
      return token;
    },

    async session({ session, token }) {
      session.user.id = (token.sub as string) ?? session.user.id;
      session.tenantId = (token.tenantId as string | null) ?? null;
      session.role = (token.role as "owner" | "agent" | null) ?? null;
      session.approvalLimitCents = (token.approvalLimitCents as number | null) ?? null;
      return session;
    },
  },
  events: {
    async createUser({ user }) {
      // First time this email signs in. If there's a pending invite,
      // promote it to a real membership row now that we have the user id.
      const email = user.email?.toLowerCase();
      if (!email || !user.id) return;
      const invite = await db
        .select()
        .from(pendingInvites)
        .where(eq(pendingInvites.email, email))
        .limit(1);
      if (!invite.length) return;
      const i = invite[0];
      await db.insert(memberships).values({
        userId: user.id,
        tenantId: i.tenantId,
        role: i.role,
        approvalLimitCents: i.approvalLimitCents,
        invitedBy: i.invitedBy,
        invitedAt: i.invitedAt,
        acceptedAt: new Date(),
      });
      await db.delete(pendingInvites).where(eq(pendingInvites.email, email));
    },
  },
});

/* Revocation helper: setting revoked_at kills future sign-ins via the
   signIn callback above. To boot an active session immediately, delete
   the sessions row(s) too. Call this from your admin flow. */
export async function revokeMembership(userId: string, tenantId: string) {
  await db
    .update(memberships)
    .set({ revokedAt: new Date() })
    .where(and(eq(memberships.userId, userId), eq(memberships.tenantId, tenantId), isNull(memberships.revokedAt)));
  await db.delete(sessions).where(eq(sessions.userId, userId));
}
