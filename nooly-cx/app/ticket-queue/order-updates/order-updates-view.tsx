import { MobileMenuButton } from "../shell/sidebar-client";
import {
	workflowListFiltersActive,
	type WorkflowListQuery,
} from "./list-params";
import { OrderUpdatesList } from "./order-updates-list";
import { getOrderUpdateCount, listOrderUpdates } from "./queries";
import { WorkflowListControls } from "./workflow-list-controls";

export async function OrderUpdatesView({ query }: { query: WorkflowListQuery }) {
	const [updates, openCount] = await Promise.all([
		listOrderUpdates(query),
		getOrderUpdateCount(),
	]);
	const filtered = workflowListFiltersActive(query);

	return (
		<div className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
			<div className="flex shrink-0 items-center gap-2 border-b border-zinc-200 px-4 py-3 lg:px-6">
				<MobileMenuButton />
				<div className="min-w-0 flex-1">
					<h1 className="truncate text-sm font-semibold text-foreground">
						Workflows
					</h1>
					<p className="text-xs text-zinc-500">
						{filtered
							? updates.length === 0
								? "No workflows match this filter"
								: `${updates.length} shown`
							: openCount === 0
								? "Shopify Flow workflows that need review"
								: `${openCount} needing review`}
					</p>
				</div>
				<WorkflowListControls query={query} />
			</div>
			<OrderUpdatesList updates={updates} filtered={filtered} />
		</div>
	);
}
