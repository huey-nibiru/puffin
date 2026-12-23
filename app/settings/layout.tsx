import type { ReactNode } from "react";
import { headers } from "next/headers";
import { MobileMenuButton } from "@/app/ticket-queue/shell/sidebar";
import { DeskFrame } from "@/app/home/desk/frame";
import { auth } from "@/lib/auth";
import { SettingsCanvas } from "./settings-canvas";

export default async function SettingsLayout({
	children,
}: {
	children: ReactNode;
}) {
	const session = await auth();

	if (!session?.user?.id) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-surface">
				<p className="text-sm font-medium tracking-wide text-foreground">
					ACCESS DENIED
				</p>
			</div>
		);
	}

	const pathname = (await headers()).get("x-puffin-pathname") ?? "";
	if (pathname === "/settings/inboxes/new" && !session.shopConnected) {
		return (
			<DeskFrame title="Add inbox" active="inboxes" fill settings={false}>
				{null}
			</DeskFrame>
		);
	}

	return (
		<DeskFrame title="Settings" active="settings" fill showHeader={false} requiresStore={false}>
			<main className="settings-ui flex min-h-0 flex-1 flex-col overflow-hidden bg-background text-foreground">
				<div className="flex items-center px-3 py-2 lg:hidden">
					<MobileMenuButton />
				</div>
				<SettingsCanvas>{children}</SettingsCanvas>
			</main>
		</DeskFrame>
	);
}
