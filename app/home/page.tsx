import { Suspense } from "react";
import { redirect } from "next/navigation";
import { DashboardScreen } from "@/app/home/desk/screen";
import { loadDesk } from "@/lib/analytics/service";

export const dynamic = "force-dynamic";

export default async function HomeDashboardPage() {
	const desk = await loadDesk();
	if (!desk) redirect("/login");
	return (
		<Suspense fallback={<div className="h-dvh bg-background" />}>
			<DashboardScreen desk={desk} />
		</Suspense>
	);
}
