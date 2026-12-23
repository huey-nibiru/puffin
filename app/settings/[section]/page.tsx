import { notFound } from "next/navigation";
import { SETTINGS_PLACEHOLDERS } from "../settings-links";

export default async function SettingsSectionPage({
	params,
}: {
	params: Promise<{ section: string }>;
}) {
	const { section } = await params;
	if (section === "billing" || section === "subscription") {
		return (
			<div>
				<h1 className="text-xl font-semibold tracking-tight text-foreground">
					Puffin is free
				</h1>
				<p className="mt-2 max-w-xl text-sm leading-6 text-zinc-500">
					This app does not charge merchants. There is no subscription, usage fee,
					or plan to approve, and opening Puffin from Shopify admin does not add an
					app charge.
				</p>
			</div>
		);
	}
	const title = SETTINGS_PLACEHOLDERS[section];
	if (!title) notFound();

	return (
		<div>
			<h1 className="text-xl font-semibold tracking-tight text-foreground">{title}</h1>
			<p className="mt-2 text-sm text-zinc-500">Nothing to configure here yet.</p>
		</div>
	);
}
