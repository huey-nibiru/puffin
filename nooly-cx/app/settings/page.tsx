import { auth } from "@/lib/auth";
import { Sidebar } from "@/app/ticket-queue/sidebar";
import { signOutAction } from "@/app/main/sign-out-action";

export default async function SettingsPage() {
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
			<Sidebar activeLabel="Settings" />

			<main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
				<div className="border-b border-zinc-200 px-6 py-4 sm:px-10">
					<h1 className="text-lg font-bold tracking-tight text-black">
						Settings
					</h1>
				</div>

				<div className="flex-1 px-6 py-6 sm:px-10">
					<form action={signOutAction}>
						<button
							type="submit"
							className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-black transition-colors hover:bg-zinc-50">
							Sign out
						</button>
					</form>
				</div>
			</main>
		</div>
	);
}
