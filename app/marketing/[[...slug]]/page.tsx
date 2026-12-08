import { redirect } from "next/navigation";
import { HelpdeskShell } from "@/app/home/desk/shell";
import { loadDesk } from "@/lib/analytics/service";

export const dynamic = "force-dynamic";

const TITLES: Record<string, string> = {
	"/marketing/get-started": "Get started",
	"/marketing/overview": "Overview",
	"/marketing/order-updates": "Order updates",
	"/marketing/campaigns": "Campaigns",
	"/marketing/flows": "Flows",
	"/marketing/contacts": "Contacts",
	"/marketing/segments": "Segments",
	"/marketing/grow": "Grow",
	"/marketing/library": "Library",
	"/marketing/settings": "Settings",
};

export default async function MarketingPage({
	params,
}: {
	params: Promise<{ slug?: string[] }>;
}) {
	const { slug } = await params;
	const path = `/marketing/${slug?.join("/") || "get-started"}`;
	if (!TITLES[path]) redirect("/marketing/get-started");
	const desk = await loadDesk();
	if (!desk) redirect("/login");
	return (
		<HelpdeskShell desk={desk} mode="marketing" active={path} title={TITLES[path]}>
			<div className="mx-auto max-w-2xl px-6 py-4">
				<p className="text-sm leading-6 text-[#52525B]">
					{TITLES[path]} is part of the marketing desk. Campaigns, flows, and audience tools will live here.
				</p>
			</div>
		</HelpdeskShell>
	);
}
