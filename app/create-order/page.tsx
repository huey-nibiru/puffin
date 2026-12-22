import { auth } from "@/lib/auth";
import { bindRequestWorkspace } from "@/lib/workspace";
import { DeskFrame } from "@/app/home/desk/frame";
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

	const brand = session.activeWorkspaceId
		? await bindRequestWorkspace(session.activeWorkspaceId)
		: null;

	return (
		<DeskFrame title="Create order" active="create-order" fill showHeader={false}>
			<CreateOrderView
				catalog={parseStoreCatalog(brand?.catalog)}
				storeName={brand?.name ?? "this store"}
			/>
		</DeskFrame>
	);
}
