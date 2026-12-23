import { redirect } from "next/navigation";
import { PortalChrome } from "@/app/home/portal-chrome";
import { PortalView } from "@/app/home/portal-view";
import { METRICS_DASHBOARD_PATH } from "@/lib/desk-path";
import { loadPortal } from "@/lib/portal";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

type HomePortalPageProps = {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function first(value: string | string[] | undefined): string | undefined {
	return Array.isArray(value) ? value[0] : value;
}

export default async function HomePortalPage({
	searchParams,
}: HomePortalPageProps) {
	const params = await searchParams;
	const from = first(params.from);
	const to = first(params.to);
	if (from && to) {
		const next = new URLSearchParams();
		for (const [key, value] of Object.entries(params)) {
			const raw = first(value);
			if (raw) next.set(key, raw);
		}
		redirect(`${METRICS_DASHBOARD_PATH}?${next.toString()}`);
	}

	const session = await auth();
	if (!session?.user) redirect("/login");
	const portal = await loadPortal();
	if (!portal) redirect("/login");

	return (
		<PortalChrome desk={portal.desk}>
			<PortalView data={portal} />
		</PortalChrome>
	);
}
