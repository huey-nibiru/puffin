import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { SignOutButton } from "@/app/main/sign-out-button";
import { PortalTheme } from "@/app/home/portal-theme";
import type { DeskData } from "@/lib/analytics/desk-types";

export function PortalChrome({
	desk,
	children,
}: {
	desk: DeskData;
	children: ReactNode;
}) {
	return (
		<div className="flex min-h-dvh flex-col bg-background pb-20 text-foreground">
			<header className="border-b border-zinc-200 bg-surface/90 backdrop-blur">
				<div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5">
					<Link href="/home" className="flex min-w-0 items-center gap-2">
						<Image
							src="/puffin.jpg"
							alt=""
							width={32}
							height={32}
							className="h-8 w-8 rounded-md object-cover"
						/>
						<span className="truncate text-base font-semibold tracking-tight">
							{desk.accountName || "Puffin"}
						</span>
					</Link>
					<div className="flex items-center gap-3">
						<div className="hidden text-right sm:block">
							<p className="text-sm font-medium leading-5">{desk.user.name}</p>
							<p className="text-xs text-zinc-500">{desk.user.role}</p>
						</div>
						<SignOutButton className="rounded-full border border-zinc-200 bg-surface px-3 py-1.5 text-sm font-medium hover:bg-surface-muted">
							Sign out
						</SignOutButton>
					</div>
				</div>
			</header>
			{children}
			<PortalTheme />
		</div>
	);
}
