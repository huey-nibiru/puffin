import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import "./globals.css";
import { ThemeProvider, themeInitScript } from "@/app/theme-provider";
import { ShopifyEmbeddedSession } from "@/app/shopify-embedded-session";
import { TicketAlertsProvider } from "@/app/ticket-queue/shell/ticket-alerts";

export const metadata: Metadata = {
	title: "Support desk",
	description: "Customer support for a Shopify store.",
};

export const viewport: Viewport = {
	width: "device-width",
	initialScale: 1,
	viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
	return (
		<html
			lang="en"
			suppressHydrationWarning
			className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}>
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
						<script src="https://cdn.shopify.com/shopifycloud/app-bridge.js" async />
					</>
				) : null}
			</head>
			<body className="min-h-full flex flex-col bg-background text-foreground">
				<ShopifyEmbeddedSession />
				<ThemeProvider>
					<TicketAlertsProvider>{children}</TicketAlertsProvider>
				</ThemeProvider>
			</body>
		</html>
	);
}
