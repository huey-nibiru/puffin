import { redirect } from "next/navigation";
import { unscopedQuery } from "@/db";

export const dynamic = "force-dynamic";

export default async function SupportPage() {
	const rows = await unscopedQuery<{ slug: string }>(
		`SELECT slug FROM workspaces ORDER BY created_at LIMIT 2`,
	);
	if (rows.length === 1 && rows[0]) {
		redirect(`/w/${rows[0].slug}/support`);
	}
	return (
		<main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
			<h1 className="text-xl font-semibold text-foreground">Support</h1>
			<p className="mt-2 text-sm text-zinc-600">
				Open the form your store shared. It lives at /w/your-store/support.
			</p>
		</main>
	);
}
