import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

export default async function Home() {
	const session = await auth();

	if (!session?.hasAccess) {
		redirect("/no-access");
	}

	return (
		<div className="flex min-h-screen flex-col bg-[#FAF7EF] font-sans">
			<main className="flex flex-1 flex-col px-6 py-14 sm:px-10">
				<div className="mx-auto w-full max-w-4xl">
					<h1 className="text-2xl font-bold tracking-tight text-black">
						Nooly Support
					</h1>
					<p className="mt-2 text-sm text-zinc-600">
						Signed in as {session?.user?.email ?? "unknown"}
					</p>
				</div>
			</main>
		</div>
	);
}
