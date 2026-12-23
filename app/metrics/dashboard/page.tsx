import { Suspense } from "react";
import { redirect } from "next/navigation";
import { DeskFrame } from "@/app/home/desk/frame";
import { DashboardScreen } from "@/app/home/desk/screen";
import { loadDesk } from "@/lib/analytics/service";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function MetricsDashboardPage() {
	const session = await auth();
	if (!session?.user) redirect("/login");
	const desk = await loadDesk();
	if (!desk) redirect("/login");
	if (!session.shopConnected) {
		return (
			<DeskFrame title="Metrics" active="metrics-dashboard" fill>
				{null}
			</DeskFrame>
		);
	}
	return (
		<Suspense fallback={<div className="h-dvh bg-background" />}>
			<DashboardScreen desk={desk} />
		</Suspense>
	);
}
