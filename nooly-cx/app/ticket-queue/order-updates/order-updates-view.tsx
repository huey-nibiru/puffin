import { MobileMenuButton } from "../shell/sidebar-client";
import { OrderUpdatesList } from "./order-updates-list";
import { listOrderUpdates } from "./queries";

export async function OrderUpdatesView() {
	const updates = await listOrderUpdates();
	const openCount = updates.filter((item) => item.status === "new").length;

	return (
		<div className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
			<div className="flex shrink-0 items-center gap-2 border-b border-zinc-200 px-4 py-3 lg:px-6">
				<MobileMenuButton />
				<div className="min-w-0 flex-1">
					<h1 className="truncate text-sm font-semibold text-foreground">
						Order updates
					</h1>
					<p className="text-xs text-zinc-500">
						{openCount === 0
							? "Shopify Flow alerts for orders that need review"
							: `${openCount} needing review`}
					</p>
				</div>
			</div>
			<OrderUpdatesList updates={updates} />
		</div>
	);
}
