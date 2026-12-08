import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { loadDesk } from "@/lib/analytics/service";
import { HelpdeskShell } from "./shell";

/** Home desk chrome around the rest of the signed-in app. */
export async function DeskFrame({
	title,
	active,
	fill = false,
	children,
}: {
	title: string;
	active: string;
	fill?: boolean;
	children: ReactNode;
}) {
	const desk = await loadDesk();
	if (!desk) redirect("/login");
	return (
		<HelpdeskShell desk={desk} mode="helpdesk" active={active} title={title} fill={fill}>
			{children}
		</HelpdeskShell>
	);
}
