import { auth } from "@/lib/auth";
import { Sidebar } from "@/app/ticket-queue/sidebar";
import { CreateOrderView } from "./create-order-view";

export default async function CreateOrderPage() {
	const session = await auth();

	if (!session?.hasAccess) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-white">
				<p className="text-sm font-medium tracking-wide text-black">
					ACCESS DENIED
				</p>
			</div>
		);
	}

	return (
		<div className="flex h-screen bg-[#FAF7EF] font-sans">
			<Sidebar activeView="create-order" />
			<CreateOrderView />
		</div>
	);
}
