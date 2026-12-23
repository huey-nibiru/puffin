import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, Inbox, Mail } from "lucide-react";
import { auth } from "@/lib/auth";

/** Same Gmail connection the Email channel uses on the conversations board. */
const GMAIL_CONNECT = "/api/gmail/connect?next=%2Fsettings%2Finboxes";

const STEPS = [
	{
		title: "Choose channel",
		body: "Choose the provider you want to connect to Puffin.",
	},
	{
		title: "Create inbox",
		body: "Authenticate your account and create an inbox.",
	},
	{
		title: "Add agents",
		body: "Add agents to the created inbox.",
	},
	{
		title: "Done",
		body: "Your inbox is ready.",
	},
];

export default async function AddInboxPage() {
	const session = await auth();
	if (!session?.user?.id) redirect("/login");
	if (!session.shopConnected) return null;
	if (!session.activeWorkspaceId) redirect("/settings/store");

	return (
		<div>
			<div className="flex items-center gap-2">
				<Link
					href="/settings/inboxes"
					aria-label="Back to inboxes"
					className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-600 hover:bg-surface">
					<ChevronLeft className="h-4 w-4" />
				</Link>
				<span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-surface text-zinc-700">
					<Inbox className="h-4 w-4" />
				</span>
				<h1 className="text-lg font-semibold text-foreground">Add inbox</h1>
			</div>
			<div className="mt-6 grid items-start gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
				<section className="rounded-2xl border border-zinc-200 bg-surface p-4">
					<p className="text-xs text-zinc-400">1 of {STEPS.length}</p>
					<ol className="mt-4 space-y-4">
						{STEPS.map((step, index) => {
							const current = index === 0;
							return (
								<li key={step.title} className="flex gap-3">
									<span
										className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-medium ${
											current
												? "bg-accent text-accent-foreground"
												: "border border-zinc-300 text-transparent"
										}`}>
										{index + 1}
									</span>
									<div>
										<p className={`text-sm font-medium ${current ? "text-foreground" : "text-zinc-400"}`}>
											{step.title}
										</p>
										<p className={`mt-0.5 text-xs leading-5 ${current ? "text-zinc-500" : "text-zinc-400"}`}>
											{step.body}
										</p>
									</div>
								</li>
							);
						})}
					</ol>
				</section>
				<section className="rounded-2xl border border-zinc-200 bg-surface p-5">
					<h2 className="text-sm font-semibold text-foreground">Choose a channel</h2>
					<ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
						<li>
							<a
								href={GMAIL_CONNECT}
								className="flex min-h-[132px] flex-col items-center justify-center gap-3 rounded-xl border border-zinc-200 bg-surface px-3 py-5 text-center hover:border-zinc-300 hover:bg-zinc-50">
								<span className="flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-50 text-zinc-700">
									<Mail className="h-5 w-5" />
								</span>
								<span className="text-sm font-medium text-foreground">Email</span>
							</a>
						</li>
					</ul>
				</section>
			</div>
		</div>
	);
}
