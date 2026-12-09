import { auth } from "@/lib/auth";
import { importNewMailOnRefresh } from "@/lib/gmail/scan-on-load";
import { DeskFrame } from "@/app/home/desk/frame";
import { EmailInbox } from "./inbox";
import { parseInboxSearchParams } from "./params";
import { loadCustomerPanel, loadInbox, loadThread } from "./queries";

export const dynamic = "force-dynamic";

type EmailPageProps = {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function EmailPage({ searchParams }: EmailPageProps) {
	const session = await auth();
	if (
		!session?.hasAccess ||
		(session.role !== "admin" && session.role !== "agent")
	) {
		return (
			<div className="flex min-h-screen items-center justify-center bg-surface">
				<p className="text-sm font-medium tracking-wide text-foreground">
					ACCESS DENIED
				</p>
			</div>
		);
	}

	const params = parseInboxSearchParams(await searchParams);
	await importNewMailOnRefresh();
	const [inbox, thread] = await Promise.all([
		loadInbox(params),
		params.thread ? loadThread(params.thread) : Promise.resolve(null),
	]);
	const customer = thread?.customerEmail
		? await loadCustomerPanel(thread.customerEmail, thread.customerName)
		: null;

	return (
		<DeskFrame active="email" fill>
			<EmailInbox
				params={params}
				inbox={inbox}
				thread={thread}
				customer={customer}
			/>
		</DeskFrame>
	);
}
