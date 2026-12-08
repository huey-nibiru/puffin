import { Suspense } from "react";
import { redirect } from "next/navigation";
import { DashboardScreen } from "@/app/home/desk/screen";
import { loadDesk } from "@/lib/analytics/service";

export const dynamic = "force-dynamic";

export default async function AccountHomePage({
	params,
}: {
	params: Promise<{ accountId: string }>;
}) {
	const { accountId } = await params;
	const desk = await loadDesk(accountId);
	if (!desk) redirect("/login");
	return (
		<Suspense fallback={<div className="h-dvh bg-background" />}>
			<DashboardScreen desk={desk} />
		</Suspense>
	);
}
