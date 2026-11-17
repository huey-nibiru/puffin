import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { shopifySelectedApps } from "@/db/schema";
import { isDefaultShopifyStoreApp, type ShopifyStoreApp } from "./store-app";

export async function listSelectedShopifyApps(): Promise<ShopifyStoreApp[]> {
	const rows = await db
		.select({
			id: shopifySelectedApps.appId,
			title: shopifySelectedApps.title,
			handle: shopifySelectedApps.handle,
			iconUrl: shopifySelectedApps.iconUrl,
		})
		.from(shopifySelectedApps)
		.orderBy(asc(shopifySelectedApps.title));
	const defaults = rows.filter((app) => isDefaultShopifyStoreApp(app.handle));
	if (defaults.length > 0) {
		await db
			.delete(shopifySelectedApps)
			.where(
				inArray(
					shopifySelectedApps.appId,
					defaults.map((app) => app.id),
				),
			);
	}
	return rows.filter((app) => !isDefaultShopifyStoreApp(app.handle));
}

export async function setSelectedShopifyApp(
	app: ShopifyStoreApp,
	picked: boolean,
	userId: string,
): Promise<void> {
	if (!picked) {
		await db
			.delete(shopifySelectedApps)
			.where(eq(shopifySelectedApps.appId, app.id));
		return;
	}
	await db
		.insert(shopifySelectedApps)
		.values({
			appId: app.id,
			handle: app.handle,
			title: app.title,
			iconUrl: app.iconUrl,
			selectedBy: userId,
			selectedAt: new Date(),
		})
		.onConflictDoUpdate({
			target: shopifySelectedApps.appId,
			set: {
				handle: app.handle,
				title: app.title,
				iconUrl: app.iconUrl,
				selectedBy: userId,
				selectedAt: new Date(),
			},
		});
}
