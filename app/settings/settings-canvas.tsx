"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function SettingsCanvas({ children }: { children: ReactNode }) {
	const pathname = usePathname();
	const wide = pathname === "/settings/inboxes/new" || pathname === "/settings/store";
	return (
		<div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
			<div className={wide ? "max-w-5xl" : "max-w-[720px]"}>{children}</div>
		</div>
	);
}
