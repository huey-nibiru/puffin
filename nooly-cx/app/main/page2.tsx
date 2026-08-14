import { TicketsList } from "@/app/tickets/tickets-list";
import { auth } from "@/lib/auth";
import { NavBar } from "./nav-bar";

export default async function MainPage() {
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
		<div className="flex min-h-screen flex-col bg-[#FAF7EF] font-sans">
			<NavBar />
			<main className="flex flex-1 flex-col px-6 py-14 sm:px-10">
				<div className="mx-auto w-full max-w-4xl">
					<h1 className="text-2xl font-bold tracking-tight text-black">
						Nooly Support
					</h1>
					<p className="mt-2 text-sm text-zinc-600">
						Signed in as {session?.user?.email ?? "unknown"}
					</p>

					<TicketsList />
				</div>
			</main>
		</div>
	);
}
