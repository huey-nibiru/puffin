import Link from "next/link";
import { redirect } from "next/navigation";
import { PortalChrome } from "@/app/home/portal-chrome";
import { loadDesk } from "@/lib/analytics/service";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function OperationsPage() {
	const session = await auth();
	if (!session?.user) redirect("/login");
	const desk = await loadDesk();
	if (!desk) redirect("/login");

	return (
		<PortalChrome desk={desk}>
			<main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-5 py-10">
				<p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500">
					Operations
				</p>
				<h1 className="mt-3 text-3xl font-semibold tracking-tight">Operations</h1>
				<Link
					href="/home"
					className="mt-8 text-sm font-medium text-foreground underline decoration-accent underline-offset-4">
					Back to portal
				</Link>
			</main>
		</PortalChrome>
	);
}
