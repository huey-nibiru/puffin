import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { Inter } from "next/font/google";
import "./globals.css";
import { ThemeProvider, themeInitScript } from "@/app/theme-provider";
import { TicketAlertsProvider } from "@/app/ticket-queue/shell/ticket-alerts";
import { auth } from "@/lib/auth";
import { colorThemeForUser } from "@/lib/color-theme-store";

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
			</head>
			<body className="min-h-full flex flex-col bg-background text-foreground">
				<ThemeProvider>
					<TicketAlertsProvider>{children}</TicketAlertsProvider>
				</ThemeProvider>
			</body>
		</html>
	);
}
