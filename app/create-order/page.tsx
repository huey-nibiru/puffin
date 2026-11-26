import { auth } from "@/lib/auth";
import { currentBrand } from "@/lib/workspace";
import { Sidebar } from "@/app/ticket-queue/shell/sidebar";
import { parseStoreCatalog } from "./catalog";
import { CreateOrderView } from "./create-order-view";

export default async function CreateOrderPage() {
	const session = await auth();

	if (!session?.hasAccess) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-surface">
				<p className="text-sm font-medium tracking-wide text-foreground">
					ACCESS DENIED
				</p>
			</div>
		);
	}

	return (
		<div className="flex h-dvh overflow-hidden bg-canvas font-sans">
			<Sidebar activeView="create-order" />
			<CreateOrderView
				catalog={parseStoreCatalog(currentBrand()?.catalog)}
				storeName={currentBrand()?.name ?? "this store"}
			/>
		</div>
	);
}
