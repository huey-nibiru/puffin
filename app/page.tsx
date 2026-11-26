import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { HomeView } from "@/app/home/home-view";
import { auth } from "@/lib/auth";

export const metadata: Metadata = {
	title: "Puffin — Support desk for Shopify",
	description:
		"Customer email becomes a ticket with the matching order, a proposed resolution, and a reply an agent sends after approving any change to the shop.",
};

export default async function HomePage() {
	const session = await auth();
	if (session?.hasAccess) redirect("/main/");
	return <HomeView />;
}
