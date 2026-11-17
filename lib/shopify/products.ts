import { createTtlCache } from "@/lib/ttl-cache";
import { shopifyGraphQL } from "./client";

const listedProductsCache = createTtlCache<ListedProductsPage>(30_000, 40);

const PRODUCT_LIST_PAGE_SIZE = 100;

export type ProductListSort = "price" | "availability";
export type ProductListDirection = "asc" | "desc";

const LIST_PRODUCTS = `#graphql
  query ListProducts(
    $first: Int
    $after: String
    $last: Int
    $before: String
    $sortKey: ProductSortKeys
    $reverse: Boolean
  ) {
    products(
      first: $first
      after: $after
      last: $last
      before: $before
      sortKey: $sortKey
      reverse: $reverse
    ) {
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
      edges {
        node {
          id
          title
          totalInventory
          tracksInventory
          featuredMedia {
            preview {
              image {
                url
                altText
              }
            }
          }
          priceRangeV2 {
            minVariantPrice { amount currencyCode }
            maxVariantPrice { amount currencyCode }
          }
        }
      }
    }
    productsCount {
      count
    }
  }
`;

export type ListedProduct = {
	id: string;
	name: string;
	imageUrl: string | null;
	imageAlt: string | null;
	priceMin: number;
	priceMax: number;
	currencyCode: string;
	inventory: number;
	tracksInventory: boolean;
};

export type ListedProductsPage = {
	products: ListedProduct[];
	totalCount: number;
	pageInfo: {
		hasNextPage: boolean;
		hasPreviousPage: boolean;
		startCursor: string | null;
		endCursor: string | null;
	};
};

interface ListedProductNode {
	id: string;
	title: string | null;
	totalInventory: number | null;
	tracksInventory: boolean | null;
	featuredMedia: {
		preview: {
			image: { url: string | null; altText: string | null } | null;
		} | null;
	} | null;
	priceRangeV2: {
		minVariantPrice: { amount: string; currencyCode: string } | null;
		maxVariantPrice: { amount: string; currencyCode: string } | null;
	} | null;
}

function parseAmount(value: string | null | undefined): number | null {
	if (value == null) return null;
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : null;
}

function mapListedProduct(node: ListedProductNode): ListedProduct {
	const image = node.featuredMedia?.preview?.image;
	const min = parseAmount(node.priceRangeV2?.minVariantPrice?.amount) ?? 0;
	const max = parseAmount(node.priceRangeV2?.maxVariantPrice?.amount) ?? min;
	return {
		id: node.id,
		name: node.title?.trim() || "—",
		imageUrl: image?.url ?? null,
		imageAlt: image?.altText?.trim() || node.title?.trim() || null,
		priceMin: min,
		priceMax: max,
		currencyCode:
			node.priceRangeV2?.minVariantPrice?.currencyCode ??
			node.priceRangeV2?.maxVariantPrice?.currencyCode ??
			"USD",
		inventory: node.totalInventory ?? 0,
		tracksInventory: Boolean(node.tracksInventory),
	};
}

/**
 * Paginated Shopify products for the Store products table.
 * Availability uses Shopify's inventory sort; price is sorted in memory
 * after loading the catalog (Admin API has no product price sort key).
 */
export async function listProducts(options: {
	sort?: ProductListSort | null;
	direction?: ProductListDirection;
	after?: string | null;
	before?: string | null;
	pageSize?: number;
} = {}): Promise<ListedProductsPage> {
	const pageSize = options.pageSize ?? PRODUCT_LIST_PAGE_SIZE;
	const direction = options.direction ?? "desc";
	const cacheKey = [
		options.sort ?? "title",
		direction,
		options.after?.trim() ?? "",
		options.before?.trim() ?? "",
		String(pageSize),
	].join(":");

	return listedProductsCache.get(cacheKey, () => {
		if (options.sort === "price") {
			return listProductsSortedByPrice(direction);
		}

		return fetchProductPage({
			sortKey: options.sort === "availability" ? "INVENTORY_TOTAL" : "TITLE",
			reverse: options.sort === "availability" ? direction === "desc" : false,
			after: options.after,
			before: options.before,
			pageSize,
		});
	});
}

async function listProductsSortedByPrice(
	direction: ProductListDirection,
): Promise<ListedProductsPage> {
	const products: ListedProduct[] = [];
	let after: string | null = null;
	let totalCount = 0;

	do {
		const page = await fetchProductPage({
			sortKey: "TITLE",
			reverse: false,
			after,
			pageSize: 250,
		});
		products.push(...page.products);
		totalCount = page.totalCount;
		after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
	} while (after);

	products.sort((a, b) => {
		const cmp = a.priceMin - b.priceMin || a.priceMax - b.priceMax;
		return direction === "asc" ? cmp : -cmp;
	});

	return {
		products,
		totalCount,
		pageInfo: {
			hasNextPage: false,
			hasPreviousPage: false,
			startCursor: null,
			endCursor: null,
		},
	};
}

async function fetchProductPage(options: {
	sortKey: "TITLE" | "INVENTORY_TOTAL";
	reverse: boolean;
	after?: string | null;
	before?: string | null;
	pageSize: number;
}): Promise<ListedProductsPage> {
	const before = options.before?.trim() || null;
	const after = options.after?.trim() || null;
	const variables: Record<string, unknown> = {
		sortKey: options.sortKey,
		reverse: options.reverse,
	};
	if (before) {
		variables.last = options.pageSize;
		variables.before = before;
	} else {
		variables.first = options.pageSize;
		if (after) variables.after = after;
	}

	const data = await shopifyGraphQL<{
		products: {
			pageInfo: {
				hasNextPage: boolean;
				hasPreviousPage: boolean;
				startCursor: string | null;
				endCursor: string | null;
			};
			edges: { node: ListedProductNode }[];
		};
		productsCount: { count: number } | null;
	}>(LIST_PRODUCTS, variables);

	const products = data.products.edges.map((edge) =>
		mapListedProduct(edge.node),
	);
	return {
		products,
		totalCount: data.productsCount?.count ?? products.length,
		pageInfo: data.products.pageInfo,
	};
}
