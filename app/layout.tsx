import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import "./globals.css";
import { ThemeProvider, themeInitScript } from "@/app/theme-provider";
import { TicketAlertsProvider } from "@/app/ticket-queue/shell/ticket-alerts";

export const metadata: Metadata = {
  title: "Nooly Support",
  description: "Access is by invitation.",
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
      className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
    >
      <head>
        <script
          id="nooly-theme"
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
