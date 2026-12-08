import { redirect } from "next/navigation";
import { GettingStartedChecklist } from "@/app/onboarding/getting-started/checklist";
import { HelpdeskShell } from "@/app/home/desk/shell";
import { loadDesk } from "@/lib/analytics/service";

export const dynamic = "force-dynamic";

export default async function GettingStartedPage() {
	const desk = await loadDesk();
	if (!desk) redirect("/login");
	return (
		<HelpdeskShell desk={desk} mode="helpdesk" active="getting-started" title="Getting started">
			<GettingStartedChecklist accountId={desk.accountId} tasks={desk.tasks} />
		</HelpdeskShell>
	);
}
