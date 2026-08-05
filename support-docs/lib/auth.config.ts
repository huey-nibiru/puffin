import Google from "next-auth/providers/google";
import type { NextAuthConfig } from "next-auth";

/* Edge-safe subset of the Auth.js config. No adapter, no DB — this
   is what middleware imports so it can run without pulling in `pg`.
   The full config in ./auth.ts spreads this in and adds the adapter
   plus DB-touching callbacks (runs in Node). */
export const authConfig = {
  session: { strategy: "jwt" },
  pages: { signIn: "/signin" },
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      authorization: {
        params: {
          scope: "openid email profile",
          access_type: "online",
          prompt: "select_account",
        },
      },
    }),
  ],
  callbacks: {
    // Middleware-safe authorized check. Route rules live here so
    // Auth.js's middleware wrapper can enforce them without a DB hit.
    authorized({ auth, request }) {
      const { pathname } = request.nextUrl;
      const isPublic =
        pathname === "/signin" ||
        pathname === "/no-access" ||
        pathname.startsWith("/api/auth") ||
        pathname.startsWith("/api/cron") ||
        pathname.startsWith("/mockup");
      if (isPublic) return true;
      return !!auth?.user;
    },
  },
} satisfies NextAuthConfig;
