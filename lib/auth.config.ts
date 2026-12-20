import Google from "next-auth/providers/google";
import type { NextAuthConfig } from "next-auth";
import {
	hasSignedOutCookie,
	readSignedWorkspace,
	readWorkspaceTokenFromCookieHeader,
} from "@/lib/shop-session";

export const authConfig = {
	secret: process.env.AUTH_SECRET,
	session: { strategy: "jwt" },
	pages: { signIn: "/login", error: "/login" },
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
		authorized({ auth, request }) {
			const { pathname } = request.nextUrl;
			const isPublicFile = /\.(?:avif|gif|ico|jpe?g|mp3|png|svg|webp)$/i.test(pathname);
			const isPublic =
				isPublicFile ||
				pathname === "/" ||
				pathname === "/login" ||
				pathname === "/signup" ||
				pathname === "/reset" ||
				pathname === "/auth/google" ||
				pathname.startsWith("/auth/shopify-complete/") ||
				pathname === "/auth/open-desk" ||
				pathname === "/no-access" ||
				pathname === "/support" ||
				pathname.startsWith("/w/") ||
				pathname.startsWith("/api/auth") ||
				pathname.startsWith("/api/cron") ||
				pathname.startsWith("/api/tickets") ||
				pathname.startsWith("/api/shopify") ||
				pathname === "/api/gmail/callback";
			if (isPublic) return true;
			// A fresh Auth.js session wins over a leftover signed-out cookie.
			if (auth?.user) return true;
			if (hasSignedOutCookie(request.headers.get("cookie"))) return false;
			const token = readWorkspaceTokenFromCookieHeader(
				request.headers.get("cookie"),
			);
			return readSignedWorkspace(token) != null;
		},
	},
} satisfies NextAuthConfig;
