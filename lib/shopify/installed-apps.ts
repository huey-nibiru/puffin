import { shopifyGraphQL } from "./client";
import { isDefaultShopifyStoreApp, type ShopifyStoreApp } from "./store-app";

const MAX_PAGES = 8;

const INSTALLED_APPS = `#graphql
  query InstalledShopifyApps($cursor: String, $privacy: AppInstallationPrivacy) {
    appInstallations(first: 50, after: $cursor, privacy: $privacy) {
      nodes {
        id
        app {
          id
          title
          handle
          icon { url }
        }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const CHANNEL_APPS = `#graphql
  query StoreChannelApps($cursor: String) {
    catalogs(first: 50, after: $cursor, type: APP) {
      nodes {
        ... on AppCatalog {
          apps(first: 10) {
            nodes {
              id
              title
              handle
              icon { url }
            }
          }
        }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

type AppNode = {
	id: string;
	title: string;
	handle: string | null;
	icon: { url: string } | null;
};

type InstallationPage = {
	appInstallations: {
		nodes: Array<{ id: string; app: AppNode }>;
		pageInfo: { hasNextPage: boolean; endCursor: string | null };
	};
};

type CatalogPage = {
	catalogs: {
		nodes: Array<{ apps?: { nodes: AppNode[] } }>;
		pageInfo: { hasNextPage: boolean; endCursor: string | null };
	};
};

export type ShopifyStoreAppList = {
	apps: ShopifyStoreApp[];
	/** True when Shopify returned every installed app, not only sales channels. */
	fullList: boolean;
	error: string | null;
};

function isAccessDenied(error: unknown): boolean {
	return error instanceof Error && /access denied/i.test(error.message);
}

function remember(apps: Map<string, ShopifyStoreApp>, node: AppNode) {
	const title = node.title?.trim();
	const handle = node.handle?.trim();
	if (!node.id || !title || !handle || apps.has(node.id)) return;
	if (isDefaultShopifyStoreApp(handle)) return;
	const icon = node.icon?.url?.trim() ?? "";
	apps.set(node.id, {
		id: node.id,
		title,
		handle,
		iconUrl: icon.startsWith("https://") ? icon : null,
	});
}

type AppPage = {
	pageInfo: { hasNextPage: boolean; endCursor: string | null };
};

async function eachPage<T extends AppPage>(
	load: (cursor: string | null) => Promise<T>,
	read: (page: T) => void,
) {
	let cursor: string | null = null;
	for (let page = 0; page < MAX_PAGES; page++) {
		const data = await load(cursor);
		read(data);
		if (!data.pageInfo.hasNextPage || !data.pageInfo.endCursor) return;
		cursor = data.pageInfo.endCursor;
	}
}

async function loadInstallations(apps: Map<string, ShopifyStoreApp>) {
	for (const privacy of ["PUBLIC", "PRIVATE"] as const) {
		await eachPage(
			async (cursor) => {
				const data = await shopifyGraphQL<InstallationPage>(INSTALLED_APPS, {
					cursor,
					privacy,
				});
				return data.appInstallations;
			},
			(page) => {
				for (const node of page.nodes) remember(apps, node.app);
			},
		);
	}
}

async function loadChannelApps(apps: Map<string, ShopifyStoreApp>) {
	await eachPage(
		async (cursor) => {
			const data = await shopifyGraphQL<CatalogPage>(CHANNEL_APPS, { cursor });
			return data.catalogs;
		},
		(page) => {
			for (const catalog of page.nodes) {
				for (const app of catalog.apps?.nodes ?? []) remember(apps, app);
			}
		},
	);
}

export async function listShopifyStoreApps(): Promise<ShopifyStoreAppList> {
	const apps = new Map<string, ShopifyStoreApp>();
	let fullList = false;
	try {
		await loadInstallations(apps);
		fullList = true;
	} catch (error) {
		if (!isAccessDenied(error)) {
			console.error("Shopify installed apps query failed", error);
		}
	}

	try {
		await loadChannelApps(apps);
	} catch (error) {
		if (apps.size === 0) {
			console.error("Shopify channel apps query failed", error);
			return {
				apps: [],
				fullList: false,
				error: "Shopify didn't return the apps on this store.",
			};
		}
	}

	return {
		apps: [...apps.values()].sort((a, b) => a.title.localeCompare(b.title)),
		fullList,
		error: null,
	};
}
