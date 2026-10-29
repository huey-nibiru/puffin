"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { setSelectedShopifyApp } from "@/lib/shopify/selected-apps";
import { parseShopifyStoreApp } from "@/lib/shopify/store-app";

export async function setShopifyAppPicked(
	input: unknown,
	picked: boolean,
): Promise<void> {
	const session = await auth();
	if (!session?.hasAccess || !session.user?.id) {
		throw new Error("Unauthorized");
	}
	const app = parseShopifyStoreApp(input);
	if (!app) throw new Error("Unknown Shopify app");
	await setSelectedShopifyApp(app, picked, session.user.id);
	revalidatePath("/integrations");
}
