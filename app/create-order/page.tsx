import { auth } from "@/lib/auth";
import { currentBrand } from "@/lib/workspace";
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

	return (
		<DeskFrame title="Create order" active="create-order" fill showHeader={false}>
			<CreateOrderView
				catalog={parseStoreCatalog(currentBrand()?.catalog)}
				storeName={currentBrand()?.name ?? "this store"}
			/>
		</DeskFrame>
	);
}
