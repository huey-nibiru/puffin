import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { HomeView } from "@/app/home/home-view";
import { auth } from "@/lib/auth";
import { DEFAULT_DESK_PATH } from "@/lib/desk-path";
import { shopifyLaunchShop } from "@/lib/shopify/install";

export const metadata: Metadata = {
	title: "Puffin",
	description:
		"Customer email becomes a ticket with the matching order, a proposed resolution, and a reply an agent sends after approving any change to the shop.",
};

type HomePageProps = {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function queryFrom(
	params: Record<string, string | string[] | undefined>,
): URLSearchParams {
	const next = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		const raw = Array.isArray(value) ? value[0] : value;
		if (raw) next.set(key, raw);
	}
	return next;
}

export default async function HomePage({ searchParams }: HomePageProps) {
	const params = await searchParams;
	const launchQuery = queryFrom(params);
	const launchShop = shopifyLaunchShop(launchQuery);
	if (launchShop) {
		redirect(`/api/shopify/complete?${launchQuery.toString()}`);
	}

	const session = await auth();
	if (session?.user) redirect(DEFAULT_DESK_PATH);
	return <HomeView />;
}
