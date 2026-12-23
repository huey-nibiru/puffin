import { auth } from "@/lib/auth";
import { listLabels } from "@/lib/inboxes/service";
import { LabelsManager } from "./labels-manager";

export default async function LabelsPage() {
	const session = await auth();
	const accountId = session?.activeWorkspaceId;
	if (!accountId) {
		return (
			<div>
				<h1 className="text-xl font-semibold tracking-tight text-foreground">Labels</h1>
				<p className="mt-2 text-sm text-zinc-500">Sign in to manage labels for this desk.</p>
			</div>
		);
	}
	const labels = await listLabels(accountId);
	return (
		<div>
			<h1 className="text-xl font-semibold tracking-tight text-foreground">Labels</h1>
			<p className="mt-2 max-w-xl text-sm leading-6 text-zinc-500">
				Labels group conversations. Create a label here, apply it on a ticket, then
				open it from the sidebar to filter the queue.
			</p>
			<LabelsManager accountId={accountId} labels={labels} />
		</div>
	);
}
