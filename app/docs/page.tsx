import { readFile } from "node:fs/promises";
import path from "node:path";
import { auth } from "@/lib/auth";
import { DeskFrame } from "@/app/home/desk/frame";
import { MobileMenuButton } from "@/app/ticket-queue/shell/sidebar";
import { MarkdownDocument } from "./markdown";

export default async function DocsPage() {
	const session = await auth();

	if (!session?.user) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-surface">
				<p className="text-sm font-medium tracking-wide text-foreground">
					ACCESS DENIED
				</p>
			</div>
		);
	}

	const source = await readFile(
		path.join(process.cwd(), "app/docs/guide.md"),
		"utf8",
	);

	return (
		<DeskFrame title="Documentation" active="docs" fill requiresStore={false} showHeader={false}>
			<main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface">
				<div className="border-b border-zinc-200 px-4 py-4 sm:px-10">
					<div className="flex items-center gap-2">
						<MobileMenuButton />
						<h1 className="text-lg font-bold tracking-tight text-foreground">
							Documentation
						</h1>
					</div>
				</div>
				<div className="flex-1 overflow-y-auto px-6 py-6 sm:px-10 sm:py-8">
					<MarkdownDocument source={source} />
				</div>
			</main>
		</DeskFrame>
	);
}
