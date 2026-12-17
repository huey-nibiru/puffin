import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EmbeddedEntry } from "@/app/home/embedded-entry";
import { HomeView } from "@/app/home/home-view";
import { auth } from "@/lib/auth";
import { isShopDomain } from "@/lib/shopify/install";
import { isSignedOut } from "@/lib/workspace";

export const metadata: Metadata = {
	title: "Puffin",
	description:
		"Customer email becomes a ticket with the matching order, a proposed resolution, and a reply an agent sends after approving any change to the shop.",
};

type HomePageProps = {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function one(value: string | string[] | undefined): string {
	const raw = Array.isArray(value) ? value[0] : value;
	return raw?.trim() ?? "";
}

export default async function HomePage({ searchParams }: HomePageProps) {
	const params = await searchParams;
	const shop = one(params.shop).toLowerCase();
	const host = one(params.host);
	const embedded = one(params.embedded);
	const inShopify = Boolean(host) || embedded === "1" || isShopDomain(shop);
	const signedOut = await isSignedOut();
	const session = await auth();

	if (session?.hasAccess) {
		const next = new URLSearchParams();
		if (host) next.set("host", host);
		if (isShopDomain(shop)) next.set("shop", shop);
		const query = next.toString();
		redirect(query ? `/main?${query}` : "/main/");
	}

	if (inShopify && !signedOut) return <EmbeddedEntry />;
	return <HomeView />;
}
