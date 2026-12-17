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
				pathname === "/no-access" ||
				pathname === "/support" ||
				pathname.startsWith("/w/") ||
				pathname.startsWith("/api/auth") ||
				pathname.startsWith("/api/cron") ||
				pathname.startsWith("/api/tickets") ||
				pathname.startsWith("/api/shopify");
			if (isPublic) return true;
			if (hasSignedOutCookie(request.headers.get("cookie"))) return false;
			if (auth?.user) return true;
			const token = readWorkspaceTokenFromCookieHeader(
				request.headers.get("cookie"),
			);
			return readSignedWorkspace(token) != null;
		},
	},
} satisfies NextAuthConfig;
