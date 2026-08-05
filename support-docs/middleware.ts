import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";

/* Middleware uses the Edge-safe subset of the Auth.js config only
   (no adapter, no DB). Route access rules live in `authorized` inside
   auth.config.ts. Non-authorized requests to protected routes are
   redirected to /signin by Auth.js's built-in behavior.

   The tenantId check happens post-sign-in via the /no-access page
   redirect in the session flow, so it doesn't need a DB hit here. */
export const { auth: middleware } = NextAuth(authConfig);

export default middleware;

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
