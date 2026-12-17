import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { Inter } from "next/font/google";
import "./globals.css";
import { ThemeProvider, themeInitScript } from "@/app/theme-provider";
import { ShopifyEmbeddedSession } from "@/app/shopify-embedded-session";
import { TicketAlertsProvider } from "@/app/ticket-queue/shell/ticket-alerts";
import { auth } from "@/lib/auth";
import { colorThemeForUser } from "@/lib/color-theme-store";
import { isSignedOut } from "@/lib/workspace";

const inter = Inter({
	subsets: ["latin"],
	variable: "--font-inter",
	display: "swap",
});

export const metadata: Metadata = {
	title: "Puffin",
	description: "Customer support for a Shopify store.",
	icons: {
		icon: "/puffin.jpg",
		apple: "/puffin.jpg",
	},
};

export const viewport: Viewport = {
	width: "device-width",
	initialScale: 1,
	viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
	const signedOut = await isSignedOut();
	const session = await auth();
	const colorTheme = session?.user?.id
		? await colorThemeForUser(session.user.id)
		: "earth";

	return (
		<html
			lang="en"
			data-color-theme={colorTheme}
			suppressHydrationWarning
			className={`${GeistSans.variable} ${GeistMono.variable} ${inter.variable} h-full antialiased`}>
			<head>
				<script
					id="puffin-theme"
					dangerouslySetInnerHTML={{ __html: themeInitScript }}
				/>
				{process.env.SHOPIFY_CLIENT_ID ? (
					<>
						<meta
							name="shopify-api-key"
							content={process.env.SHOPIFY_CLIENT_ID}
						/>
						<script src="https://cdn.shopify.com/shopifycloud/app-bridge.js" />
					</>
				) : null}
			</head>
			<body className="min-h-full flex flex-col bg-background text-foreground">
				<ShopifyEmbeddedSession
					needsShopSession={!signedOut && !session?.hasAccess}
				/>
				<ThemeProvider>
					<TicketAlertsProvider>{children}</TicketAlertsProvider>
				</ThemeProvider>
			</body>
		</html>
	);
}
