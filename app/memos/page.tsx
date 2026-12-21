import { auth } from "@/lib/auth";
import { listMemos } from "@/lib/memos/store";
import { DeskFrame } from "@/app/home/desk/frame";
import { MobileMenuButton } from "@/app/ticket-queue/shell/sidebar";
import { MemosPanel } from "./memos-panel";

export default async function MemosPage() {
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

	const memos = await listMemos();

	return (
		<DeskFrame title="Memos" active="memos" fill showHeader={false}>
			<main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface">
				<div className="border-b border-zinc-200 px-4 py-4 sm:px-10">
					<div className="flex items-center gap-2">
						<MobileMenuButton />
						<div>
							<h1 className="text-lg font-bold tracking-tight text-foreground">
								Memos
							</h1>
							<p className="mt-0.5 text-sm text-zinc-500">
								Context for a product, an operation, or logistics. Active memos
								can draft a reply.
							</p>
						</div>
					</div>
				</div>
				<div className="flex-1 overflow-y-auto px-6 py-6 sm:px-10 sm:py-8">
					<MemosPanel
						memos={memos.map((memo) => ({
							id: memo.id,
							title: memo.title,
							kind: memo.kind,
							context: memo.context,
							active: memo.active,
						}))}
					/>
				</div>
			</main>
		</DeskFrame>
	);
}
