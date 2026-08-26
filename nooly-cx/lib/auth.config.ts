import Google from "next-auth/providers/google";
import type { NextAuthConfig } from "next-auth";

export const authConfig = {
	session: { strategy: "jwt" },
	pages: { signIn: "/" },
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
			const isPublic =
				pathname === "/" ||
				pathname === "/no-access" ||
				pathname === "/support" ||
				pathname.startsWith("/api/auth") ||
				pathname.startsWith("/api/cron") ||
				pathname.startsWith("/api/tickets");
			if (isPublic) return true;
			return !!auth?.user;
		},
	},
} satisfies NextAuthConfig;
