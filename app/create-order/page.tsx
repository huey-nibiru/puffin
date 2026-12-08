import { auth } from "@/lib/auth";
import { DeskFrame } from "@/app/home/desk/frame";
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
		<DeskFrame active="create-order" fill>
			<CreateOrderView />
		</DeskFrame>
	);
}
